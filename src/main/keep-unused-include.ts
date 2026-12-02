import type { ClangIssue } from "./cpp-class-fix";

export function keepUnusedInclude(uri:string, lines:string[], issue:ClangIssue) {
  if (issue.source !== "clangd" || issue.code !== "unused-includes") return;
  const row = issue.range.start.line, line = lines[row];
  if (!line || /\\\s*$/.test(lines[row-1] ?? "") || /IWYU pragma:|\\\s*$/.test(line)) return;
  const directive = /^(\s*#\s*include\s*(?:<[^>\r\n]+>|"[^"\r\n]+"))([ \t]*(?:\/\/.*|\/\*.*\*\/[ \t]*)?)$/.exec(line);
  if (!directive) return;
  const allocation = /<new>$/.test(directive[1]) && lines.some(source =>
    /^\s*(?:[\w:<>,*&]+[ \t]+)*get_return_object_on_allocation_failure\s*\(/.test(source));
  const typeid = /<typeinfo>$/.test(directive[1]) && lines.some(source=>/\btypeid\s*\(/.test(source.split("//")[0]));
  const pos = {line:row,character:directive[1].length};
  const marker = directive[2].trim() ? " /* IWYU pragma: keep */" : " // IWYU pragma: keep";
  const en = typeid ? "Keep <typeinfo> for typeid" : allocation ? "Keep <new> for coroutine allocation failure" : "Keep this include";
  const ru = typeid ? "Сохранить <typeinfo> для typeid" : allocation ? "Сохранить <new> для обработки отказа выделения кадра" : "Сохранить этот заголовок";
  return {title:en,sredaTitle:{en,ru},kind:"quickfix",isPreferred:allocation || typeid,
    sredaPreview:directive[1]+marker+directive[2],edit:{changes:{[uri]:[{range:{start:pos,end:pos},newText:marker}]}}};
}
