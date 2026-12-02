import fs from "node:fs/promises";
import path from "node:path";
import { within } from "./workspace";
import libraryExamples from "../shared/tidy-library-examples.json";
import containerExamples from "../shared/tidy-container-examples.json";

const checks = [
  "bugprone-integer-division", "bugprone-fold-init-type", "bugprone-incorrect-roundings",
  "bugprone-chained-comparison", "bugprone-implicit-widening-of-multiplication-result",
  "bugprone-misplaced-widening-cast", "bugprone-assert-side-effect", "bugprone-assignment-in-if-condition",
  "bugprone-sizeof-container", "bugprone-sizeof-expression", "bugprone-string-constructor",
  "bugprone-string-integer-assignment", "bugprone-standalone-empty", "readability-misleading-indentation",
  ...Object.keys(libraryExamples),
  ...Object.keys(containerExamples),
];

export async function openTidyProfile(root:string, source?:string) {
  const base = await fs.realpath(root);
  const current = source ? await within(base,source) : base;
  let directory = path.relative(base,current) ? path.dirname(current) : base;
  // Use the same nearest configuration the active source file sees.
  while (true) {
    const file = path.join(directory,".clang-tidy");
    try {
      await fs.stat(file);
      return {path:await within(base,file),created:false};
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
    if (!path.relative(base,directory)) break;
    directory = path.dirname(directory);
  }
  const file = await within(base,path.join(base,".clang-tidy"));
  const content = "InheritParentConfig: true\nChecks: >-\n  " + checks.join(",\n  ") + "\n";
  try {
    await fs.writeFile(file,content,{flag:"wx"});
    return {path:file,created:true};
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    return {path:await within(base,file),created:false};
  }
}
