export function terminalTestEnvironment(): Record<string, string> {
  const env = { ...process.env } as Record<string, string>;
  delete env.ELECTRON_RUN_AS_NODE;
  // The driver may be hosted by PowerShell 7 with its own PSReadLine.
  // Let the desktop app's Windows PowerShell discover its standard modules.
  if (process.platform === "win32") {
    for (const key of Object.keys(env))
      if (key.toLowerCase() === "psmodulepath") delete env[key];
  } else {
    env.SHELL = "/bin/sh";
  }
  return env;
}
