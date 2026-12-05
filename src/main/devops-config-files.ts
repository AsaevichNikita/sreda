import fs from "node:fs/promises";
import path from "node:path";
import type { DevOpsDraft, DeploymentSource } from "../shared/devops";
import { within } from "./workspace";

type Location = { path: string; url?: never } | { url: string; path?: never };
export type ConfigFile = Location & { relativePath: string; text: string };
export type ConfigInventory = {
  files: ConfigFile[];
  limited: boolean;
  revision?: string;
};

const configExtension = /\.(?:ya?ml|json|tpl)$/i;
const ignored =
  /^(?:node_modules|vendor|dist|build|target|obj|bin|venv|release(?:-.+)?|cmake-build-.+)$/i;
const maxFileSize = 500_000;
const fileLimit = 360;
const byteLimit = 14_000_000;

function isConfigFile(relative: string) {
  const parts = relative.split("/");
  return (
    configExtension.test(relative) &&
    parts.every(
      (part) =>
        part &&
        !part.startsWith(".") &&
        !part.includes("\\") &&
        !ignored.test(part),
    )
  );
}

export function configLocation(
  file: ConfigFile,
  line: number,
  column: number,
  label: string,
): DeploymentSource {
  const position = { relativePath: file.relativePath, line, column, label };
  return file.path !== undefined
    ? { ...position, path: file.path }
    : { ...position, url: file.url + "#L" + line };
}

export async function readProjectConfigs(
  root: string,
  drafts: DevOpsDraft[],
  fileSizeLimit = maxFileSize,
): Promise<ConfigInventory> {
  const files: ConfigFile[] = [],
    edited = new Map<string, string>();
  const key = (file: string) =>
    process.platform === "win32" ? file.toLowerCase() : file;
  for (const draft of drafts.slice(0, 50)) {
    if (typeof draft?.path !== "string" || typeof draft.content !== "string")
      continue;
    const checked = await within(root, draft.path).catch(() => undefined);
    if (checked && Buffer.byteLength(draft.content) <= fileSizeLimit)
      edited.set(key(checked), draft.content);
  }
  let limited = drafts.length > 50,
    bytes = 0,
    directories = 0,
    stopped = false;
  async function walk(directory: string) {
    if (++directories > 2600) {
      limited = true;
      stopped = true;
      return;
    }
    const entries = await fs
      .readdir(directory, { withFileTypes: true })
      .catch(() => {
        limited = true;
        return [];
      });
    for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      if (stopped) return;
      if (
        entry.name.startsWith(".") ||
        ignored.test(entry.name) ||
        entry.isSymbolicLink()
      )
        continue;
      const file = path.join(directory, entry.name);
      if (entry.isDirectory()) {
        await walk(file);
        continue;
      }
      const relativePath = path.relative(root, file).split(path.sep).join("/");
      if (!entry.isFile() || !isConfigFile(relativePath)) continue;
      if (files.length >= fileLimit || bytes >= byteLimit) {
        limited = true;
        stopped = true;
        return;
      }
      const checked = await within(root, file).catch(() => undefined);
      if (!checked) continue;
      const size = (await fs.stat(checked).catch(() => undefined))?.size;
      if (
        size === undefined ||
        (size > fileSizeLimit && !edited.has(key(checked)))
      ) {
        limited = true;
        continue;
      }
      const text =
        edited.get(key(checked)) ??
        (await fs.readFile(checked, "utf8").catch(() => undefined));
      if (text === undefined) {
        limited = true;
        continue;
      }
      bytes += Buffer.byteLength(text);
      files.push({ path: checked, relativePath, text });
    }
  }
  await walk(root);
  return { files, limited };
}

const ownerPattern = "[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,38})";
const repoPattern = "[a-zA-Z0-9_.-]{1,100}";
const repositoryPattern = new RegExp(
  `^https://github\\.com/(${ownerPattern})/(${repoPattern})/?$`,
  "i",
);
const sourcePattern = new RegExp(
  `^/${ownerPattern}/${repoPattern}/blob/[a-f0-9]{40}/.+$`,
  "i",
);
const sha = (value: unknown): value is string =>
  typeof value === "string" && /^[a-f0-9]{40}$/i.test(value);

function encodedPath(file: string) {
  return file
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
}

export function githubSourceUrl(value: unknown): string {
  if (typeof value !== "string" || value.length > 3500)
    throw new Error("DEVOPS_GITHUB_URL");
  const url = new URL(value);
  if (
    url.origin !== "https://github.com" ||
    url.username ||
    url.password ||
    url.search ||
    !sourcePattern.test(url.pathname) ||
    !/^#L[1-9]\d{0,6}$/.test(url.hash)
  )
    throw new Error("DEVOPS_GITHUB_URL");
  return url.href;
}

