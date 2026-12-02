import fixtures from "./cpp-standard-header-cases.json" with { type: "json" };
import headers from "../../src/shared/cpp-standard-headers.json" with { type: "json" };
import type { ExampleSuite } from "./native-example";

const inputs = ["scripts/diagnostics/cpp-standard-header-fixtures.ts","scripts/diagnostics/cpp-standard-header-cases.json",
  "src/shared/cpp-standard-headers.json","src/shared/cpp-standard-header.ts","src/main/cpp-standard-header-fix.ts",
  "src/main/language.ts","src/shared/diagnostic-example.ts","scripts/diagnostics/editor-probe.ts",
  "scripts/diagnostics/check-native-examples.ts","tests/e2e/native-example-ui.ts","tests/e2e/cpp-standard-headers.spec.ts"];
type Header = keyof typeof fixtures;
function example(header:Header, knownStd:boolean, guarded:boolean) {
  const {symbol,body} = fixtures[header], decl = "std::" + symbol;
  const prefix = guarded ? "// Public API\n#ifndef APP_API_HPP\n#define APP_API_HPP\n" : "";
  const existing = knownStd ? "#include <cstddef>\n" : "";
  const declaration = knownStd ? "using byte_count = std::size_t;\n" : "";
  const program = declaration + (guarded ? "inline int read_header()" : "int main()") + " {\n  " + body + "\n}\n" + (guarded ? "#endif\n" : "");
  const include = "#include <" + header + ">";
  return { id:header + (knownStd ? "-known-std" : ""), before:body, after:include + "\n\n" + body,
    ru:"Объявление " + decl + " находится в <" + header + ">. Подключите этот заголовок до первого обращения.",
    en:"The declaration of " + decl + " is provided by <" + header + ">. Include that header before the first use.",
    code:knownStd ? "no_member" : "undeclared_var_use", documentation:"https://eel.is/c++draft/" + headers[header].section,
    bad:prefix + existing + program, good:prefix + existing + include + "\n" + program, action:"Include <" + header + ">",
    client:guarded ? '#include "api.hpp"\nint main() { return read_header(); }\n' : undefined };
}

export const stdSourceSuite: ExampleSuite = {name:"cpp-standard-includes",language:"cpp",undo:"vector",inputs,
  examples:(Object.keys(fixtures) as Header[]).map(header => example(header,false,false))};
export const stdHeaderSuite: ExampleSuite = {name:"cpp-standard-include-guards",language:"cpp",header:"api.hpp",undo:"vector-known-std",inputs,
  examples:(["vector","iostream","algorithm","filesystem","chrono"] as const).map(header => example(header,true,true))};
