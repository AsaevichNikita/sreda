import fs from "node:fs/promises";
import path from "node:path";
import type { Diagnostic } from "../shared/types";
import { cmakeCalls, type CMakeCall } from "./cmake-literals";
import { nearName } from "./cmake-link-diagnostics";
import { within } from "./workspace";
import { genexLocation } from "./cmake-genex-location";
import { cmakeKeywordEdit, generatedImportLocations, importDeclaration, importEditCodes, nearbyModule } from "./cmake-import-diagnostics";
import { findKeywordCaller, findKeywordEdit } from "./cmake-find-diagnostics";
import { invalidFilePermission, installCorrection, installDeclaration, installEdits, installGenerated } from "./cmake-install-diagnostics";

const declaresTarget = /^add_(?:executable|library|custom_target)$/;
const repairable = new Set(["alias-unknown-target", "alias-of-alias", "alias-target-kind",
  "link-missing-namespaced-target", "unknown-target-dependency", "target-does-not-exist",
  "target-source-missing", "subdirectory-missing", "interface-private-dependency", "probe-binary-relative", "probe-source-basename"]);

function readManifest(text: string) {
  const lines = text.split("\n"), starts = [0];
  for (const line of lines) starts.push(starts.at(-1)! + line.length + 1);
  return { text,lines, starts, calls: cmakeCalls(text) };
}

function only<T>(items: T[]) { return items.length === 1 ? items[0] : undefined; }

async function nearbyPath(root: string, manifest: string, rejected: string, directory: boolean, listRelative = false) {
  if (!listRelative && path.basename(manifest).toLowerCase() !== "cmakelists.txt") return;
  if (!/^(?:[\p{L}\p{N} ._-]+\/)*[\p{L}\p{N} ._-]+$/u.test(rejected)) return;
  const prefix = rejected.slice(0, rejected.lastIndexOf("/") + 1), name = rejected.slice(prefix.length);
  const folder = await within(root, path.resolve(path.dirname(manifest), prefix));
  const entries = await fs.readdir(folder, {withFileTypes:true});
  const match = only(entries.filter(item => nearName(name, item.name) && (directory ? item.isDirectory() : item.isFile())));
  if (!match) return;
  if (directory && !(await fs.stat(path.join(folder, match.name, "CMakeLists.txt"))).isFile()) return;
  return prefix + match.name;
}

