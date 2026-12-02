import fs from "node:fs/promises";
import path from "node:path";

export const prefix = "cmake_minimum_required(VERSION 4.0)\nproject(imported LANGUAGES C)\nadd_executable(app main.c)\n";
export async function prepareCMakeFolder(root: string) {
  for (const dir of ["tools", "helpers", "include/sub"]) await fs.mkdir(path.join(root,dir), {recursive:true});
  const files: Record<string,string> = {
    "CMakeLists.txt":prefix, "tools/CMakeLists.txt":"# tools\n", "helpers/CMakeLists.txt":"# helpers\n",
    "include/math.h":"#pragma once\n", "outside.h":"#pragma once\n", "plain.xyz":"notes\n",
    "another.c":"int main(void){return 0;}\n", "math.c":"int answer(void){return 42;}\n",
    "main.c":'#include <stdio.h>\n#ifdef REQUIRE_MATH\nint answer(void);\n#endif\nint main(void){\n#ifdef REQUIRE_MATH\nif (answer() != 42) return 1;\n#endif\nputs("target-42");return 0;}\n',
  };
  await Promise.all(Object.entries(files).map(([file,source]) => fs.writeFile(path.join(root,file),source)));
}

export async function prepareImportedCMakeFolder(root:string) {
  await prepareCMakeFolder(root);
  await fs.mkdir(path.join(root,"cmake"));
  await fs.mkdir(path.join(root,"packages"));
  await Promise.all([
    fs.writeFile(path.join(root,"cmake/Flags.cmake"),"set(LAB_FLAGS_LOADED TRUE)\n"),
    fs.writeFile(path.join(root,"packages/LabMathConfig.cmake"),"add_library(LabMath::Math INTERFACE IMPORTED)\n"),
    fs.writeFile(path.join(root,"packages/LabMathConfigVersion.cmake"),[
      'set(PACKAGE_VERSION "2.1")',
      "if(PACKAGE_FIND_VERSION VERSION_EQUAL PACKAGE_VERSION)", "  set(PACKAGE_VERSION_EXACT TRUE)", "endif()",
      "if(NOT PACKAGE_FIND_VERSION VERSION_GREATER PACKAGE_VERSION)", "  set(PACKAGE_VERSION_COMPATIBLE TRUE)", "endif()","",
    ].join("\n")),
  ]);
}

export async function prepareCMakeProbeFolder(root:string) {
  await prepareCMakeFolder(root);
  const probe = path.join(root,"probe-project");
  await fs.mkdir(probe);
  await fs.writeFile(path.join(probe,"CMakeLists.txt"), [
    "cmake_minimum_required(VERSION 4.0)", "project(probe LANGUAGES C)",
    "add_executable(feature ../another.c)", "",
  ].join("\n"));
}
