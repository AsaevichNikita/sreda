import { nearName } from "./cmake-link-diagnostics";
import type { CMakeCall } from "./cmake-literals";

const permissions = ["OWNER","GROUP","WORLD"].flatMap(who => ["READ","WRITE","EXECUTE"].map(mode => who + "_" + mode)).concat("SETUID","SETGID");
const installTypes = ["BIN","SBIN","LIB","INCLUDE","SYSCONF","SHAREDSTATE","LOCALSTATE","RUNSTATE","DATA","INFO","LOCALE","MAN","DOC","LIBEXEC"];
export const installEdits = new Set(["export-file-extension","install-export-file-extension","export-target-missing",
  "export-set-not-found","install-unknown-permission","install-unknown-type","install-namelink-artifact-group"]);
export const installGenerated = new Set(["export-reserved-property","export-dynamic-property","install-export-source-path","export-missing-dependency"]);

// Some CMake versions report only "install unknown error." for FILES and
// PROGRAMS. Recognize a complete, unambiguous literal signature before
// attributing such an error to the permission list.
export function invalidFilePermission(call:CMakeCall) {
  const words = call.args;
  if (call.command.value !== "install" || !["FILES","PROGRAMS"].includes(words[0]?.value)) return;
  const dest = words.findIndex(w=>w.value === "DESTINATION");
  if (dest < 2 || words[dest+2]?.value !== "PERMISSIONS" || words.some(w=>!w.value)) return;
  const rejected = words.slice(dest+3).filter(w=>!permissions.includes(w.value));
  if (rejected.length !== 1 || !permissions.some(value=>nearName(rejected[0].value,value))) return;
  return rejected[0].value;
}

export function installCorrection(code:string, message:string, call:CMakeCall, preceding:CMakeCall[]) {
  const words = call.args;
  let original:string | undefined, options:string[] = [];
  let index = -1;
  if (code === "export-file-extension" || code === "install-export-file-extension") {
    original = /(?:given filename|invalid export file name) "([^"]+)"/.exec(message)?.[1];
    index = words.findIndex(word=>word.value === "FILE") + 1;
    const parts = /^(.+)\.([A-Za-z]+)$/.exec(original ?? "");
    if (!parts || !nearName(parts[2].toLowerCase(),"cmake") && parts[2].toLowerCase() !== "cmake") return;
    options = [parts[1] + ".cmake"];
  } else if (code === "export-target-missing") {
    original = /given target "([^"]+)"/.exec(message)?.[1];
    if (words[0]?.value !== "TARGETS") return;
    options = preceding.filter(c => /^add_(library|executable)$/.test(c.command.value) &&
      !c.args.some(w=>w.value === "ALIAS" || w.value === "IMPORTED")).map(c=>c.args[0]?.value);
  } else if (code === "export-set-not-found") {
    original = /Export set "([^"]+)"/.exec(message)?.[1];
    if (words[0]?.value !== "EXPORT") return;
    index = 1;
    options = preceding.filter(c => c.command.value === "install" && c.args[0]?.value === "TARGETS").flatMap(c => {
      const pos = c.args.findIndex(w=>w.value === "EXPORT");
      return pos > 0 && c.args[pos+1]?.value ? [c.args[pos+1].value] : [];
    });
  } else if (code === "install-unknown-type") {
    original = /given non-type "([^"]+)"/.exec(message)?.[1];
    index = words.findIndex(w=>w.value === "TYPE") + 1;
    options = installTypes;
  } else if (code === "install-unknown-permission") {
    original = /invalid (?:file|directory) permission "([^"]+)"/.exec(message)?.[1] ?? invalidFilePermission(call);
    options = permissions;
  } else if (code === "install-namelink-artifact-group") {
    if (!message.includes("given NAMELINK_COMPONENT option") || words[0]?.value !== "TARGETS" ||
        words.some(w=>w.value === "COMPONENT")) return;
    original = "NAMELINK_COMPONENT";
    index = words.findIndex(w=>w.value === original);
    const group = words.slice(1,index).filter(w=>/^(?:RUNTIME|LIBRARY|ARCHIVE|OBJECTS|FRAMEWORK|BUNDLE|FILE_SET|PUBLIC_HEADER|PRIVATE_HEADER|RESOURCE|CXX_MODULES_BMI)$/.test(w.value)).at(-1);
    if (group?.value !== "RUNTIME") return;
    options = ["COMPONENT"];
  } else return;
  if (!original) return;
  const matches = words.filter(w=>w.value === original);
  const token = index < 0 ? matches[0] : words[index];
  if (matches.length !== 1 || token?.value !== original) return;
  const exactReplacement = code.endsWith("file-extension") || code === "install-namelink-artifact-group";
  const candidates = [...new Set(options)].filter(value => value && value !== original &&
    (exactReplacement || nearName(original!,value) || value.toLowerCase() === original!.toLowerCase()));
  if (candidates.length === 1) return {token,to:candidates[0]};
}

// For generation errors CMake may report a manifest without a line. Navigate only
// when the named target and property identify one literal call in that manifest.
export function installDeclaration(code:string, message:string, calls:CMakeCall[]) {
  const msg = message.replace(/\s+/g," ");
  const target = /(?:[Tt]arget|includes target) "([^"]+)"/.exec(msg)?.[1];
  if (!target) return;
  const candidates = calls.filter(c=>c.topLevel).flatMap(c=>{
    const words = c.args;
    if (code === "export-missing-dependency") {
      const installed = /install\(EXPORT\s+"([^"]+)"/i.exec(msg)?.[1];
      if (installed) return c.command.value === "install" && words[0]?.value === "EXPORT" && words[1]?.value === installed ? [words[1]] : [];
      if (c.command.value !== "export" || words[0]?.value !== "TARGETS") return [];
      const stop = words.findIndex(w=>["FILE","APPEND","NAMESPACE","ANDROID_MK","CXX_MODULES_DIRECTORY","EXPORT_LINK_INTERFACE_LIBRARIES"].includes(w.value));
      return words.slice(1,stop < 0 ? undefined : stop).filter(w=>w.value === target);
    }
    if (code === "install-export-source-path") {
      return c.command.value === "target_include_directories" && words[0]?.value === target ? [words[0]] : [];
    }
    const property = /contains property "([^"]+)"/.exec(msg)?.[1];
    if (!property || c.command.value !== "set_target_properties") return [];
    const start = words.findIndex(w=>w.value === "PROPERTIES");
    if (start < 1 || !words.slice(0,start).some(w=>w.value === target)) return [];
    return words.filter((w,i)=>i > start && (i-start)%2 === 0 && words[i-1].value === "EXPORT_PROPERTIES" && w.value === property);
  });
  return candidates.length === 1 ? candidates[0] : undefined;
}
