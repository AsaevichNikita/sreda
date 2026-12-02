import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { connect, type Socket } from "node:net";
import fs from "node:fs/promises";
import { FramedConnection } from "./rpc";
import type { ToolRegistry } from "./tools";
import type { DebugState, IDEEvent, DebugVariable } from "../shared/types";

export interface DebugSpec {
  adapterId: string;
  command?: string;
  args?: string[];
  env?: NodeJS.ProcessEnv;
  port?: number;
  portPattern?: RegExp;
  launch: Record<string, any>;
}

export class DebugService {
  state: DebugState = { status: "idle", frames: [], variables: [] };
  private child: ChildProcessWithoutNullStreams | null = null;
  private connection: FramedConnection | null = null;
  private socket: Socket | null = null;
  private epoch = 0;
  constructor(
    private root: string,
    private tools: ToolRegistry,
    private emit: (event: IDEEvent) => void,
  ) {}
  private update(value: Partial<DebugState>) {
    this.state = { ...this.state, ...value };
    this.emit({ type: "debug", state: this.state });
  }
  async start(
    executable: string,
    breakpoints: Record<string, number[]>,
    args: string[],
  ) {
    const dap = await this.tools.find("lldb-dap");
    return this.startSpec(
      {
        adapterId: dap ? "lldb" : "codelldb",
        command: dap ?? (await this.tools.require("codelldb")),
        args: dap ? [] : ["--port", "0"],
        portPattern: dap ? undefined : /Listening on port (\d+)/i,
        launch: {
          program: executable,
          cwd: this.root,
          args,
          stopOnEntry: false,
          terminal: "console",
          console: "internalConsole",
        },
      },
      breakpoints,
    );
  }
  async startSpec(spec: DebugSpec, breakpoints: Record<string, number[]>) {
    if (this.state.status !== "idle")
      throw new Error("Debugger is already running");
    if (this.connection || this.child) await this.close();
    this.update({ status: "starting", frames: [], variables: [] });
    const epoch = ++this.epoch;
    try {
      const child = spec.command
        ? spawn(spec.command, spec.args ?? [], {
            cwd: this.root,
            env: { ...(await this.tools.environment()), ...spec.env },
            windowsHide: true,
          })
        : null;
      this.child = child;
      child?.stderr.setEncoding("utf8");
      child?.stderr.on("data", (text) =>
        this.emit({ type: "output", channel: "debug", text }),
      );
      if (child && !spec.portPattern) {
        this.connection = new FramedConnection(
          child.stdout,
          child.stdin,
          "dap",
        );
      } else {
        const port =
          spec.port ??
          (await new Promise<number>((resolve, reject) => {
            const timer = setTimeout(
              () => reject(new Error("Debug adapter startup timeout")),
              15000,
            );
            let output = "";
            const read = (chunk: Buffer | string) => {
              output += chunk.toString();
              const match = spec.portPattern!.exec(output);
              if (match) {
                clearTimeout(timer);
                resolve(+match[1]);
              }
            };
            child!.stdout.on("data", read);
            child!.stderr.on("data", read);
            child!.once("error", (error) => {
              clearTimeout(timer);
              reject(error);
            });
            child!.once("exit", () => {
              clearTimeout(timer);
              reject(
                new Error("Debug adapter exited before listening: " + output),
              );
            });
          }));
        const socket = connect(port, "127.0.0.1");
        this.socket = socket;
        await new Promise<void>((resolve, reject) => {
          socket.once("connect", resolve);
          socket.once("error", reject);
        });
        this.connection = new FramedConnection(socket, socket, "dap");
      }
      const connection = this.connection;
      child?.on("error", (error) => connection.close(error));
      child?.on("exit", () => {
        connection.close();
        if (this.epoch === epoch)
          this.update({ status: "idle", frames: [], variables: [] });
      });
      let initializedSeen = false;
      connection.on("notification", (message) => {
        if (message.event === "initialized") initializedSeen = true;
        if (message.event === "output")
          this.emit({
            type: "output",
            channel: "debug",
            text: message.body?.output ?? "",
          });
        if (message.event === "continued")
          this.update({ status: "running", frames: [], variables: [] });
        if (message.event === "stopped")
          void this.stopped(message.body).catch((error) =>
            this.emit({
              type: "output",
              channel: "debug",
              text: String(error),
            }),
          );
        if (message.event === "terminated" || message.event === "exited")
          this.update({ status: "idle", frames: [], variables: [] });
      });
      await connection.request("initialize", {
        adapterID: spec.adapterId,
        clientID: "sreda",
        clientName: "Sreda",
        pathFormat: "path",
        linesStartAt1: true,
        columnsStartAt1: true,
        supportsRunInTerminalRequest: false,
        supportsVariableType: true,
      });
      const initialized = new Promise<void>((resolve, reject) => {
        if (initializedSeen) {
          resolve();
          return;
        }
        const timer = setTimeout(() => {
          connection.off("notification", handler);
          reject(new Error("Debugger initialization timeout"));
        }, 20000);
        const handler = (message: any) => {
          if (message.event === "initialized") {
            clearTimeout(timer);
            connection.off("notification", handler);
            resolve();
          }
        };
        connection.on("notification", handler);
        connection.once("closed", (error) => {
          clearTimeout(timer);
          connection.off("notification", handler);
          reject(error);
        });
      });
      const launched = connection.request("launch", spec.launch, 60000);
      // Consume both promises immediately; a failed launch must not become an unhandled rejection.
      await Promise.race([initialized, launched.then(() => initialized)]);
      for (const [file, lines] of Object.entries(breakpoints))
        await this.breakpoints(file, lines);
      await connection.request("configurationDone");
      await launched;
      if ((this.state as DebugState).status === "starting")
        this.update({ status: "running" });
    } catch (error) {
      await this.close();
      throw error;
    }
  }
  async breakpoints(file: string, lines: number[]) {
    file = await fs.realpath(file);
    return this.connection?.request("setBreakpoints", {
      source: { path: file },
      breakpoints: lines.map((line) => ({ line })),
    });
  }
  private async stopped(body: any) {
    const connection = this.connection;
    if (!connection) return;
    const threadId =
      body.threadId ?? (await connection.request("threads")).threads?.[0]?.id;
    const stack = await connection.request("stackTrace", {
      threadId,
      startFrame: 0,
      levels: 30,
    });
    const variables = stack.stackFrames?.[0]
      ? await this.frame(stack.stackFrames[0].id)
      : [];
    this.update({
      status: "paused",
      threadId,
      frames: stack.stackFrames ?? [],
      variables,
      reason: body.reason,
    });
  }
  async frame(frameId: number): Promise<DebugVariable[]> {
    if (!this.connection) return [];
    const scopes = await this.connection.request("scopes", { frameId });
    const variables: DebugVariable[] = [];
    for (const scope of (scopes.scopes ?? []).filter(
      (scope: any) => !scope.expensive,
    ))
      variables.push(...(await this.variables(scope.variablesReference)));
    return variables.filter(
      (variable, index) =>
        variables.findIndex(
          (other) =>
            other.name === variable.name &&
            other.value === variable.value &&
            other.type === variable.type,
        ) === index,
    );
  }
  async variables(variablesReference: number): Promise<DebugVariable[]> {
    return (
      (await this.connection?.request("variables", { variablesReference }))
        ?.variables ?? []
    );
  }
  async command(
    command: "continue" | "next" | "stepIn" | "stepOut" | "pause" | "stop",
  ) {
    if (command === "stop") return this.close();
    if (!this.connection) throw new Error("Debugger is not running");
    await this.connection.request(command, {
      threadId:
        this.state.threadId ??
        (await this.connection.request("threads")).threads?.[0]?.id,
    });
  }
  async close() {
    ++this.epoch;
    try {
      await this.connection?.request(
        "disconnect",
        { terminateDebuggee: true },
        2000,
      );
    } catch {
      /* adapter already exited */
    }
    this.connection?.close();
    this.socket?.destroy();
    this.child?.kill();
    this.connection = null;
    this.socket = null;
    this.child = null;
    this.update({ status: "idle", frames: [], variables: [] });
  }
}
