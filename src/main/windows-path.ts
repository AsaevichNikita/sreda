import { execute } from "./process";

/** netcoredbg loads its managed helper through an ANSI path on Windows. */
export async function debuggerExecutablePath(file: string): Promise<string> {
  if (process.platform !== "win32" || /^[\x00-\x7f]*$/.test(file)) return file;
  const result = await execute(
    "powershell.exe",
    [
      "-NoProfile",
      "-NonInteractive",
      "-Command",
      "[Console]::InputEncoding = [System.Text.UTF8Encoding]::new(); $debuggerFile = [Console]::In.ReadToEnd(); (New-Object -ComObject Scripting.FileSystemObject).GetFile($debuggerFile).ShortPath",
    ],
    process.cwd(),
    { input: file },
  );
  const short = result.stdout.trim();
  if (result.code !== 0 || !short || !/^[\x00-\x7f]*$/.test(short))
    throw new Error(
      "netcoredbg requires an ASCII installation path on this Windows volume. Choose a suitable netcoredbg path in Settings.",
    );
  return short;
}
