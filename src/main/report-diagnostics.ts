import type { IDEEvent } from "../shared/types";
import { errorMessage } from "../shared/error-message";

const knownCodes = new Set([
  "DEVOPS_GITHUB_URL",
  "DEVOPS_GITHUB_REF",
  "DEVOPS_GITHUB_FOLDER",
  "DEVOPS_GITHUB_FOLDER_MISSING",
  "DEVOPS_GITHUB_NOT_FOUND",
  "DEVOPS_GITHUB_LIMIT",
  "DEVOPS_GITHUB_NETWORK",
  "DEVOPS_GITHUB_TIMEOUT",
  "DEVOPS_CONFIG_INPUT",
  "DEVOPS_VALUES",
  "DEVOPS_OVERLAY",
  "DEVOPS_KUBE_NO_CONTEXT",
  "DEVOPS_CONFIG_PROJECT",
  "FIX_UNSUPPORTED",
  "FIX_OPEN_FILES",
  "FIX_STALE",
  "RUN_TARGET_MISSING",
  "WORKSPACE_SWITCHING",
  "ENOENT",
  "EACCES",
  "EPERM",
  "ETIMEDOUT",
  "ECONNREFUSED",
  "ENOTFOUND",
  "BUILD_FAILED",
]);
const categories: [RegExp, string][] = [
  [/forbidden|permission denied/i, "access-denied"],
  [/unauthorized|provide credentials/i, "authentication"],
  [/timed? out/i, "timeout"],
  [/not found|does not exist/i, "not-found"],
  [/TOOL_MISSING/, "missing-tool"],
  [/invalid|parse error|syntax error/i, "invalid-input"],
  [/connect|network/i, "connection"],
];
type Failure = {
  time: string;
  operation: string;
  reason: string;
  frame?: string;
  count: number;
};
export class ReportDiagnostics {
  private entries: Failure[] = [];
  reset() {
    this.entries = [];
  }
  private add(operation: string, reason: string, frame?: string) {
    const time = new Date().toISOString();
    const last = this.entries.at(-1);
    if (
      last &&
      last.operation === operation &&
      last.reason === reason &&
      last.frame === frame
    ) {
      last.count++;
      last.time = time;
      return;
    }
    this.entries.push({ time, operation, reason, frame, count: 1 });
    if (this.entries.length > 16) this.entries.shift();
  }
  rejected(operation: string, error: unknown) {
    const message = errorMessage(error);
    const code = knownCodes.has(message)
      ? message
      : (categories.find(([r]) => r.test(message))?.[1] ?? "operation-failed");
    const frame =
      error instanceof Error
        ? /[\\/]dist[\\/](main\.cjs:\d+:\d+)\)?(?:\r?\n|$)/.exec(
            error.stack ?? "",
          )?.[1]
        : undefined;
    this.add(operation, code, frame);
  }
  event(event: IDEEvent) {
    if (event.type === "runExit" && event.code && Number.isInteger(event.code))
      this.add("run", "exit-" + event.code);
    if (event.type === "diagnostics" || event.type === "formatDiagnostics") {
      const errors = event.items.filter((d) => d.severity === "error");
      if (!errors.length) return;
      const codes = new Set<string>();
      for (const diagnostic of errors) {
        const code = String(diagnostic.code ?? "");
        // Only standard numeric codes. Other providers may put project identifiers in this field.
        if (
          /^(?:CS|CA|CSHARP|MSB|NETSDK|NU|LNK|SC|DL|TS|C|E|F|W)\d{3,5}$/.test(
            code,
          )
        )
          codes.add(code);
        if (codes.size === 4) break;
      }
      this.add("diagnostics", ["errors-" + errors.length, ...codes].join(" "));
    }
  }
  snapshot() {
    return this.entries.map((e) => ({ ...e }));
  }
}
