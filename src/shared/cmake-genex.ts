import rules from "./cmake-genex-rules.json";

// CMake prints the innermost expression it rejected, followed by its reason.
// Colons and commas in child expressions belong to those children.
export function rejectedGenex(message:string) {
  const start=/Error evaluating generator expression:\s*(?=\$<)/i.exec(message);
  if (!start) return;
  const from=start.index+start[0].length, tokens:{value:string;offset:number}[]=[];
  let depth=1, field=from+2;
  for (let i=field;i<message.length;i++) {
    if (message.startsWith("$<",i)) { depth++; i++; continue; }
    const c=message[i];
    if (c===">") depth--;
    if (depth===0 || depth===1 && (tokens.length===0 ? c===":" : c===",")) {
      tokens.push({value:message.slice(field,i),offset:field-from});
      if (depth===0) return {text:message.slice(from,i+1),head:tokens[0],args:tokens.slice(1),reason:message.slice(i+1).trim().replace(/\s+/g," ")};
      field=i+1;
    }
  }
}

const matchers=Object.entries(rules).map(([code,rule])=>({code,
  operator:new RegExp("^(?:"+rule.operator+")$","i"),reason:new RegExp(rule.match,"i")}));

export function genexCode(details:string, command:string) {
  const expression=rejectedGenex(details);
  if (!expression) return;
  return matchers.find(rule=>rule.operator.test(expression.head.value) && rule.reason.test(expression.reason) &&
    (rule.code!=="genex-compile-in-link" || /^(?:target_link_(?:libraries|options|directories)|link_libraries|add_link_options)$/i.test(command)))?.code;
}
