import examples from "./cpp-shared-array-examples.json";
import { factoryInScope } from "./cpp-owner-scope";
import type { HelpContext } from "./diagnostic-help";
import type { Diagnostic } from "./types";
import type { ManifestEdit } from "./manifest-edit";

export const sharedArrayDocumentation="https://eel.is/c++draft/util.smartptr.shared.obs";

export function sharedArraySample(issue:HelpContext) {
  if (issue.source!=="C/C++" || issue.reference?.code!=="static_assert_requirement_failed") return;
  // These are assertions inside libc++. clangd may skip instantiating that function body.
  const operator=/std::shared_ptr<T>::operator(\[\]|->) is only valid when T is (not )?an array type\.$/.exec(issue.message);
  if (!operator || !issue.relatedNotes?.some(note=>note.includes("in instantiation of member function 'std::") &&
      note.includes("shared_ptr<") && note.endsWith("::operator"+operator[1]+"' requested here"))) return;
  const id=operator[1]==="[]" && !operator[2] ? "shared-scalar-index" :
    operator[1]==="->" && operator[2] ? "shared-array-arrow" : undefined;
  return examples.find(sample=>sample.id===id);
}

export function savedSharedArrayEdit(issue:Diagnostic,lines:string[],stamp?:number):ManifestEdit|undefined {
  const sample=sharedArraySample(issue), index=issue.line-1, row=lines[index], column=issue.column-1;
  if (!sample || !row || issue.buildSourceStamp===undefined || issue.buildSourceStamp!==stamp ||
      issue.reportedSourceLine!==row || /^\s*#/.test(row) || /\\\s*$/.test(lines[index-1] ?? "")) return;
  const name=/(?:^|[({;=!]|\breturn)\s*([A-Za-z_]\w*)$/.exec(row.slice(0,column))?.[1];
  if (!name) return;
  const tail=row.slice(column);
  if (sample.id==="shared-array-arrow") {
    if (tail.startsWith("->") && factoryInScope(lines,index,name,"shared",true))
      return {start:column,end:column+2,replacement:"[0].",ru:"Обратиться к полю первого элемента массива",en:"Access the first array element's member"};
  } else {
    const subscript=/^\[\s*0\s*\]/.exec(tail);
    if (subscript && factoryInScope(lines,index,name,"shared"))
      return {start:column-name.length,end:column+subscript[0].length,replacement:"(*"+name+")",ru:"Разыменовать указатель на одиночный объект",en:"Dereference the single object"};
  }
}