async function getText(
  fetcher: typeof fetch,
  url: string,
  maxBytes: number,
  signal: AbortSignal,
) {
  const response = await fetcher(url, {
    signal,
    redirect: "error",
    headers: {
      Accept: url.startsWith("https://api.github.com")
        ? "application/vnd.github+json"
        : "text/plain",
      "User-Agent": "Sreda-DevOps",
    },
  });
  if (response.status === 404) throw new Error("DEVOPS_GITHUB_NOT_FOUND");
  if (response.status === 403 || response.status === 429)
    throw new Error("DEVOPS_GITHUB_LIMIT");
  if (!response.ok || !response.body)
    throw new Error("DEVOPS_GITHUB_HTTP " + response.status);
  const reader = response.body.getReader(),
    chunks: Uint8Array[] = [];
  let bytes = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maxBytes) throw new Error("DEVOPS_GITHUB_TOO_LARGE");
      chunks.push(value);
    }
    return Buffer.concat(chunks).toString("utf8");
  } finally {
    await reader.cancel().catch(() => {});
  }
}

export async function readGitHubConfigs(
  repository: string,
  ref: string,
  folder: string,
  fetcher: typeof fetch = fetch,
): Promise<ConfigInventory> {
  if (
    typeof repository !== "string" ||
    typeof ref !== "string" ||
    typeof folder !== "string"
  )
    throw new Error("DEVOPS_GITHUB_URL");
  const repo = repositoryPattern.exec(repository.trim());
  const name = repo?.[2].replace(/\.git$/i, "");
  if (!repo || !name || name === "." || name === "..")
    throw new Error("DEVOPS_GITHUB_URL");
  ref = ref.trim() || "HEAD";
  if (
    ref.length > 200 ||
    !/^[\w./-]+$/.test(ref) ||
    ref.startsWith("/") ||
    ref.includes("..")
  )
    throw new Error("DEVOPS_GITHUB_REF");
  folder = folder
    .trim()
    .replaceAll("\\", "/")
    .replace(/^(?:\.\/)+/, "")
    .replace(/^\.$/, "")
    .replace(/([^/])\/$/, "$1");
  if (
    folder.length > 512 ||
    (folder &&
      folder
        .split("/")
        .some(
          (part) =>
            !part ||
            part === "." ||
            part === ".." ||
            /[\\\x00-\x1f]/.test(part),
        ))
  )
    throw new Error("DEVOPS_GITHUB_FOLDER");
  const slug = repo[1] + "/" + name,
    signal = AbortSignal.timeout(22000);
  try {
    const endpoint = "https://api.github.com/repos/" + slug;
    const details = JSON.parse(
      await getText(
        fetcher,
        endpoint + "/commits/" + encodeURIComponent(ref),
        2_000_000,
        signal,
      ),
    );
    const revision = details.sha,
      treeSha = details.commit?.tree?.sha;
    if (!sha(revision) || !sha(treeSha))
      throw new Error("DEVOPS_GITHUB_FORMAT");
    const listing = JSON.parse(
      await getText(
        fetcher,
        endpoint + "/git/trees/" + treeSha + "?recursive=1",
        16_000_000,
        signal,
      ),
    );
    if (!Array.isArray(listing.tree)) throw new Error("DEVOPS_GITHUB_FORMAT");
    if (
      folder &&
      !listing.truncated &&
      !listing.tree.some(
        (entry: { path?: string; type?: string }) =>
          entry.path === folder && entry.type === "tree",
      )
    )
      throw new Error("DEVOPS_GITHUB_FOLDER_MISSING");
    const entries = (
      listing.tree as {
        path: string;
        type: string;
        mode: string;
        size: number;
      }[]
    ).filter(
      (entry) =>
        entry.type === "blob" &&
        ["100644", "100755"].includes(entry.mode) &&
        typeof entry.path === "string" &&
        (!folder || entry.path.startsWith(folder + "/")) &&
        isConfigFile(entry.path),
    );
    const requested: string[] = [];
    let bytes = 0,
      limited = listing.truncated === true;
    for (const entry of entries) {
      if (requested.length >= fileLimit || bytes >= byteLimit) {
        limited = true;
        break;
      }
      if (
        !Number.isInteger(entry.size) ||
        entry.size < 0 ||
        entry.size > maxFileSize ||
        bytes + entry.size > byteLimit
      ) {
        limited = true;
        continue;
      }
      bytes += entry.size;
      requested.push(entry.path);
    }
    const files: ConfigFile[] = [];
    for (let i = 0; i < requested.length; i += 8) {
      const batch = await Promise.all(
        requested.slice(i, i + 8).map(async (relativePath) => {
          const locator =
            slug + "/" + revision + "/" + encodedPath(relativePath);
          const text = await getText(
            fetcher,
            "https://raw.githubusercontent.com/" + locator,
            maxFileSize,
            signal,
          );
          return {
            relativePath,
            text,
            url:
              "https://github.com/" +
              slug +
              "/blob/" +
              revision +
              "/" +
              encodedPath(relativePath),
          };
        }),
      );
      files.push(...batch);
    }
    return { files, limited, revision };
  } catch (error) {
    const message = (error as Error).message;
    if (message.startsWith("DEVOPS_GITHUB_")) throw error;
    throw new Error(
      signal.aborted ? "DEVOPS_GITHUB_TIMEOUT" : "DEVOPS_GITHUB_NETWORK",
    );
  }
}
