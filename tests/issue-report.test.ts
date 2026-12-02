import test from "node:test";
import assert from "node:assert/strict";
import { IssueReports } from "../src/main/issue-report";
import { ReportDiagnostics } from "../src/main/report-diagnostics";

const image = Buffer.from("synthetic image");
const issue = "/repos/AsaevichNikita/sreda/issues";
test("report captures bounded diagnostic metadata and isolates projects", () => {
  const diagnostics = new ReportDiagnostics();
  const error = new Error(
    "permission denied at /private/location with credentials",
  );
  error.stack =
    "Error: private\n at run (/private/user/secret/dist/main.cjs:15:12)";
  diagnostics.rejected("inspectPod", error);
  diagnostics.rejected("inspectPod", error);
  const [event] = diagnostics.snapshot();
  assert.equal(event.reason, "access-denied");
  assert.equal(event.count, 2);
  assert.equal(event.frame, "main.cjs:15:12");
  assert.doesNotMatch(JSON.stringify(event), /private|credentials|secret/);
  for (let i = 1; i <= 20; i++) diagnostics.event({ type: "runExit", code: i });
  assert.equal(diagnostics.snapshot().length, 16);
  diagnostics.reset();
  assert.deepEqual(diagnostics.snapshot(), []);
});

test("browser report uses the fixed repository and preserves an explicit note", () => {
  const reports = new IssueReports(async () => {
    throw Error("unexpected network request");
  });
  const first = reports.prepare(image, "0.5.3", "devops", []);
  const note = "Ошибка карты & namespace";
  const draft = reports.browser(first.id, note);
  const url = new URL(draft.url);
  assert.equal(url.origin, "https://github.com");
  assert.equal(url.pathname, "/AsaevichNikita/sreda/issues/new");
  assert.ok(url.searchParams.get("body")?.includes(note));
  assert.ok(url.searchParams.get("body")?.includes("Mode: devops"));
  assert.deepEqual(draft.image, image);
  assert.throws(
    () => reports.browser(first.id, "x".repeat(1001)),
    /REPORT_DESCRIPTION/,
  );
  assert.throws(
    () => reports.browser(first.id, "界".repeat(900)),
    /REPORT_URL_LENGTH/,
  );
  reports.prepare(image, "0.5.3", "developer", []);
  assert.throws(() => reports.browser(first.id, note), /REPORT_EXPIRED/);
});

test("retry attaches the screenshot to the original issue", async () => {
  const calls: string[] = [];
  const reports = new IssueReports(async (endpoint, payload) => {
    calls.push(endpoint);
    if (endpoint === issue) return { number: 17 };
    if (calls.length === 2) throw Error("REPORT_PERMISSION");
    assert.equal(payload.type, "embedded_html");
    assert.ok(payload.body.includes(image.toString("base64")));
    return {};
  });
  const { id } = reports.prepare(image, "0.5.3", "developer", []);
  const url = "https://github.com/AsaevichNikita/sreda/issues/17";
  assert.deepEqual(await reports.submit(id, "test"), { url, attached: false });
  assert.equal(reports.browser(id, "test").url, url);
  assert.deepEqual(await reports.submit(id, "test"), { url, attached: true });
  assert.deepEqual(calls, [
    issue,
    issue + "/17/artifacts",
    issue + "/17/artifacts",
  ]);
  await assert.rejects(reports.submit(id, ""), /REPORT_EXPIRED/);
});

test("double clicks and a lost creation response do not duplicate reports", async () => {
  let fail!: (e: Error) => void;
  let calls = 0;
  const reports = new IssueReports(() => {
    calls++;
    return new Promise((_resolve, reject) => {
      fail = reject;
    });
  });
  const { id } = reports.prepare(image, "0.5.3", "devops", []);
  const sending = reports.submit(id, "");
  await assert.rejects(reports.submit(id, ""), /REPORT_BUSY/);
  assert.throws(() => reports.browser(id, ""), /REPORT_BUSY/);
  fail(Error("REPORT_NETWORK"));
  await assert.rejects(sending, /REPORT_NETWORK/);
  await assert.rejects(reports.submit(id, ""), /REPORT_UNCERTAIN/);
  assert.throws(() => reports.browser(id, ""), /REPORT_UNCERTAIN/);
  assert.equal(calls, 1);
});

test("browser handoff fits the OS URL limit and retains the most recent error", () => {
  const events = new ReportDiagnostics();
  for (let i = 1; i <= 16; i++)
    events.rejected(
      "test-operation-" + i,
      Error("DEVOPS_GITHUB_FOLDER_MISSING"),
    );
  const reports = new IssueReports(async () => ({}));
  const { id } = reports.prepare(image, "0.5.3", "devops", events.snapshot());
  const { url } = reports.browser(id, "Неверная папка");
  assert.ok(url.length <= (process.platform === "win32" ? 2081 : 7900));
  assert.ok(
    new URL(url).searchParams.get("body")?.includes("test-operation-16"),
  );
});
