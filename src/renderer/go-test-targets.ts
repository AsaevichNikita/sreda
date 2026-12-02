import type { GoTestSelection, IDEApi } from "../shared/types";
import { monaco } from "./monaco";

type Position = { line: number; character: number };
type SymbolInfo = {
  name: string;
  range?: { start: Position; end: Position };
  location?: { range: { start: Position; end: Position } };
  children?: SymbolInfo[];
};
type Lens = {
  range: { start: Position };
  command?: { command: string; title: string; arguments?: GoLensArgs[] };
};
type GoLensArgs = { Tests?: string[]; Benchmarks?: string[] };
export type GoTestTarget = {
  name: string;
  line: number;
  end: number;
  benchmark: boolean;
};

export async function readGoTargets(
  api: IDEApi,
  file: string,
): Promise<GoTestTarget[]> {
  const params = { textDocument: { uri: monaco.Uri.file(file).toString() } };
  const [lenses, symbols]: [Lens[] | null, SymbolInfo[] | null] =
    await Promise.all([
      api.lspRequest("textDocument/codeLens", params),
      api.lspRequest("textDocument/documentSymbol", params),
    ]);
  const ends = new Map<string, number>();
  function visit(s: SymbolInfo) {
    const range = s.range ?? s.location?.range;
    if (range) ends.set(s.name, range.end.line + 1);
    s.children?.forEach(visit);
  }
  symbols?.forEach(visit);
  const targets: GoTestTarget[] = [];
  for (const lens of lenses ?? []) {
    const cmd = lens.command,
      args = cmd?.arguments?.[0];
    if (
      cmd?.command !== "gopls.run_tests" ||
      !args ||
      cmd.title === "run file benchmarks"
    )
      continue;
    const names = args.Tests ?? args.Benchmarks ?? [];
    if (names.length !== 1) continue;
    const name = names[0],
      line = lens.range.start.line + 1;
    targets.push({
      name,
      line,
      end: ends.get(name) ?? line,
      benchmark: !!args.Benchmarks?.length,
    });
  }
  return targets;
}
export function goSelection(
  file: string,
  targets: GoTestTarget[],
  line?: number,
): GoTestSelection | undefined {
  const one =
    line === undefined
      ? undefined
      : targets.find((t) => t.line <= line && line <= t.end);
  const selected = one ? [one] : targets;
  if (!selected.length) return;
  return {
    file,
    tests: selected.filter((t) => !t.benchmark).map((t) => t.name),
    benchmarks: selected.filter((t) => t.benchmark).map((t) => t.name),
  };
}
