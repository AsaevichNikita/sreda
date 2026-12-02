import pyrightExamples from "./pyright-examples.json";
import projectExamples from "./pyright-project-examples.json";
import type { HelpContext } from "./diagnostic-help";
import { stdioDocumentation, stdioExample } from "./stdio";
import cppExamples from "./cpp-class-examples.json";
import cppTemplateExamples from "./cpp-template-examples.json";
import cppCallExamples from "./cpp-call-examples.json";
import cppHeaderExamples from "./cpp-header-examples.json";
import cppBindingExamples from "./cpp-binding-examples.json";
import specialMemberExamples from "./cpp-special-member-examples.json";
import constantExamples from "./cpp-constant-examples.json";
import conceptExamples from "./cpp-concept-examples.json";
import coroutineExamples from "./cpp-coroutine-examples.json";
import castExamples from "./cpp-cast-examples.json";
import ownerExamples from "./cpp-owner-examples.json";
import { chronoSample, chronoUrls } from "./cpp-chrono";
import {optionalVariant} from "./cpp-optional-variant";
import {cppRuntimeExample} from "./cpp-runtime";
import { sharedArrayDocumentation, sharedArraySample } from "./cpp-shared-array";
import tidyArithmeticExamples from "./tidy-examples.json";
import tidyLibraryExamples from "./tidy-library-examples.json";
import tidyContainerExamples from "./tidy-container-examples.json";
import clangFlowExamples from "./clang-flow-examples.json";
import { implicitStandardHeader, isStandardHeaderCode, standardHeaderAt, standardHeaderExplanation, standardHeaderUrls } from "./cpp-standard-header";
import preprocessorExamples from "./preprocessor-examples.json";
import { flowExample, flowUrls } from "./c-flow";
import { arrayExample, arrayUrls } from "./c-array";
import { cDeclarationExample, cDeclarationUrls } from "./c-declaration";
import { ansibleExample, ansibleUrls } from "./ansible";

const tidyExamples = {...tidyArithmeticExamples, ...tidyLibraryExamples, ...tidyContainerExamples};

interface Example {
  explanation: string;
  before: string;
  after: string;
  file?: string;
  afterFile?: string;
  documentation?: string;
  discussion?: string;
}

interface ClassExample {
  ru: string;
  en: string;
  before: string;
  after: string;
  section: string;
  message?: string;
  note?: string;
  discussion?: string;
}

const classExamples: Record<string, ClassExample[]> = cppExamples;
interface TemplateExample extends ClassExample { id: string; linePattern?: string; messagePattern?: string; notePattern?: string; cppOnly?: boolean; site?: string; castOperand?:string }
const alternativeClassExamples: Record<string,{sample:TemplateExample; label:{ru:string; en:string}; lineMatch?:RegExp}> = {
  class_marked_final_used_as_base: {sample:cppCallExamples.class_marked_final_used_as_base[0],
    label:{ru:"Изменить контракт базового класса",en:"Change the base class contract"}},
  final_function_overridden: {sample:cppCallExamples.final_function_overridden[0],
    label:{ru:"Изменить контракт базового класса",en:"Change the base class contract"}},
  virtual_non_function: {sample:cppCallExamples.virtual_non_function[0],
    label:{ru:"Сделать метод нестатическим",en:"Use a non-static method"},lineMatch:/\bstatic\b/},
};
const cppExamplesByCode = new Map<string, Array<TemplateExample & { lineMatch?: RegExp; messageMatch?:RegExp; noteMatch?:RegExp }>>();
for (const source of [ownerExamples, castExamples, coroutineExamples, conceptExamples, constantExamples, specialMemberExamples, cppBindingExamples, cppTemplateExamples, cppCallExamples, cppHeaderExamples]) {
  for (const [code, samples] of Object.entries<TemplateExample[]>(source)) {
    const group = cppExamplesByCode.get(code) ?? [];
    group.push(...samples.filter(sample => sample !== alternativeClassExamples[code]?.sample)
      .map(sample => ({ ...sample, cppOnly: source !== cppTemplateExamples && source !== cppCallExamples,
      lineMatch: sample.linePattern ? new RegExp(sample.linePattern) : undefined,
      messageMatch: sample.messagePattern ? new RegExp(sample.messagePattern,"i") : undefined,
      noteMatch: sample.notePattern ? new RegExp(sample.notePattern,"i") : undefined })));
    cppExamplesByCode.set(code, group);
  }
}
// A failed requirement has the same cause when encountered in a call, a
// constrained class template or a static assertion. Share only note-based
// explanations, which name the specific operation Clang rejected.
const constraintCodes = ["static_assert_failed","static_assert_requirement_failed",
  "template_arg_list_constraints_not_satisfied","ovl_no_viable_function_in_call"];
