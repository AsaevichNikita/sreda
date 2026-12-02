import fs from "node:fs/promises";
import path from "node:path";
import { prepareCMakeFolder, prefix } from "./cmake-configure-fixtures";

export const driver = "native client/cmake/setup.cmake";
export const findModule = "native client/cmake/modules/FindLabMath.cmake";

export async function prepareFindWorkspace(root:string) {
  await prepareCMakeFolder(root);
  const cmake = path.join(root,"native client","cmake");
  await fs.mkdir(cmake,{recursive:true});
  await Promise.all(["modules","детали сборки","ambiguous"].map(dir=>fs.mkdir(path.join(cmake,dir))));
  await Promise.all([
    fs.writeFile(path.join(root,"CMakeLists.txt"),prefix + 'add_subdirectory("native client")\n'),
    fs.writeFile(path.join(root,"native client/CMakeLists.txt"),"include(cmake/setup.cmake)\n"),
    fs.writeFile(path.join(cmake,"modules/math-api.h"),"#pragma once\n"),
    ...["детали сборки/Флаги.cmake","ambiguous/FlagA.cmake","ambiguous/Flags.cmake"].map(file=>
      fs.writeFile(path.join(cmake,file),"set(LAB_FLAGS_LOADED TRUE)\n")),
  ]);
}

export async function writeFindExample(root:string, fixture:{editFile:string; before:string; support:string}) {
  await Promise.all([
    fs.writeFile(path.join(root,fixture.editFile),fixture.before),
    fs.writeFile(path.join(root,fixture.editFile === driver ? findModule : driver),fixture.support),
  ]);
}
