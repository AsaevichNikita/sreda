import fs from "node:fs/promises";
import path from "node:path";

export async function configureTidyRule(root:string, rule:string) {
  await fs.writeFile(path.join(root,".clang-tidy"), "Checks: '-*," + rule + "'\nInheritParentConfig: false\n");
  await fs.writeFile(path.join(root,".clangd"), "Diagnostics:\n  ClangTidy:\n    FastCheckFilter: None\n");
}