const conceptIds = new Set(Object.values(conceptExamples).flat().map(sample=>sample.id));
const requirementNotes = constraintCodes.flatMap(code=>(cppExamplesByCode.get(code) ?? [])
  .filter(sample=>sample.noteMatch && conceptIds.has(sample.id)));
for (const code of constraintCodes) {
  const group = cppExamplesByCode.get(code) ?? [];
  // A library call can match a general requirement as well as its own documented constraint.
  const specific = group.filter(sample=>sample.noteMatch && sample.lineMatch && !requirementNotes.includes(sample));
  cppExamplesByCode.set(code,[...specific,...requirementNotes,...group.filter(sample=>!requirementNotes.includes(sample) && !specific.includes(sample))]);
}
// Clang uses different primary codes when the same operation fails inside a
// variable initializer, an immediate call or a static assertion. The note
// identifies the failed operation in all three contexts.
const evaluationNotes = (cppExamplesByCode.get("constexpr_var_requires_const_init") ?? []).filter(sample=>sample.noteMatch);
for (const code of ["static_assert_expression_is_not_constant","invalid_consteval_call"]) {
  const group = cppExamplesByCode.get(code) ?? [];
  cppExamplesByCode.set(code,[...group.filter(sample=>sample.noteMatch),...evaluationNotes,...group.filter(sample=>!sample.noteMatch)]);
}
const draft = "https://eel.is/c++draft/";
export function alternativeClassExample(context: HelpContext, locale: "ru" | "en"): (Example & {label:string}) | undefined {
  const reference = context.reference;
  if (reference?.provider !== "clang" || !Object.hasOwn(alternativeClassExamples, reference.code)) return;
  const {sample,label,lineMatch} = alternativeClassExamples[reference.code];
  if (lineMatch && !lineMatch.test(context.reportedSourceLine ?? context.content?.split(/\r?\n/)[(context.line ?? 0)-1] ?? "")) return;
  return {label:label[locale],explanation:sample[locale],before:sample.before,after:sample.after,documentation:draft+sample.section};
}

export const cppClassDocumentationUrls = new Set(Object.values(classExamples).flatMap(group =>
  group.flatMap(sample => [draft + sample.section, ...(sample.discussion ? [sample.discussion] : [])])));

interface HeaderExample {
  ru: string;
  en: string;
  before: string;
  after: string;
  manual: string;
  message?: string;
  linePattern?: string;
  discussion?: string;
}

const gccManual = "https://gcc.gnu.org/onlinedocs/cpp/";
const headers = new Map(Object.entries<HeaderExample[]>(preprocessorExamples).map(([code, samples]) =>
  [code, samples.map(sample => ({ ...sample, lineMatch: sample.linePattern ? new RegExp(sample.linePattern) : undefined }))]));
export const diagnosticExampleUrls = new Set([...cppClassDocumentationUrls,...flowUrls,...arrayUrls,...cDeclarationUrls,...ansibleUrls,...standardHeaderUrls,...stdioDocumentation]);
for (const url of chronoUrls) diagnosticExampleUrls.add(url);
for (const url of optionalVariant.urls) diagnosticExampleUrls.add(url);
diagnosticExampleUrls.add(sharedArrayDocumentation);
for (const samples of cppExamplesByCode.values()) for (const sample of samples) {
  diagnosticExampleUrls.add(draft + sample.section);
  if (sample.discussion) diagnosticExampleUrls.add(sample.discussion);
}
for (const samples of headers.values()) for (const sample of samples) {
  diagnosticExampleUrls.add(gccManual + sample.manual + ".html");
  if (sample.discussion) diagnosticExampleUrls.add(sample.discussion);
}
for (const example of Object.values(tidyExamples)) {
  diagnosticExampleUrls.add(example.documentation);
  if ("discussion" in example) diagnosticExampleUrls.add(example.discussion);
}
for (const example of Object.values(clangFlowExamples)) {
  diagnosticExampleUrls.add(example.documentation);
  if ("discussion" in example) diagnosticExampleUrls.add(example.discussion);
}

