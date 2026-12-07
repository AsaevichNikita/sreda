import { spawn, type ChildProcess } from "node:child_process";
import { createServer, isIP } from "node:net";
import type { DevOpsEnvironment, DevOpsTunnel, DevOpsTunnelStatus } from "../shared/devops";
import type { ToolRegistry } from "./tools";

const dns = /^[a-z0-9](?:[a-z0-9.-]{0,251}[a-z0-9])?$/i;
const validPort = (port: unknown) =>
  typeof port === "number" && Number.isInteger(port) && port > 0 && port <= 65535;
const validHost = (host: string) => isIP(host) !== 0 || dns.test(host);

export function validatedTunnel(value: DevOpsTunnel): DevOpsTunnel {
  const { destination, sshPort, localPort, remoteHost, remotePort } = value;
  const parts = typeof destination === "string" ? destination.split("@") : [];
  const user = parts.length === 2 ? parts[0] : undefined;
  if (!parts.length || parts.length > 2 || !validHost(parts.at(-1)!) ||
      (user !== undefined && !/^[a-zA-Z0-9_][a-zA-Z0-9_.-]{0,63}$/.test(user)) ||
      typeof remoteHost !== "string" || !validHost(remoteHost) ||
      ![sshPort, localPort, remotePort].every(validPort))
    throw new Error("DEVOPS_TUNNEL_INPUT");
  return { destination, sshPort, localPort, remoteHost, remotePort };
}

export function tunnelArguments(tunnel: DevOpsTunnel) {
  const { destination, sshPort, localPort, remoteHost, remotePort } = validatedTunnel(tunnel);
  const host = isIP(remoteHost) === 6 ? "[" + remoteHost + "]" : remoteHost;
  return [
    "-F", "none", "-v", "-N", "-T",
    "-o", "BatchMode=yes",
    "-o", "StrictHostKeyChecking=yes",
    "-o", "ExitOnForwardFailure=yes",
    "-o", "ConnectTimeout=10",
    "-o", "ServerAliveInterval=20",
    "-p", String(sshPort),
    "-L", `127.0.0.1:${localPort}:${host}:${remotePort}`,
    destination,
  ];
}

interface Session {
  config: DevOpsTunnel;
  status: DevOpsTunnelStatus;
  process?: ChildProcess;
  timeout?: ReturnType<typeof setTimeout>;
}

function canBind(port: number) {
  return new Promise<boolean>(resolve => {
    const probe = createServer();
    probe.once("error", () => resolve(false));
    probe.listen(port, "127.0.0.1", () => probe.close(() => resolve(true)));
  });
}

export class DevOpsTunnels {
  private sessions = new Map<string, Session>();

  status(id: string): DevOpsTunnelStatus {
    return this.sessions.get(id)?.status ?? "stopped";
  }
  stop(id: string) {
    const session = this.sessions.get(id);
    this.sessions.delete(id);
    clearTimeout(session?.timeout);
    session?.process?.kill();
  }
  close() {
    for (const id of this.sessions.keys()) this.stop(id);
  }
  reconcile(profiles: DevOpsEnvironment[]) {
    const configured = new Map(profiles.map(profile => [profile.id, profile.tunnel]));
    for (const [id, session] of this.sessions) {
      if (JSON.stringify(configured.get(id)) !== JSON.stringify(session.config)) this.stop(id);
    }
  }
  async start(id: string, config: DevOpsTunnel, tools: ToolRegistry, cwd: string) {
    const now = this.status(id);
    if (now === "starting" || now === "listening") return now;
    const args = tunnelArguments(config);
    const session: Session = { config, status: "starting" };
    this.sessions.set(id, session);
    try {
      const [executable, env, free] = await Promise.all([
        tools.require("ssh"), tools.environment(), canBind(config.localPort),
      ]);
      if (this.sessions.get(id) !== session) return this.status(id);
      if (!free) return session.status = "port-in-use";
      const child = spawn(executable, args, { cwd, env, windowsHide: true, stdio: ["ignore", "ignore", "pipe"] });
      session.process = child;
      let diagnostics = "";
      child.stderr.setEncoding("utf8").on("data", (chunk: string) => {
        diagnostics = (diagnostics + chunk).slice(-6000);
        const listening = `Local forwarding listening on 127.0.0.1 port ${config.localPort}.`;
        if (diagnostics.includes(listening)) {
          session.status = "listening";
          clearTimeout(session.timeout);
        }
      });
      const ended = () => {
        clearTimeout(session.timeout);
        session.process = undefined;
        if (/host key verification failed|host identification has changed|no .*host key is known/i.test(diagnostics))
          session.status = "host-key";
        else if (/permission denied|authentication failed/i.test(diagnostics))
          session.status = "authentication";
        else if (/address already in use/i.test(diagnostics))
          session.status = "port-in-use";
        else session.status = "connection-failed";
      };
      child.once("error", ended);
      child.once("close", ended);
      session.timeout = setTimeout(() => child.kill(), 15_000);
      return this.status(id);
    } catch (error) {
      if (this.sessions.get(id) === session) this.stop(id);
      throw error;
    }
  }
}