async function replacement(issue: Diagnostic, call: CMakeCall, declarations: CMakeCall[], root: string, file: string) {
  const words = call.args, msg = issue.message.replace(/\s+/g, " ");
  const named = (name?: string) => name ? only(words.filter(token => token.value === name)) : undefined;
  const original = (name: string) => only(declarations.filter(d => d.args[0]?.value === name));
  let token, to: string | undefined;
  const keyword = cmakeKeywordEdit(String(issue.code),msg,call) ?? findKeywordEdit(issue.code,msg,call);
  if (keyword) return keyword;
  switch (issue.code) {
    case "probe-binary-relative": {
      const relative = /<bindir> is not an absolute path:\s*'([^']+)'/.exec(msg)?.[1];
      token = words[call.command.value === "try_run" ? 2 : 1];
      if (!relative || token?.value !== relative || !relative.split("/").every(part => /^[\w-][\w.-]*$/.test(part))) return;
      to = "${CMAKE_CURRENT_BINARY_DIR}/" + relative;
      break;
    }
    case "probe-source-basename": {
      const detail = /(SOURCE_FROM_(?:CONTENT|VAR|FILE)) given invalid filename "([^"]+)"/.exec(msg);
      if (!detail || words.filter(word => /^(?:SOURCES|SOURCE_FROM_(?:CONTENT|VAR|FILE))$/.test(word.value)).length !== 1) return;
      const pos = words.findIndex(word => word.value === detail[1]);
      token = words[pos + 1];
      if (pos < 0 || token?.value !== detail[2] || !/^(?:[\w.-]+\/)+[\w-]+[\w.-]*\.\w+$/.test(token.value)) return;
      to = path.posix.basename(token.value);
      break;
    }
    case "include-unknown-module": {
      const details = issue.message.split("\nCall Stack (most recent call first):",1)[0];
      const missing = /include could not find requested file:\s*([\s\S]+)/i.exec(details)?.[1].trim().replace(/\r?\n\s*/g," ");
      token = words[0];
      if (token?.listRelative) {
        const relative = token.listRelative;
        if (!missing || !path.isAbsolute(missing) ||
            path.relative(path.resolve(path.dirname(file),relative),path.normalize(missing)) !== "") return;
        token = {value:relative,offset:token.offset + "${CMAKE_CURRENT_LIST_DIR}/".length};
        to = await nearbyPath(root,file,relative,false,true);
      } else {
        if (!token?.value || missing !== token.value) return;
        to = token.value.endsWith(".cmake") ? await nearbyPath(root,file,token.value,false) : nearbyModule(token.value);
      }
      break;
    }
    case "interface-target-pch":
      token = only(words.filter(arg => arg.value === "PRIVATE" || arg.value === "PUBLIC"));
      if (token) to = "INTERFACE";
      break;
    case "custom-command-bad-target":
    case "install-target-missing": {
      const missing = /(?:No TARGET '([^']+)'|given target "([^"]+)")/i.exec(msg);
      token = named(missing?.[1] ?? missing?.[2]);
      if (!token || words[0]?.value !== (issue.code === "install-target-missing" ? "TARGETS" : "TARGET")) return;
      to = only(declarations.filter(d => !["ALIAS","IMPORTED"].includes(d.args[1]?.value) &&
        (issue.code !== "install-target-missing" || d.command.value !== "add_custom_target"))
        .map(d=>d.args[0].value).filter(name=>nearName(token!.value,name)));
      break;
    }
    case "alias-target-kind":
      if (words.length !== 3 || words[1].value !== "ALIAS" || !words[2].value) return;
      token = call.command;
      if (call.command.value === "add_library" && msg.includes('target "' + words[2].value + '" is not a library')) to = "add_executable";
      if (call.command.value === "add_executable" && msg.includes('target "' + words[2].value + '" is not an executable')) to = "add_library";
      break;
    case "alias-of-alias": {
      token = words[2];
      if (words.length !== 3 || words[1].value !== "ALIAS" || !token?.value || !msg.includes('target "' + token.value + '" is itself an ALIAS')) return;
      const alias = original(token.value);
      if (alias?.command.value === call.command.value && alias.args[1]?.value === "ALIAS") to = alias.args[2]?.value;
      break;
    }
    case "interface-private-dependency":
      token = only(words.filter(word => word.value === "PRIVATE" || word.value === "PUBLIC"));
      if (call.command.value !== "target_link_libraries" || !token) return;
      to = "INTERFACE";
      break;
    case "target-source-missing":
    case "subdirectory-missing": {
      const folder = issue.code === "subdirectory-missing";
      const name = folder ? /given source "([^"]+)" which is not an existing directory/i.exec(msg)?.[1] :
        /Cannot find source file:\s+([^\s]+)/.exec(msg)?.[1];
      token = named(name);
      if (token) to = await nearbyPath(root, file, token.value, folder);
      break;
    }
    default: {
      let targets = declarations;
      if (issue.code === "alias-unknown-target") {
        if (words.length !== 3 || words[1].value !== "ALIAS" || !msg.includes('target "' + words[2].value + '" does not already exist')) return;
        token = words[2];
        targets = targets.filter(d => d.command.value === call.command.value && d.args[1]?.value !== "ALIAS");
      } else if (issue.code === "unknown-target-dependency") {
        token = named(/dependency target "([^"]+)"/i.exec(msg)?.[1]);
        targets = targets.filter(d => d.args[0].value !== words[0]?.value);
      } else if (issue.code === "target-does-not-exist") {
        token = named(/for target "([^"]+)"/i.exec(msg)?.[1]);
        if (token !== words[0]) return;
      } else if (issue.code === "link-missing-namespaced-target") {
        token = named(/links to:\s*(\S+)\s+but the target was not found/i.exec(msg)?.[1]);
        targets = targets.filter(d => d.command.value === "add_library" && d.args[0].value.includes("::"));
      } else return;
      if (token?.value) {
        const rejected = token.value;
        to = only(targets.map(d => d.args[0].value).filter(name => nearName(rejected, name)));
      }
    }
  }
  if (token?.value && to && to !== token.value) return { token, to };
}

