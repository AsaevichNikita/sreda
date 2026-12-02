interface LibraryExample {
  id:string; before:string; after:string; section:string; ru:string; en:string;
  action?:string; actionRu?:string; discussion?:string; documentation?:string;
  messagePattern:string; linePattern?:string; notePattern?:string; operator?:string;
}
export function cppLibraryRules(examples:Record<string,LibraryExample[]>) {
  const groups = new Map(Object.entries(examples).map(([code,items])=>[code,items.map(sample=>({
    sample, message:new RegExp(sample.messagePattern,"i"), line:sample.linePattern && new RegExp(sample.linePattern),
    note:sample.notePattern && new RegExp(sample.notePattern,"i"),
  }))]));

  function matchesMessage(code:unknown,message:string,notes?:readonly string[]) {
    return typeof code==="string" && groups.get(code)?.some(rule=>rule.message.test(message) &&
      (!rule.note || notes?.some(note=>rule.note && rule.note.test(note))));
  }

  function sampleAt(code:unknown, message:string, notes:readonly string[] | undefined, sourceLine:()=>string | undefined, column:number) {
    if (typeof code !== "string") return;
    let row:string | undefined;
    return groups.get(code)?.find(rule=>{
      if (!rule.message.test(message) || (rule.note && !notes?.some(note=>rule.note && rule.note.test(note)))) return false;
      if (!rule.line && !rule.sample.operator) return true;
      row ??= sourceLine();
      if (row === undefined) return false;
      if (rule.sample.operator) {
        const operand = row.slice(column);
        return column >= 0 && operand.startsWith(rule.sample.operator) && (!rule.line || rule.line.test(operand));
      }
      return !rule.line || rule.line.test(row);
    })?.sample;
  }
  const draft = "https://eel.is/c++draft/";
  const urls = new Set(Object.values(examples).flatMap(items=>items.flatMap(s=>
    s.discussion ? [s.documentation ?? draft+s.section,s.discussion] : [s.documentation ?? draft+s.section])));
  return {matchesMessage,sampleAt,urls};
}
