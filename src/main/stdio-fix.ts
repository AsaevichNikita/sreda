import type { ClangIssue } from "./cpp-class-fix";

export function stdioFix(uri: string, lines: string[], issue: ClangIssue) {
  if (issue.source !== "clang" || (issue.code !== "-Wformat" && issue.code !== "-Wfortify-source")) return;
  const {line,character} = issue.range.start, source = lines[line];
  if (!source || /^\s*#/.test(source) || /\\\s*$/.test(lines[line-1] ?? "")) return;
  const left = source.slice(0,character), right = source.slice(character);
  function edit(from: number, to: number, newText: string, en: string, ru: string) {
    const range = {start:{line,character:from},end:{line,character:to}};
    return {title:en,sredaTitle:{en,ru},kind:"quickfix",isPreferred:true,
      sredaPreview:source.slice(0,from)+newText+source.slice(to),edit:{changes:{[uri]:[{range,newText}]}}};
  }
  if (/^incomplete format specifier/i.test(issue.message) && /^%"/.test(right) && /\b(?:v?(?:f|sn|s)?printf)\s*\(/.test(left))
    return edit(character,character+1,"%%","Print a literal percent sign","Вывести знак процента как текст");
  if (/^format specifies type 'char \*' but the argument has type '(?:const )?wchar_t \*'/i.test(issue.message) &&
      /\b(?:f|sn|s)?printf\s*\(/.test(left)) {
    const fmt = /"%s"\s*,\s*$/.exec(left);
    if (fmt) return edit(fmt.index+1,fmt.index+3,"%ls","change '%s' to '%ls'","Вывести широкую строку через %ls");
  }
  if (!/\b(?:f|s)?scanf\s*\(/.test(left)) return;
  const operand = /^(&?)([A-Za-z_]\w*)\s*(?=[,)])/.exec(right);
  if (!operand) return;
  if (operand[1] && /^format specifies type 'char \*' but the argument has type 'char \(\*\)\[\d+\]'/i.test(issue.message))
    return edit(character,character+1,"","Pass the first element address","Передать адрес первого элемента массива");
  if (!operand[1] && /^format specifies type 'int \*' but the argument has type 'int'/i.test(issue.message) &&
      lines.slice(0,line).some(row=>new RegExp("^\\s*int\\s+"+operand[2]+"\\s*(?:=|;)").test(row)))
    return edit(character,character,"&","Pass the address of the integer","Передать адрес целочисленной переменной");
  const overflow = /^'(?:f|s)?scanf' may overflow; destination buffer in argument \d+ has size (\d+), but the corresponding specifier may require size (\d+)/i.exec(issue.message);
  if (!overflow) return;
  // For a single narrow input conversion the buffer size reported by Clang is
  // also its element count. %s and %[ append a null character, %c does not.
  const fmt = /"%([1-9]\d*)(s|c|\[[^"\\\]]+\])"\s*,\s*$/.exec(left);
  if (!fmt) return;
  const terminator = fmt[2] === "c" ? 0 : 1;
  const width = Number(overflow[1])-terminator;
  if (!Number.isSafeInteger(width) || width < 1 || width >= Number(fmt[1]) ||
      Number(fmt[1])+terminator !== Number(overflow[2])) return;
  return edit(fmt.index+2,fmt.index+2+fmt[1].length,String(width),"Limit input to the destination buffer",
    "Ограничить ввод размером буфера");
}
