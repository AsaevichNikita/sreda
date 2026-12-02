import type { ClangIssue } from "./cpp-class-fix";

/** Offer local edits only when the compiler points into the expected declaration. */
export function cppHeaderFix(uri: string, lines: string[], issue: ClangIssue) {
  const { start, end } = issue.range;
  const row = lines[start.line];
  if (issue.source !== "clang" || !row || start.line !== end.line || start.character < 0 ||
      end.character <= start.character || end.character > row.length || /^\s*#/.test(row) ||
      /\\\s*$/.test(lines[start.line - 1] ?? "")) return;
  const left = row.slice(0, start.character), token = row.slice(start.character, end.character);
  const right = row.slice(end.character);
  function edit(from: number, to: number, newText: string, en: string, ru: string) {
    const range = { start: { ...start, character: from }, end: { ...end, character: to } };
    return { title: en, sredaTitle: { en, ru }, kind: "quickfix", isPreferred: true,
      sredaPreview: row.slice(0, from) + newText + row.slice(to),
      edit: { changes: { [uri]: [{ range, newText }] } } };
  }
  switch (issue.code) {
    case "language_linkage_spec_unknown":
      if (token === '"Cpp"' && /\bextern\s+$/.test(left))
        return edit(start.character, end.character, '"C++"', "Use C++ language linkage", "Указать связывание C++");
      break;
    case "param_default_argument_redefinition":
    case "param_default_argument_nonfunc": {
      const initializer = /^\s*=\s*(?:[+-]?\d+|true|false|nullptr)(?=\s*[,)])/.exec(right);
      if (!initializer || !/^[A-Za-z_]\w*$/.test(token)) break;
      const repeated = issue.code === "param_default_argument_redefinition";
      return edit(end.character, end.character + initializer[0].length, "",
        repeated ? "Remove the repeated default argument" : "Remove the default from the pointer type",
        repeated ? "Убрать повторное значение по умолчанию" : "Убрать значение по умолчанию из типа указателя");
    }
    case "block_extern_cant_init": {
      const decl = /^(\s*)extern(\s+)(?:const\s+)?(?:int|long|bool|double|float|char)\s+$/.exec(left);
      if (decl && /^\w+$/.test(token) && /^\s*=/.test(right))
        return edit(decl[1].length, decl[1].length + 6 + decl[2].length, "",
          "Create a local variable", "Создать локальную переменную");
      break;
    }
    case "inline_non_function":
      if (token === "inline" && /^\s*$/.test(left) && /^\s+\w+\s+\w+\s*[=;]/.test(right))
        return edit(start.character, end.character + right.length - right.trimStart().length, "",
          "Remove inline from the instance field", "Убрать inline у поля экземпляра");
      break;
    case "constinit_local_variable":
      if (token === "constinit" && /^\s*$/.test(left) && /^\s+(?:int|long|bool|double|float|char)\s+\w+\s*=/.test(right))
        return edit(start.character, start.character, "static ", "Keep one static local variable",
          "Сохранять локальную переменную между вызовами (static)");
      break;
    case "constexpr_wrong_decl_kind": {
      if (!/^\s*$/.test(left)) break;
      if (token === "consteval" && /^\s+\w+\s+\w+\s*=/.test(right))
        return edit(start.character, end.character, "constexpr", "Declare a constexpr variable", "Объявить переменную constexpr");
      if (token === "constinit" && /^\s+\w+\s+\w+\s*\(/.test(right))
        return edit(start.character, end.character, "constexpr", "Declare a constexpr function", "Объявить функцию constexpr");
      break;
    }
    case "in_class_initializer_non_const": {
      const field = /^(\s*)static\s+\w+\s+$/.exec(left);
      if (field && /^\w+$/.test(token) && /^\s*\[[^\]]*\]\s*=/.test(right))
        return edit(field[1].length, field[1].length, "inline ", "Define the array as inline static (C++17)",
          "Определить массив как inline static (C++17)");
      break;
    }
  }
}