export function diagnosticExample(context: HelpContext & {column?:number; range?:{start:{line:number;character:number}}}, locale: "ru" | "en"): Example | undefined {
  if (context.source==="C++ runtime") return cppRuntimeExample(context.code,locale);
  if (context.reference?.provider === "ansible-core") return ansibleExample(context,locale);
  const reference = context.reference;
  if (reference?.provider === "clang-tidy" && Object.hasOwn(clangFlowExamples,reference.code)) {
    const sample=clangFlowExamples[reference.code as keyof typeof clangFlowExamples];
    return {explanation:sample[locale],before:sample.before,after:sample.after,documentation:sample.documentation,
      discussion:"discussion" in sample ? sample.discussion : undefined};
  }
  if (reference?.provider === "clang-tidy" && Object.hasOwn(tidyExamples,reference.code)) {
    const example = tidyExamples[reference.code as keyof typeof tidyExamples];
    if (reference.code === "bugprone-sizeof-expression" && !/sizeof\(sizeof\(/i.test(context.message)) return;
    const c = context.documentLanguage === "c" || (!context.documentLanguage && context.path?.endsWith(".c"));
    const snippet = c ? ("c" in example ? example.c : undefined) : example;
    if (snippet) return {explanation:example[locale],before:snippet.before,after:snippet.after,
      documentation:example.documentation,discussion:"discussion" in example ? example.discussion : undefined};
  }
  if (reference?.provider === "clang") {
    const sharedArray=sharedArraySample(context);
    if (sharedArray) return {explanation:sharedArray[locale],before:sharedArray.before,after:sharedArray.after,documentation:sharedArrayDocumentation};
    const declaration = cDeclarationExample(context,locale);
    if (declaration) return declaration;
    const implicit = implicitStandardHeader(reference.code);
    if (implicit) {
      const row = context.reportedSourceLine ?? context.content?.split(/\r?\n/)[(context.line ?? 0)-1];
      if (row) return {explanation:implicit[locale],before:row,after:"#include <"+implicit.header+"> // IWYU pragma: keep\n\n"+row,
        documentation:implicit.documentation};
    }
    if (context.documentLanguage !== "c" && !context.path?.endsWith(".c")) {
      const row = () => context.reportedSourceLine ?? context.content?.split(/\r?\n/)[(context.line ?? 0)-1];
      const character=context.range?.start.character ?? ((context.column ?? 0)-1);
      const sample = chronoSample(reference.code,context.message,context.relatedNotes,row,character) ??
        optionalVariant.sampleAt(reference.code,context.message,context.relatedNotes,row,character);
      if (sample) return {explanation:sample[locale],before:sample.before,after:sample.after,
        documentation:sample.documentation ?? draft+sample.section,discussion:sample.discussion};
    }
    const format = stdioExample(context,locale);
    if (format) return format;
    if (isStandardHeaderCode(reference.code)) {
      const row = context.reportedSourceLine ?? context.content?.split(/\r?\n/)[(context.line ?? 0) - 1];
      const col = context.range?.start.character ?? ((context.column ?? 0) - 1);
      const entry = row && standardHeaderAt(reference.code,context.message,row,col);
      if (entry) return {explanation:standardHeaderExplanation(entry,locale), before:row.trim(),
        after:"#include <" + entry.header + ">\n\n" + row.trim(), documentation:entry.documentation};
    }
    const array = arrayExample(context, locale);
    if (array) return array;
    const flow = flowExample(context, locale);
    if (flow) return flow;
    const alternatives = cppExamplesByCode.get(reference.code);
    if (alternatives) {
      const built = context.source === "C/C++";
      const bySource = alternatives.some(a => a.lineMatch || a.site || a.castOperand);
      const rowIndex = (context.line ?? 0) - 1;
      const lines = bySource && context.content ? context.content.split(/\r?\n/) : undefined;
      const row = (built ? context.reportedSourceLine : undefined) ?? lines?.[rowIndex];
      const column = context.range?.start.character ?? ((context.column ?? 0)-1);
      let castOperand: string | undefined;
      if (row && alternatives.some(a=>a.castOperand)) {
        const target = /^dynamic_cast\s*<\s*(?:const\s+|volatile\s+)*(?:(?:class|struct)\s+)?([\w: ]+?)\s*[*&]+\s*>/.exec(row.slice(column));
        const rejected = /^'([^']+)' is (?:an incomplete type|not a class type)/i.exec(context.message);
        if (target && rejected) castOperand = target[1].trim() === rejected[1] ? "target" : "source";
      }
      // A missing method on an awaiter and an ordinary member lookup can share a Clang code.
      const expressionSite = row && column >= 0 && alternatives.some(a=>a.site) ?
        /^(co_await|co_yield|co_return)\b/.exec(row.slice(column))?.[1] ??
        /\b(co_await|co_yield|co_return)\s*$/.exec((lines?.[rowIndex-1] ?? "")+"\n"+row.slice(0,column))?.[1] : undefined;
      const notes = built ? context.relatedNotes?.map(note=>note.replace(/^.+?:\d+(?::\d+)? — /,"")) : context.relatedNotes;
      const message = built ? context.message.charAt(0).toUpperCase()+context.message.slice(1) : context.message;
      const sample = alternatives.find(a => (!a.cppOnly || context.documentLanguage !== "c" && !context.path?.endsWith(".c")) &&
        (!a.site || a.site === expressionSite) &&
        (!a.message || message.includes(a.message)) &&
        (!a.messageMatch || a.messageMatch.test(message)) &&
        (!a.castOperand || a.castOperand === castOperand) &&
        (!a.note || notes?.some(n => n.includes(a.note!))) &&
        (!a.noteMatch || notes?.some(n => a.noteMatch!.test(n))) &&
        (!a.lineMatch || (row !== undefined && a.lineMatch.test(row))));
      if (sample) return { explanation: sample[locale], before: sample.before, after: sample.after,
        documentation: draft + sample.section, discussion: sample.discussion };
    }
    const candidates = headers.get(reference.code);
    if (candidates) {
      const lines = context.content?.split(/\r?\n/) ?? [];
      const index = (context.line ?? 0) - 1;
      // Clang locates a missing end-of-directive token at the start of the next line.
      const rows = [lines[index], lines[index - 1]];
      for (const row of rows) {
        const sample = candidates.find(s => (!s.message || context.message.includes(s.message)) &&
          (!s.lineMatch || (row !== undefined && s.lineMatch.test(row.trimStart()))));
        if (sample) return { explanation: sample[locale], before: sample.before, after: sample.after,
          documentation: gccManual + sample.manual + ".html", discussion: sample.discussion };
      }
    }
  }
  if (reference?.provider === "clang" && Object.hasOwn(classExamples, reference.code)) {
    const sample = classExamples[reference.code].find(item =>
      (!item.message || context.message.includes(item.message)) &&
      (!item.note || context.relatedNotes?.some(note => note.includes(item.note!))));
    if (sample) return { explanation: sample[locale], before: sample.before, after: sample.after,
      documentation: draft + sample.section, discussion: sample.discussion };
  }
  if (reference?.provider !== "pyright") return;
  if (Object.hasOwn(projectExamples, reference.code)) {
    const sample = projectExamples[reference.code as keyof typeof projectExamples];
    return { explanation: sample[locale], before: sample.before, after: sample.after,
      file: sample.file, afterFile: "afterFile" in sample ? sample.afterFile : sample.file };
  }
  if (!Object.hasOwn(pyrightExamples, reference.code)) return;
  const sample = pyrightExamples[reference.code as keyof typeof pyrightExamples];
  return { explanation: sample[locale], before: sample.before, after: sample.after };
}
