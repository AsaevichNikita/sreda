const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

module.exports = function afterDesktopBuild({ artifactPaths, outDir }) {
  const root = path.resolve(__dirname, "..");
  if (process.platform !== "win32" || process.env.CI ||
      !fs.existsSync(path.join(root, ".sreda", "publish-desktop.enabled"))) return [];
  const installer = artifactPaths.find(file => file.endsWith(".exe"));
  const unpacked = path.join(outDir, "win-unpacked");
  if (installer && fs.existsSync(path.join(unpacked, "Sreda.exe"))) {
    // Let Windows PowerShell load its own built-in modules when pnpm runs in PowerShell 7.
    const env = { ...process.env };
    for (const name of Object.keys(env)) {
      if (name.toLowerCase() === "psmodulepath") delete env[name];
    }
    execFileSync("powershell.exe", [
      "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "RemoteSigned",
      "-File", path.join(__dirname, "publish-desktop.ps1"),
      "-Unpacked", unpacked, "-Installer", installer,
    ], { cwd: root, stdio: "inherit", env });
  }
  return [];
};