export async function locateConfigureIssues(issues: Diagnostic[], root: string, started: number) {
  const cache = new Map<string, ReturnType<typeof readManifest> & {stamp:number}>();
  for (const issue of issues) {
    if (issue.source !== "CMake") continue;
    const opaqueInstall = !issue.code && /^CMake Error at [^\n]+:\d+ \(install\):\s*install unknown error\.\s*$/i.test(issue.message.split("\nCall Stack",1)[0]);
    if (!opaqueInstall && typeof issue.code !== "string") continue;
    const code = opaqueInstall ? "install-unknown-permission" : String(issue.code);
    const locateTarget = issue.code === "unknown-source-language" || issue.code === "external-target-location";
    const findCaller = findKeywordCaller(code);
    const genex = issue.message.includes("Error evaluating generator expression:");
    if (!genex && !locateTarget && !findCaller && !repairable.has(code) && !importEditCodes.has(code) && !generatedImportLocations.has(code) && !installEdits.has(code) && !installGenerated.has(code)) continue;
    try {
      const file = await within(root, issue.path || path.join(root, "CMakeLists.txt"));
      let source = cache.get(file);
      if (!source) {
        const stat = await fs.stat(file);
        if (stat.mtimeMs >= started || !stat.isFile() || stat.size > 4_000_000) continue;
        source = { ...readManifest(await fs.readFile(file, "utf8")), stamp:stat.mtimeMs };
        cache.set(file, source);
      }
      const { calls, lines, starts, stamp } = source;
      const declarations = calls.filter(c => c.topLevel && declaresTarget.test(c.command.value) && c.args[0]?.value);
      let token, to;
      if (installGenerated.has(code)) {
        token = installDeclaration(code,issue.message,calls);
      } else if (generatedImportLocations.has(code)) {
        token = importDeclaration(code,issue.message,calls,source.text);
      } else if (locateTarget) {
        const name = /(?:linker language for target:\s*|link language for target "|imported target ")([\w.:+-]+)/i.exec(issue.message)?.[1];
        token = only(declarations.filter(c => c.args[0].value === name))?.args[0];
      } else {
        const entry = only(calls.filter(c => c.command.offset >= starts[issue.line - 1] && c.command.offset < (starts[issue.line] ?? Infinity)));
        const command = findCaller ?? /:\d+ \((\w+)\):/.exec(issue.message)?.[1].toLowerCase();
        if (!entry || entry.command.value !== command) continue;
        if (opaqueInstall && !invalidFilePermission(entry)) continue;
        const preceding=declarations.filter(d=>d.command.offset<entry.command.offset);
        const change = genex ? genexLocation(code,issue.message,entry,preceding) : installEdits.has(code)
          ? installCorrection(code,issue.message.replace(/\s+/g," "),entry,calls.filter(c=>c.topLevel && c.command.offset<entry.command.offset))
          : await replacement(issue, entry, preceding, root, file);
        if (change) ({token, to} = change);
      }
      if (!token || (await fs.stat(file)).mtimeMs !== stamp) continue;
      if (opaqueInstall) issue.code = code;
      const nextRow = starts.findIndex(next => next > token.offset);
      const row = nextRow < 0 ? starts.length-1 : nextRow-1;
      const line = lines[row].replace(/\r$/, ""), column = token.offset - starts[row] + 1;
      const from = line.slice(column - 1, column - 1 + token.value.length);
      Object.assign(issue, { path:file, line:row + 1, column, endColumn:column + from.length });
      if (to) Object.assign(issue, { reportedSourceLine:line, buildSourceStamp:stamp, cmakeReplacement:{from, to} });
    } catch { /* External and generated manifests can still be explained without a source edit. */ }
  }
}
