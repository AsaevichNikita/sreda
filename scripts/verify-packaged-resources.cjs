const fs = require("node:fs/promises");
const path = require("node:path");
const { extractFile } = require("@electron/asar");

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
  console.log("Verified " + verified + " packaged Sreda resources");
};
