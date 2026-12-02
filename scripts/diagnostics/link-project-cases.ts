// Each change is made in an imported CMake project. The correct program obtains
// its answer from another translation unit and prints it on successful execution.
export interface LinkCase {
  id: string;
  code: string;
  broken: Record<string,string>;
  repaired?: Record<string,string>;
  sourceLine?: string;
  pe?: boolean;
}
export const configFile = "cmake/libraries.cmake";
export const mainSource = '#include "api.hpp"\n#include <cstdio>\nint main() {\n    const int answer = value();\n    if (answer != 42) return 1;\n    std::printf("linked-%d\\n", answer);\n}\n';
const part = '#include "api.hpp"\nint value() { return 42; }\n';
const exe = 'add_executable(app main.cpp part.cpp)\n';
const library = 'add_library(mathkit STATIC part.cpp)\nadd_executable(app main.cpp)\ntarget_link_libraries(app\n  PRIVATE\n  "mathkit" # chosen by this application\n)\n';
export const libraryDraft = library.replace('"mathkit"', '"mathkti"');
const virtualHeader = 'struct Meter { virtual int read() const; virtual ~Meter() = default; };\nstruct Counter : Meter { int read() const override { return 42; } };\n';
const virtualMain = mainSource.replace('const int answer = value();', 'Counter counter;\n    const int answer = counter.read();');
const linkOption = (option: string) => exe + 'target_link_options(app PRIVATE "LINKER:' + option + '")\n';
export const projectFiles: Record<string,string> = {
  "CMakeLists.txt": 'cmake_minimum_required(VERSION 3.20)\nproject(imported LANGUAGES CXX)\ninclude(cmake/libraries.cmake)\n',
  [configFile]: exe,
  "api.hpp": "#pragma once\nint value();\n",
  "main.cpp": mainSource,
  "part.cpp": part,
};
const arch = 'execute_process(COMMAND "${CMAKE_CXX_COMPILER}" --target=i686-w64-windows-gnu -c "${CMAKE_SOURCE_DIR}/arch.cpp" -o "${CMAKE_BINARY_DIR}/foreign.obj" COMMAND_ERROR_IS_FATAL ANY)\n';
export const linkCases: LinkCase[] = [
  { id: "target-omits-implementation", code: "missing-definition", broken: { [configFile]: "add_executable(app main.cpp)\n" }, sourceLine: "main.cpp:4" },
  { id: "overload-mismatch", code: "missing-definition", broken: { "part.cpp": "int value(int n) { return n + 42; }\n" }, sourceLine: "main.cpp:4" },
  { id: "two-definitions", code: "duplicate-definition", broken: { [configFile]: "add_executable(app main.cpp part.cpp second.cpp)\n", "second.cpp": part }, sourceLine: "part.cpp:2" },
  { id: "two-programs-one-target", code: "duplicate-entry", broken: { [configFile]: "add_executable(app main.cpp part.cpp second.cpp)\n", "second.cpp": "int main() { return 3; }\n" }, sourceLine: "main.cpp:3" },
  { id: "no-virtual-definition", code: "missing-vtable", broken: { "api.hpp": virtualHeader, "main.cpp": virtualMain, "part.cpp": '#include "api.hpp"\n' },
    repaired: { "api.hpp": virtualHeader, "main.cpp": virtualMain, "part.cpp": '#include "api.hpp"\nint Meter::read() const { return 0; }\n' } },
  { id: "executable-without-main", code: "missing-entry", broken: { "main.cpp": mainSource.replace("int main()", "int example()").replace('answer);','answer);\n    return 0;') } },
  { id: "misspelled-local-library", code: "missing-library", broken: { [configFile]: libraryDraft }, repaired: { [configFile]: library }, sourceLine: "libraries.cmake:5" },
  { id: "absent-object", code: "missing-input", broken: { [configFile]: linkOption("sreda-missing.o") } },
  { id: "foreign-object", code: "incompatible-architecture", broken: { [configFile]: arch + linkOption("${CMAKE_BINARY_DIR}/foreign.obj"), "arch.cpp": "int spare() { return 0; }\n" }, pe: true },
  { id: "text-passed-as-object", code: "invalid-input-format", broken: { [configFile]: linkOption("${CMAKE_SOURCE_DIR}/notes.o"), "notes.o": "project notes\n" } },
  { id: "unsupported-link-flag", code: "unknown-option", broken: { [configFile]: linkOption("--sreda-draft-option") } },
  { id: "invalid-subsystem", code: "unknown-subsystem", broken: { [configFile]: linkOption("--subsystem,not-a-subsystem") }, pe: true },
  { id: "output-folder-missing", code: "output-unavailable", broken: { [configFile]: linkOption("-o,missing-folder/program.exe") }, pe: true },
  { id: "file-alignment", code: "alignment", broken: { [configFile]: linkOption("--file-alignment,19") }, pe: true },
  { id: "section-alignment", code: "alignment", broken: { [configFile]: linkOption("--section-alignment,17") }, pe: true },
  { id: "invalid-stack-size", code: "invalid-number", broken: { [configFile]: linkOption("--stack,not-a-number") }, pe: true },
];
