import {createHash} from "node:crypto";
import fs from "node:fs/promises";
import {pathToFileURL} from "node:url";

export async function composeMountEvidence(read) {
  const proofs=new Set(), code="empty-mount-mode";
  const ru=await read("mounts-ru"),en=await read("mounts-en");
  if (!ru?.version || ru.version!==en?.version || !/^v?\d+\.\d+\.\d+/.test(ru.compose) || ru.compose!==en.compose) return proofs;
  const files=["src/main/compose-service-diagnostics.ts","src/main/docker-desktop-context.ts","src/shared/compose-service-help.ts","tests/e2e/path-completion.spec.ts"];
  for (const file of files) {
    const sha=createHash("sha256").update(await fs.readFile(file)).digest("hex");
    if (ru.hashes?.[file]!==sha || en.hashes?.[file]!==sha) return proofs;
  }
  for (const [locale,r] of [["ru",ru],["en",en]]) {
    const x=r.evidence.find(e=>e.code===code);
    if (locale!==r.locale || !x?.message.includes("empty section between colons") || !x.before.includes("'./cfg:/etc/app:'") ||
        x.before.replace("'./cfg:/etc/app:'","'./cfg:/etc/app'")!==x.after ||
        x.mount?.target!=="/etc/app" || x.mount.type!=="bind" || !x.keyboard || !x.title) return proofs;
  }
  proofs.add("compose-mount/"+code);
  return proofs;
}
if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const proofs=await composeMountEvidence(async n=>JSON.parse(await fs.readFile(".sreda/diagnostic-audit/"+n+".json","utf8")));
  console.log([...proofs]);
  if (!proofs.size) process.exitCode=1;
}
