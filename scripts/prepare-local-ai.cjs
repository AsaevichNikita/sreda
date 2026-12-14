const { execFileSync } = require("node:child_process");
const { createHash } = require("node:crypto");
const { createReadStream } = require("node:fs");
const fs = require("node:fs/promises");
const path = require("node:path");

const root = path.resolve(__dirname, "..", ".sreda");
const cache = path.join(root, "local-ai-cache");
// Git for Windows can put GNU tar (no ZIP support) first on PATH in CI.
const tar = process.platform === "win32"
  ? path.join(process.env.SystemRoot, "System32", "tar.exe")
  : "tar";
const modelFile = "qwen2.5-coder-0.5b-instruct-q4_k_m.gguf";
const revision = "ebb2015119c907b064c512bf053e945850b5875f";
const model = {
  url: `https://huggingface.co/Qwen/Qwen2.5-Coder-0.5B-Instruct-GGUF/resolve/${revision}/${modelFile}`,
  sha256: "1d9614638d18024d0fbb36575a15f1302a3adf044df10345688ec4f6e1c4ff32",
};
const release = "b12948";
const runtimes = {
  "win32-x64": {
    archive: "win-cpu-x64.zip",
    sha256: "44f151f8bce9b3915fb7a0fa557f22c4498b7c1f307ab94e10910e25a9cddcd1",
  },
  "darwin-x64": {
    archive: "macos-x64.tar.gz",
    sha256: "331757dcbe1b8112a3aa566a54af9c507d205edb7622690ab2aa6b6e3dd0b00c",
  },
  "darwin-arm64": {
    archive: "macos-arm64.tar.gz",
    sha256: "1fbcedce981db03dfc92d5cf8d5141950c33cc656402faf923dcbc59bb6375d3",
  },
  "linux-x64": {
    archive: "ubuntu-x64.tar.gz",
    sha256: "27b7dc99d1a8b3a896588328c41c5f16fa67dc9386304162468f2cd6507f70b8",
  },
};

async function checksum(file) {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest("hex");
}

async function verifiedFile({ url, sha256 }, temp) {
  const name = path.basename(url);
  const file = path.join(cache, name);
  try {
    if ((await checksum(file)) === sha256) return file;
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  const download = path.join(temp, name);
  console.log("Downloading " + name);
  execFileSync(process.platform === "win32" ? "curl.exe" : "curl", [
    "--fail", "--location", "--silent", "--show-error", "--retry", "3",
    "--proto", "=https", "--connect-timeout", "30", "--max-time", "900",
    "--output", download, url,
  ], { stdio: "inherit", windowsHide: true });
  if ((await checksum(download)) !== sha256)
    throw new Error("Unexpected SHA-256 for " + name);
  await fs.rename(download, file);
  return file;
}

// Copy the actual files under the names imported by the native loader. This
// keeps the versioned SONAMEs valid even when packaging tools flatten symlinks.
function serverLibrary(name, platform) {
  if (platform === "win32")
    return /^(ggml(-base|-cpu-[\w-]+)?|llama(-common|-server-impl)?|mtmd|libomp)\.dll$/.test(name);
  if (platform === "darwin")
    return /^lib(llama-server-impl|(ggml(-base|-blas|-cpu|-metal|-rpc)?|llama(-common)?|mtmd)\.1)\.dylib$/.test(name);
  return /^lib((ggml(-base)?|llama(-common)?|mtmd)\.so\.1|(ggml-cpu-[\w-]+|llama-server-impl)\.so)$/.test(name);
}

async function beforePack(context) {
  const platform = context?.electronPlatformName ?? process.platform;
  const arch = context ? require("electron-builder").Arch[context.arch] : process.arch;
  const target = platform + "-" + arch;
  const runtime = runtimes[target];
  if (!runtime) throw new Error("No bundled AI runtime for " + target);

  await fs.mkdir(cache, { recursive: true });
  const temp = await fs.mkdtemp(path.join(root, "prepare-ai-"));
  const extracted = path.join(temp, "extracted");
  const ready = path.join(temp, "ready");
  try {
    const weights = await verifiedFile(model, temp);
    const archive = await verifiedFile({
      url: `https://github.com/ggml-org/llama.cpp/releases/download/${release}/llama-${release}-bin-${runtime.archive}`,
      sha256: runtime.sha256,
    }, temp);
    await fs.mkdir(extracted);
    execFileSync(tar, ["-xf", archive, "-C", extracted], { windowsHide: true });
    const windows = platform === "win32";
    const files = windows ? extracted : path.join(extracted, "llama-" + release);
    const server = windows ? "llama-server.exe" : "llama-server";
    await fs.mkdir(ready);
    for (const name of await fs.readdir(files)) {
      if (name === server || name.startsWith("LICENSE-") || serverLibrary(name, platform))
        await fs.copyFile(path.join(files, name), path.join(ready, name));
    }
    if (!windows) await fs.chmod(path.join(ready, server), 0o755);
    if (platform === process.platform && arch === process.arch)
      execFileSync(path.join(ready, server), ["--version"], { cwd: ready, windowsHide: true });
    await fs.copyFile(weights, path.join(ready, "model.gguf"));
    for (const name of ["LICENSE-model.txt", "LICENSE-engine.txt"])
      await fs.copyFile(path.join(__dirname, "licenses", name), path.join(ready, name));

    const destination = path.join(root, "local-ai");
    const previous = path.join(temp, "previous");
    await fs.rename(destination, previous).catch(error => {
      if (error.code !== "ENOENT") throw error;
    });
    try {
      await fs.rename(ready, destination);
    } catch (error) {
      await fs.rename(previous, destination).catch(() => {});
      throw error;
    }
    console.log("Prepared bundled local AI for " + target);
  } finally {
    await fs.rm(temp, { recursive: true, force: true });
  }
}

module.exports = beforePack;
if (require.main === module) {
  beforePack().catch(error => {
    console.error(error);
    process.exitCode = 1;
  });
}
