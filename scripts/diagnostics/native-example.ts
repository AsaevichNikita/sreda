export interface NativeExample {
  id:string; ru:string; en:string; before:string; after:string; code:string; documentation:string;
  bad:string; good:string; action?:string; selectActionRu?:string; client?:string; compilerError?:string; severity?:number; editCount?:number;
}
export interface ExampleSuite {
  name:string; language:"c"|"cpp"; examples:NativeExample[]; inputs:string[]; undo:string; header?:string; tidyRule?:string;
  warningFlags?:string[];
  compilerFlags?:string[];
}
// Keep token boundaries when comparing a saved quick fix with its working example.
export function tokens(source: string) {
  return source.match(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\w+|::|->|&&|\.\.\.|[^\s]/gu) ?? [];
}
