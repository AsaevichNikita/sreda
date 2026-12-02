import path from "node:path";
import rules from "../shared/cmake-find-rules.json";
import type { CMakeCall } from "./cmake-literals";
import { nearName } from "./cmake-link-diagnostics";

const checks = Object.entries(rules).map(([code, rule]) => ({ code, caller:rule.caller, match:new RegExp(rule.match,"i") }));

const packageOptions = ["CONFIG_MODE","HANDLE_COMPONENTS","NAME_MISMATCHED","HANDLE_VERSION_RANGE","FAIL_MESSAGE",
  "REASON_FAILURE_MESSAGE","VERSION_VAR","FOUND_VAR","REQUIRED_VARS"];
const versionOptions = ["HANDLE_VERSION_RANGE","RESULT_MESSAGE_VARIABLE"];

export function findKeywordCaller(code:unknown) {
  if (code === "find-module-unknown-keyword" || code === "find-version-unknown-keyword") return rules[code].caller;
}

export function findKeywordEdit(code:unknown, message:string, call:CMakeCall) {
  if (call.command.value !== findKeywordCaller(code)) return;
  const isVersion = code === "find-version-unknown-keyword";
  const invalid = isVersion ? /find_package_check_version\(\):\s*(\w+): unexpected arguments/i.exec(message)?.[1] :
    /Unknown keywords given to find_package_handle_standard_args\(\):\s*"(\w+)"/i.exec(message)?.[1];
  if (!invalid) return;
  const tokens = call.args.slice(isVersion ? 2 : 1).filter(arg=>arg.value === invalid);
  const upper = invalid.toUpperCase();
  const options = (isVersion ? versionOptions : packageOptions).filter(option=>
    invalid !== option && (upper === option || nearName(upper,option)));
  if (tokens.length === 1 && options.length === 1) return {token:tokens[0],to:options[0]};
}

// The standard module emits its errors through message(). The project call site
// is a separate frame, sometimes after several CMake installation paths.
export function findModuleIssue(file:string, message:string, stack:string[], root:string) {
  if (!/(?:^|[/\\])FindPackageHandleStandardArgs\.cmake$/i.test(file)) return;
  const rule = checks.find(check => check.match.test(message.replace(/\s+/g," ")));
  if (!rule) return;
  for (const frame of stack) {
    const match = /^\s+(.+):(\d+) \(([\w]+)\)\s*$/.exec(frame);
    if (!match || match[3].toLowerCase() !== rule.caller) continue;
    const source = path.resolve(root,match[1]), relative = path.relative(root,source);
    if (!relative || relative === ".." || relative.startsWith(".." + path.sep) || path.isAbsolute(relative)) continue;
    return {code:rule.code,path:source,line:Number(match[2])};
  }
  return {code:rule.code};
}
