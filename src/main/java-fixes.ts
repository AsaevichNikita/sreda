import { javaPrintStatement } from "../shared/java-statements";
export function javaQuickFixes(
  uri: string,
  text: string,
  diagnostics: any[],
  start: number,
  end: number,
) {
  const actions: any[] = [],
    lines = text.split("\n");
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  for (let line = start; line <= Math.min(end, lines.length - 1); line++) {
    const errors = diagnostics.filter(
      (item) =>
        item.severity === 1 &&
        item.range.start.line <= line &&
        item.range.end.line >= line,
    );
    if (!errors.length) continue;
    const context = javaPrintStatement(text, line);
    if (
      !context ||
      (context.kind === "unreachable" &&
        !errors.some(
          (item) =>
            /unreachable/i.test(item.message) ||
            Number(item.code) === 536871073,
        ))
    )
      continue;
    const removal = {
      range: {
        start: { line, character: 0 },
        end:
          line < lines.length - 1
            ? { line: line + 1, character: 0 }
            : { line, character: lines[line].length },
      },
      newText: "",
    };
    const target = {
      line: context.targetLine,
      character: context.targetColumn,
    };
    const title =
      context.kind === "outside"
        ? "Move statement to main (run at startup)"
        : "Move statement before return";
    actions.push({
      title,
      sredaTitle: {
        ru:
          context.kind === "outside"
            ? "Перенести вывод в main (выполнить при запуске)"
            : "Перенести вывод перед return",
        en: title,
      },
      sredaPreview:
        context.kind === "outside"
          ? lines[target.line].slice(0, target.character).trimStart() +
            "\n" +
            context.indent +
            context.statement
          : context.indent +
            context.statement +
            "\n" +
            lines[target.line].trimEnd(),
      kind: "quickfix",
      isPreferred: true,
      edit: {
        changes: {
          [uri]: [
            removal,
            {
              range: { start: target, end: target },
              newText:
                context.kind === "outside"
                  ? eol +
                    context.indent +
                    context.statement +
                    (lines[target.line].slice(target.character).trim()
                      ? eol
                      : "")
                  : context.indent + context.statement + eol,
            },
          ],
        },
      },
    });
    if (context.kind === "unreachable")
      actions.push({
        title: "Remove unreachable statement",
        sredaTitle: {
          ru: "Удалить недостижимую строку",
          en: "Remove unreachable statement",
        },
        sredaPreview: "− " + context.statement,
        kind: "quickfix",
        edit: { changes: { [uri]: [removal] } },
      });
  }
  return actions;
}
