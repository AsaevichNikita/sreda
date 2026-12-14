const fs = require("node:fs/promises");
const path = require("node:path");
const { extractFile } = require("@electron/asar");
const { createHash } = require("node:crypto");
const { createReadStream, constants } = require("node:fs");

module.exports = async function verifyPackagedResources({
  appOutDir,
  packager,
}) {
  const archive = path.join(packager.getResourcesDir(appOutDir), "app.asar");
  const project = packager.projectDir;
  let verified = 0;
  async function compare(directory) {
    for (const entry of await fs.readdir(path.join(project, directory), {
      withFileTypes: true,
    })) {
      const relative = path.join(directory, entry.name);
      if (entry.isDirectory()) {
        await compare(relative);
      } else if (entry.isFile()) {
        const expected = await fs.readFile(path.join(project, relative));
        if (!extractFile(archive, relative).equals(expected)) {
          throw new Error(
            "Packaged resource differs from its source: " + relative,
          );
        }
        verified++;
      }
    }
  }
  await compare("resources");
  const runtime = path.join(packager.getResourcesDir(appOutDir), "local-ai");
  const windows = packager.platform.nodeName === "win32";
  await fs.access(path.join(runtime, windows ? "llama-server.exe" : "llama-server"), constants.X_OK);
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(path.join(runtime, "model.gguf"))) hash.update(chunk);
  if (hash.digest("hex") !== "1d9614638d18024d0fbb36575a15f1302a3adf044df10345688ec4f6e1c4ff32")
    throw new Error("Packaged local AI weights failed SHA-256 verification");
  console.log("Verified " + verified + " packaged Sreda resources");
};
