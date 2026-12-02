import { spawn, type ChildProcess } from "node:child_process";
import { readWindowsBuildOutput } from "./windows-build-output";

// Node reads the IDE's child-process pipes as UTF-8. A Windows JVM can
// otherwise encode compiler paths and console output using the system code page.
export const javaOutputEncoding = [
  "-Dstdout.encoding=UTF-8",
  "-Dstderr.encoding=UTF-8",
];

export interface Result {
  code: number;
  stdout: string;
  stderr: string;
}
export function execute(
  command: string,
  args: string[],
  cwd: string,
  options: {
    input?: string;
    output?: (text: string) => void;
    spawned?: (child: ChildProcess) => void;
    env?: NodeJS.ProcessEnv;
    nativeBuildOutput?: boolean;
  } = {},
): Promise<Result> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd,
      env: options.env ?? process.env,
      windowsHide: true,
      shell: false,
      detached: process.platform !== "win32",
    });
    options.spawned?.(child);
    let stdout = "",
      stderr = "";
    const stdoutChunk = (chunk: string) => {
      stdout = (stdout + chunk).slice(-8_000_000);
      options.output?.(chunk);
    };
    const stderrChunk = (chunk: string) => {
      stderr = (stderr + chunk).slice(-8_000_000);
      options.output?.(chunk);
    };
    if (process.platform === "win32" && options.nativeBuildOutput) {
      readWindowsBuildOutput(child.stdout,stdoutChunk);
      readWindowsBuildOutput(child.stderr,stderrChunk);
    } else {
      child.stdout.setEncoding("utf8").on("data",stdoutChunk);
      child.stderr.setEncoding("utf8").on("data",stderrChunk);
    }
    child.on("error", reject);
    child.on("close", (code) => resolve({ code: code ?? -1, stdout, stderr }));
    if (options.input !== undefined) child.stdin.end(options.input);
    else child.stdin.end();
  });
}
export async function killTree(child: ChildProcess | null): Promise<void> {
  if (!child?.pid || child.exitCode !== null) return;
  if (process.platform === "win32") {
    await execute(
      "taskkill",
      ["/PID", String(child.pid), "/T", "/F"],
      process.cwd(),
    );
  } else {
    try {
      process.kill(-child.pid, "SIGTERM");
    } catch {
      child.kill("SIGTERM");
    }
  }
}
