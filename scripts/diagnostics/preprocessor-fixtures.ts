import examples from "../../src/shared/preprocessor-examples.json" with { type: "json" };

const keyboard: Record<string, string> = {
  "include-needs-delimiters": "Quote the header name",
  "has-include-no-delimiter": "Quote the header name",
  "include-missing-angle": "Close the header name with >",
  "include-missing-quote": "Close the quote in the header name",
  "unknown-directive": "Correct the spelling of #include",
  "missing-comma-parameter": "Separate the macro parameters with a comma",
  "trailing-parameter-comma": "Remove the trailing parameter comma",
  "defined-missing-parenthesis": "Close the parenthesis after the macro name",
  "preprocessor-unmatched-paren": "Close the conditional expression",
  "preprocessor-extra-rparen": "Remove the unmatched closing parenthesis",
  "preprocessor-invalid-binary": "Compare the operands with ==",
  "line-filename-invalid": "Quote the source filename",
  "macro-va-opt-parens": "Parenthesize the __VA_OPT__ operand",
  "include-extra-tokens": "insert '//'",
  "line-trailing": "insert '//'",
};

export const headerCases = Object.entries(examples).flatMap(([code, samples]) =>
  samples.map(sample => ({ ...sample, code, action: keyboard[sample.id] })));

export function keyboardResult(id: string, original: string, corrected: string) {
  if (id === "include-extra-tokens") return original.replace("trailing", "//trailing");
  if (id === "line-trailing") return original.replace("extra", "//extra");
  if (id === "preprocessor-extra-rparen") return "#if 42\n#endif";
  return corrected;
}

// Compile a translation unit which consumes the repaired header, including the declared macros.
export function consumer(id: string, header: string) {
  const checks: Record<string, string> = {
    "duplicate-parameter": "PICK(42, 7) == 42",
    "number-as-parameter": "PICK(42) == 42",
    "unclosed-parameter-list": "PICK(40, 2) == 42",
    "missing-comma-parameter": "PICK(7, 8) == 42",
    "variadic-parameter-not-last": "PICK(7, 8) == 42",
    "trailing-parameter-comma": "PICK(7) == 42",
    "too-few-arguments": "result == 42", "too-many-arguments": "result == 42",
    "macro-invocation-unclosed": "result == 42",
    "stringify-not-parameter": 'strcmp(TEXT(check), "check") == 0',
    "paste-leading": "JOIN(42) == 42", "paste-trailing": "JOIN(prefix) == 42",
    "paste-invalid-token": "answer == 42",
    "redefined-macro": "LIMIT == 42",
    "macro-va-opt-parens": "(0 + OPT(1)) == 42 && (0 OPT()) == 0",
    "macro-va-opt-nested": "(0 + OPT(1)) == 42 && (0 OPT()) == 0",
  };
  let check = checks[id] ?? "1";
  if (id.startsWith("include-") || id === "unknown-directive") check = "SUPPORT_VALUE == 42";
  if (id.startsWith("line-")) check = "reported_line == 42";
  if (["empty-if", "ifdef-without-name", "define-name-absent", "define-name-number",
       "defined-as-identifier", "else-without-if", "elif-without-if", "endif-without-if",
       "unterminated-if"].includes(id)) check = "VALUE == 42";
  const initial = id === "undef-missing-name" ? "#define LIMIT 17\n" : "";
  const final = id === "undef-missing-name" ? "#ifdef LIMIT\n#error LIMIT is still defined\n#endif\n" : "";
  return '#include <string.h>\n#define FEATURE 1\n' + initial + '#include "' + header + '"\n' + final +
    "enum { value42 = 42, prefixvalue = 42 };\nint main(void) { return (" + check + ") ? 0 : 1; }\n";
}
