import { spawn, type ChildProcess } from "node:child_process";
import { randomBytes } from "node:crypto";
import { accessSync, constants } from "node:fs";
import { availableParallelism } from "node:os";
import path from "node:path";

type Connection = { endpoint: URL; key: string };

// Keep the runtime independent of the project, inherited provider settings and
// user-installed model servers. Only the main process knows this session key.
function runtimeEnvironment(directory: string, key: string) {
  const env: NodeJS.ProcessEnv = { LLAMA_API_KEY: key };
  for (const name of ["SystemRoot", "WINDIR", "TEMP", "TMP", "TMPDIR", "LANG"]) {
    if (process.env[name]) env[name] = process.env[name];
  }
  if (process.platform === "linux") env.LD_LIBRARY_PATH = directory;
  return env;
}

export class LocalAssistant {
  private child?: ChildProcess;
  private connection?: Promise<Connection>;
  private idleTimer?: NodeJS.Timeout;

  constructor(private readonly directory: string) {}

  private start() {
    const executable = path.join(this.directory,
      process.platform === "win32" ? "llama-server.exe" : "llama-server");
    const model = path.join(this.directory, "model.gguf");
    try {
      accessSync(executable, constants.X_OK);
      accessSync(model, constants.R_OK);
    } catch {
      throw Error("AI_LOCAL_MISSING");
    }

    const key = randomBytes(32).toString("hex");
    const threads = Math.max(1, Math.min(4, availableParallelism() - 1));
    const child = spawn(executable, [
      "--model", model, "--alias", "sreda", "--offline",
      "--host", "127.0.0.1", "--port", "0",
      "--no-webui", "--no-slots", "--no-agent",
      "--threads", String(threads), "--gpu-layers", "0",
      "--parallel", "1", "--ctx-size", "8192", "--no-context-shift",
      "--cache-ram", "0",
    ], {
      cwd: this.directory,
      env: runtimeEnvironment(this.directory, key),
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    });
    this.child = child;
    return new Promise<Connection>((resolve, reject) => {
      let output = "";
      const failed = () => {
        clearTimeout(timeout);
        if (this.child === child) this.stop();
        if (process.platform === "win32" && ((child.exitCode ?? 0) >>> 0) === 0xc0000135) {
          reject(Error("AI_LOCAL_RUNTIME"));
          return;
        }
        reject(Error(/out of memory|failed to allocate|bad_alloc/i.test(output)
          ? "AI_LOCAL_MEMORY" : "AI_LOCAL_START"));
      };
      const timeout = setTimeout(failed, 45_000);
      child.once("error", failed);
      child.once("close", failed);
      // Port 0 lets the OS allocate a free port without a probe/bind race.
      // Ignore every log line after startup, including any prompt text.
      const log = (chunk: Buffer) => {
        output = (output + chunk.toString()).slice(-8192);
        const address = output.match(/listening on (http:\/\/127\.0\.0\.1:\d+)\s/);
        if (!address) return;
        clearTimeout(timeout);
        child.stdout.off("data", log).resume();
        child.stderr.off("data", log).resume();
        output = "";
        resolve({ endpoint: new URL("/v1", address[1]), key });
      };
      child.stdout.on("data", log);
      child.stderr.on("data", log);
    });
  }

  async connect(signal: AbortSignal) {
    signal.throwIfAborted();
    clearTimeout(this.idleTimer);
    this.connection ??= this.start();
    const ready = this.connection;
    return new Promise<Connection>((resolve, reject) => {
      const cancel = () => reject(signal.reason);
      signal.addEventListener("abort", cancel, { once: true });
      ready.then(resolve, reject).finally(() => signal.removeEventListener("abort", cancel));
    });
  }

  release() {
    clearTimeout(this.idleTimer);
    this.idleTimer = setTimeout(() => this.stop(), 5 * 60_000);
    this.idleTimer.unref();
  }

  stop() {
    clearTimeout(this.idleTimer);
    const child = this.child;
    this.child = undefined;
    this.connection = undefined;
    if (child && child.exitCode === null && child.signalCode === null) child.kill();
  }
}
