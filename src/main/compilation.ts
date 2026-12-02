import path from "node:path";
import fs from "node:fs/promises";
import { within } from "./workspace";

/** Tokenize emitted compiler commands without executing their contents. */
export function splitCommandLine(command: string): string[] {
  const words: string[] = [];
  let value = "",
    quote = "";
  for (let index = 0; index < command.length; index++) {
    const char = command[index];
    if (char === '"' || char === "'") {
      if (!quote) quote = char;
      else if (quote === char) quote = "";
      else value += char;
    } else if (/\s/.test(char) && !quote) {
      if (value) {
        words.push(value);
        value = "";
      }
    } else value += char;
  }
  if (value) words.push(value);
  return words;
}
function compilerCommands(output: string, link = false) {
  const commands: string[][] = [];
  for (const line of output.split(/\r?\n/)) {
    const words = splitCommandLine(line);
    const compiler = words.findIndex((word) =>
      /^(?:.*[\\/])?(?:[\w]+-)*(?:clang(?:\+\+)?|gcc|g\+\+|cc|c\+\+)(?:\.exe)?$/.test(word) ||
      (link && /^(?:.*[\\/])?(?:cl|link|lld-link)(?:\.exe)?$/i.test(word)));
    if (compiler < 0 || words.some((word) => ["&&", ";", "|", "||"].includes(word))) continue;
    if (link && words.slice(0,compiler).some(word=>!/^(?:.*[\\/])?(?:ccache|sccache|distcc)(?:\.exe)?$/.test(word))) continue;
    commands.push(words.slice(compiler));
  }
  return commands;
}
// MSYS shells can translate /nologo and /Fo... into paths before cl.exe sees them.
export function makeMsvcEnvironment(output: string, env: NodeJS.ProcessEnv) {
  if (process.platform !== "win32" || env.MSYS2_ARG_CONV_EXCL !== undefined) return;
  const switches = new Set<string>();
  for (const [command, ...args] of compilerCommands(output, true)) {
    if (!/^(?:cl|link|lld-link)(?:\.exe)?$/i.test(path.win32.basename(command))) continue;
    for (const arg of args) {
      if (/^\/[A-Za-z?]/.test(arg) && !arg.includes(";") && !/^\/[A-Za-z]\//.test(arg)) switches.add(arg);
    }
  }
  if (switches.size) return { MSYS2_ARG_CONV_EXCL: [...switches].join(";") };
}
type DatabaseEntry = {directory:string; output:string; command:string};
export type NinjaCommandDatabase = (expanded:boolean)=>Promise<DatabaseEntry[]>;

function msvcDriverExecutable(args: string[]): string | undefined {
  const link = args.findIndex(arg => /^[-/]link$/i.test(arg));
  const compilerArgs = args.slice(1, link < 0 ? args.length : link);
  const linkerArgs = link < 0 ? [] : args.slice(link + 1);
  if (compilerArgs.some(arg => /^[-/](?:c|E|EP|P|Zs|LDd?|LN|ifcOnly|exportHeader|\?)$/.test(arg)) ||
      linkerArgs.some(arg => /^[-/](?:dll|lib|dump|edit)$/i.test(arg))) return;

  let firstInput: string | undefined, output: string | undefined;
  for (let i = 0; i < compilerArgs.length; i++) {
    const arg = compilerArgs[i];
    if (/^[-/]Fe/.test(arg)) {
      output = arg.slice(3).replace(/^:/, "") || compilerArgs[++i];
    } else if (/^[-/](?:Fo|Fd|Fp|Fi|FI|I|D|U|Fa|Fm|FU|AI)$/.test(arg)) {
      i++;
    } else if (/^[-/]T[cp]/.test(arg)) {
      const source = arg.slice(3) || compilerArgs[++i];
      firstInput ??= source;
    } else if (!/^[-/]/.test(arg) && /\.(?:c|cc|cpp|cxx|obj)$/i.test(arg)) {
      firstInput ??= arg;
    }
  }
  if (!firstInput) return;
  const explicitLinkOutput = linkerArgs.filter(arg => /^[-/]out:.+/i.test(arg)).at(-1);
  if (explicitLinkOutput) return explicitLinkOutput.slice(5);
  const stem = path.win32.parse(firstInput).name;
  if (!output || /[\\/]$/.test(output)) return (output ?? "") + stem + ".exe";
  return path.win32.extname(output) ? output : output + ".exe";
}

async function persistedArguments(args:string[],directory:string) {
  const expanded:string[] = [];
  for (const arg of args) {
    if (!arg.startsWith("@")) { expanded.push(arg); continue; }
    try {
      const file = await within(directory,arg.slice(1)), stat = await fs.stat(file);
      if (!stat.isFile() || stat.size > 2_000_000) return;
      const data = await fs.readFile(file);
      const body = data[0]===0xff && data[1]===0xfe ? data.subarray(2).toString("utf16le") : data.toString("utf8").replace(/^\uFEFF/,"");
      if (body.includes("\u0000") || body.includes("\uFFFD")) return;
      const words = splitCommandLine(body);
      if (words.some(word=>word.startsWith("@"))) return;
      expanded.push(...words);
    } catch { return; }
  }
  return expanded;
}

export async function makeLinkOutputs(output: string, directory: string, ninja?:NinjaCommandDatabase) {
  const outputs = new Set<string>();
  if (/(?:make|mingw32-make)\[\d+\]:/.test(output)) return [];
  const commands = compilerCommands(output,true);
  const hasResponse = (args:string[])=>args.some(word=>word.startsWith("@"));
  const expansions = new Map<string,Set<string>>();
  if (ninja && commands.some(hasResponse)) {
    // Ninja deletes its generated response files after linking. Pair its two database views by output.
    // The active target's command list determines which edges are eligible for launch.
    const [original,expanded] = await Promise.all([ninja(false),ninja(true)]);
    const edgeKey = (entry:DatabaseEntry)=>JSON.stringify([entry.directory,entry.output]);
    const byOutput = new Map(expanded.map(entry=>[edgeKey(entry),entry.command]));
    for (const entry of original) {
      const command = byOutput.get(edgeKey(entry));
      if (!command) continue;
      const key = JSON.stringify(splitCommandLine(entry.command));
      const choices = expansions.get(key) ?? new Set<string>();
      choices.add(command);
      expansions.set(key,choices);
    }
  }
  for (const original of commands) {
    let args = original;
    if (hasResponse(args)) {
      const choices = expansions.get(JSON.stringify(original));
      if (choices && choices.size !== 1) return [];
      const reported = choices?.values().next().value;
      if (reported) args = splitCommandLine(reported);
      const words = hasResponse(args) ? await persistedArguments(args,directory) : args;
      if (!words) continue;
      args = words;
    }
    if (/^(?:.*[\\/])?cl(?:\.exe)?$/i.test(args[0])) {
      const binary = msvcDriverExecutable(args);
      if (binary) outputs.add(path.resolve(directory,binary));
      continue;
    }
    if (/^(?:.*[\\/])?(?:link|lld-link)(?:\.exe)?$/i.test(args[0])) {
      if (args.some(arg=>/^[-/](?:dll|lib|dump|edit)$/i.test(arg))) continue;
      const binary = args.filter(arg=>/^[-/]out:.+/i.test(arg)).at(-1)?.slice(5);
      if (binary && /\.exe$/i.test(binary)) outputs.add(path.resolve(directory,binary));
      continue;
    }
    if (args.some(arg=>["-c","-S","-E","-shared","--shared","-dynamiclib","-r","-M","-MM","-fsyntax-only"].includes(arg))) continue;
    if (!args.some(arg=>!arg.startsWith("-") && /\.(?:c|cc|cpp|cxx|o|obj|a|lib)$/i.test(arg))) continue;
    const index = args.indexOf("-o");
    if (index >= 0 && args[index+1]) outputs.add(path.resolve(directory,args[index+1]));
  }
  return [...outputs];
}
export function compilationDatabase(output: string, directory: string) {
  const entries: { directory: string; file: string; arguments: string[] }[] =
    [];
  for (const args of compilerCommands(output)) {
    const sources = args.filter(
      (word) => /\.(?:c|cc|cpp|cxx)$/i.test(word) && !word.startsWith("-"),
    );
    for (const source of sources)
      entries.push({
        directory,
        file: path.resolve(directory, source),
        arguments: args.filter(
          (word) => !sources.includes(word) || word === source,
        ),
      });
  }
  return entries;
}
