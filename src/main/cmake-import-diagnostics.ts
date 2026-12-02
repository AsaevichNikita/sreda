import type { CMakeCall } from "./cmake-literals";
import { nearName } from "./cmake-link-diagnostics";

// The argument position identifies the options that are legal at the marked call.
const fields:Record<string,{arg:number; values:string[]; after?:string}> = {
  "list-filter-direction":{arg:2,after:"FILTER",values:["INCLUDE","EXCLUDE"]},
  "list-sort-order":{arg:1,after:"ORDER",values:["ASCENDING","DESCENDING"]},
  "list-sort-case":{arg:1,after:"CASE",values:["SENSITIVE","INSENSITIVE"]},
  "list-sort-compare":{arg:1,after:"COMPARE",values:["STRING","FILE_BASENAME","NATURAL"]},
  "list-transform-action":{arg:2,after:"TRANSFORM",values:["APPEND","PREPEND","TOLOWER","TOUPPER","STRIP","GENEX_STRIP","REPLACE"]},
  "string-unexpected-subcommand":{arg:0,values:["FIND","REPLACE","REGEX","APPEND","PREPEND","CONCAT","JOIN","TOLOWER","TOUPPER","LENGTH","SUBSTRING","STRIP","GENEX_STRIP","REPEAT","COMPARE","ASCII","HEX","CONFIGURE","RANDOM","TIMESTAMP","UUID","JSON"]},
  "math-output-format":{arg:1,after:"OUTPUT_FORMAT",values:["DECIMAL","HEXADECIMAL"]},
  "path-get-component-unknown":{arg:2,after:"GET",values:["ROOT_NAME","ROOT_DIRECTORY","ROOT_PATH","FILENAME","EXTENSION","STEM","RELATIVE_PART","PARENT_PATH"]},
};

export const importEditCodes = new Set([...Object.keys(fields),"include-unknown-module","custom-command-bad-target","install-target-missing","interface-target-pch"]);

export function cmakeKeywordEdit(code:string, message:string, call:CMakeCall) {
  const field = fields[code];
  if (!field) return;
  const at = field.after ? call.args.findIndex(arg => arg.value === field.after) : 0;
  if (at < 0) return;
  const token = call.args[at+field.arg];
  if (!token?.value || !message.includes(token.value)) return;
  const upper = token.value.toUpperCase();
  const candidates = field.values.filter(value => token.value !== value && (upper === value || nearName(upper,value)));
  if (candidates.length === 1) return {token,to:candidates[0]};
}

const commonModules = ["CheckCSourceCompiles","CheckCXXSourceCompiles","CheckCSourceRuns","CheckCXXSourceRuns",
  "CheckCCompilerFlag","CheckCXXCompilerFlag","CheckIncludeFile","CheckIncludeFileCXX","CheckSymbolExists",
  "CheckTypeSize","CheckIPOSupported","CTest","GNUInstallDirs","CMakePackageConfigHelpers","FetchContent"];
export function nearbyModule(name:string) {
  const candidates = commonModules.filter(module => nearName(name,module));
  return candidates.length === 1 ? candidates[0] : undefined;
}

export const generatedImportLocations = new Set(["pch-reuse-nonexistent","install-export-missing",
  "link-library-feature-unsupported","link-group-missing-feature"]);
export function importDeclaration(code:string, message:string, calls:CMakeCall[], text:string) {
  const msg = message.replace(/\s+/g," ");
  const candidates = calls.flatMap(call => {
    if (!call.topLevel) return [];
    const [first,second,third] = call.args;
    if (code === "install-export-missing") {
      const name = /given unknown export "([^"]+)"/i.exec(msg)?.[1];
      return call.command.value === "install" && first?.value === "EXPORT" && name && second?.value === name ? [second] : [];
    }
    if (code === "pch-reuse-nonexistent") {
      const match = /Target "([^"]+)" for the "([^"]+)" target's "PRECOMPILE_HEADERS_REUSE_FROM"/i.exec(msg);
      return match && call.command.value === "target_precompile_headers" && first?.value === match[2] &&
        second?.value === "REUSE_FROM" && third?.value === match[1] ? [third] : [];
    }
    const ref = /Feature '([\w]+)'.*generator-expression '\$<(LINK_LIBRARY|LINK_GROUP)>'.*link target '([^']+)'/.exec(msg);
    if (!ref || call.command.value !== "target_link_libraries" || first?.value !== ref[3]) return [];
    const needle = "$<" + ref[2] + ":" + ref[1] + ",";
    return call.args.filter(token => text.startsWith(needle,token.offset)).map(token => ({offset:token.offset+ref[2].length+3,value:ref[1]}));
  });
  return candidates.length === 1 ? candidates[0] : undefined;
}
