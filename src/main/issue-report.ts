import { randomUUID } from "node:crypto";
import { execFile } from "node:child_process";
import { tmpdir } from "node:os";
import { type ReportDiagnostics } from "./report-diagnostics";

const repo = "AsaevichNikita/sreda";
const site = "https://github.com/" + repo;
type GitHub = (
  endpoint: string,
  payload: Record<string, string>,
) => Promise<{ number?: number }>;
export function reportBody(note: string, tech: string, id: string) {
  // Keep the reporter’s description separate from GitHub mentions and HTML.
  const description = note
    .trim()
    .replace(/@/g, "＠")
    .replace(/[<>]/g, (c) => (c === "<" ? "‹" : "›"));
  return (
    (description || "Sent from Sreda IDE.") +
    "\n\n<details><summary>Technical information</summary>\n\n```text\n" +
    tech +
    "\n```\n</details>\n\n<!-- sreda-report-" +
    id +
    " -->"
  );
}
export class IssueReports {
  private current?: {
    id: string;
    image: Buffer;
    tech: string;
    created?: number;
    pending: boolean;
    ambiguous?: boolean;
  };
  constructor(private github: GitHub) {}
  prepare(
    image: Buffer,
    version: string,
    mode: "devops" | "developer",
    history: ReturnType<ReportDiagnostics["snapshot"]>,
  ) {
    if (this.current?.pending) throw Error("REPORT_BUSY");
    const id = randomUUID();
    const tech = [
      "Sreda " + version,
      process.platform + " / " + process.arch,
      "Electron " + process.versions.electron,
      "Mode: " + mode,
      ...history.map((e) =>
        [e.time, e.operation, e.reason, e.frame, "x" + e.count]
          .filter(Boolean)
          .join(" · "),
      ),
    ].join("\n");
    this.current = { id, image, tech, pending: false };
    return { id, image: "data:image/jpeg;base64," + image.toString("base64") };
  }
  clear(id?: string) {
    if (id !== undefined && (this.current?.id !== id || this.current.pending))
      return;
    this.current = undefined;
  }
  private request(id: string, note: string) {
    const r = this.current;
    if (!r || r.id !== id) throw Error("REPORT_EXPIRED");
    if (typeof note !== "string" || note.length > 1000)
      throw Error("REPORT_DESCRIPTION");
    const body = reportBody(note, r.tech, id),
      title =
        "Sreda IDE · " +
        (note.trim().split(/\r?\n/)[0]?.slice(0, 100) || "Problem report");
    return { r, body, title };
  }
  async submit(id: string, note: string) {
    const { r, body, title } = this.request(id, note);
    if (r.pending) throw Error("REPORT_BUSY");
    if (r.ambiguous) throw Error("REPORT_UNCERTAIN");
    r.pending = true;
    try {
      if (!r.created) {
        let response;
        try {
          response = await this.github("/repos/" + repo + "/issues", {
            title,
            body,
          });
        } catch (error) {
          if (error instanceof Error && error.message === "REPORT_NETWORK")
            r.ambiguous = true;
          throw error;
        }
        if (
          !Number.isSafeInteger(response.number) ||
          Number(response.number) <= 0
        ) {
          r.ambiguous = true;
          throw Error("REPORT_UNCERTAIN");
        }
        r.created = response.number!;
      }
      const url = site + "/issues/" + r.created;
      try {
        await this.github(
          "/repos/" + repo + "/issues/" + r.created + "/artifacts",
          {
            name: "Sreda screenshot",
            type: "embedded_html",
            body:
              '<img alt="Sreda window" style="max-width:100%" src="data:image/jpeg;base64,' +
              r.image.toString("base64") +
              '">',
          },
        );
      } catch {
        return { url, attached: false };
      }
      this.clear();
      return { url, attached: true };
    } finally {
      r.pending = false;
    }
  }
  browser(id: string, note: string) {
    const { r, title, body } = this.request(id, note);
    if (r.pending) throw Error("REPORT_BUSY");
    if (r.ambiguous) throw Error("REPORT_UNCERTAIN");
    if (r.created)
      return { image: r.image, url: site + "/issues/" + r.created };
    const limit = process.platform === "win32" ? 2081 : 7900;
    const form = (subject: string, details: string) =>
      site +
      "/issues/new?" +
      new URLSearchParams({ title: subject, body: details });
    let url = form(title, body);
    if (url.length > limit) {
      const lines = r.tech.split("\n");
      const header = lines.slice(0, 4),
        recent = lines.slice(4);
      do {
        url = form(
          "Sreda IDE · Problem report",
          reportBody(note, [...header, ...recent].join("\n"), id),
        );
        if (url.length <= limit) break;
        recent.shift();
      } while (recent.length);
      if (url.length > limit) throw Error("REPORT_URL_LENGTH");
    }
    return { image: r.image, url };
  }
}

// gh sends the request itself. Credentials remain in the user's GitHub CLI credential store.
export async function githubReportRequest(
  endpoint: string,
  payload: Record<string, string>,
) {
  const cmd = execFile(
    "gh",
    [
      "api",
      "--hostname",
      "github.com",
      "--method",
      "POST",
      "--input",
      "-",
      endpoint,
    ],
    {
      cwd: tmpdir(),
      windowsHide: true,
      timeout: 25000,
      maxBuffer: 500000,
      env: { ...process.env, GH_PROMPT_DISABLED: "1", GH_PAGER: "cat" },
    },
  );
  const result = new Promise<{ number?: number }>((resolve, reject) => {
    let output = "",
      err = "";
    cmd.stdout?.on("data", (c) => (output += c));
    cmd.stderr?.on("data", (c) => (err += c));
    cmd.on("error", (e) =>
      reject(
        Error(
          (e as NodeJS.ErrnoException).code === "ENOENT"
            ? "REPORT_BROWSER"
            : "REPORT_NETWORK",
        ),
      ),
    );
    cmd.on("close", (code) => {
      if (code !== 0) {
        const reason = /gh auth login|not logged|authentication|HTTP 401/i.test(
          err,
        )
          ? "REPORT_BROWSER"
          : /HTTP 403|HTTP 404|HTTP 410|HTTP 422/i.test(err)
            ? "REPORT_PERMISSION"
            : /HTTP 429/i.test(err)
              ? "REPORT_RATE"
              : "REPORT_NETWORK";
        reject(Error(reason));
        return;
      }
      try {
        resolve(JSON.parse(output));
      } catch {
        reject(Error("REPORT_NETWORK"));
      }
    });
  });
  cmd.stdin?.on("error", () => {});
  cmd.stdin?.end(JSON.stringify(payload));
  return result;
}

export function hasGitHubSession() {
  return new Promise<boolean>((resolve) =>
    execFile(
      "gh",
      ["auth", "status", "--hostname", "github.com", "--active"],
      {
        cwd: tmpdir(),
        windowsHide: true,
        timeout: 6000,
        env: { ...process.env, GH_PROMPT_DISABLED: "1" },
      },
      (error) => resolve(!error),
    ),
  );
}
