// Keep suggested borrows and first-element access within a simple local scope.
// Stop as soon as the owner could have escaped, moved, or been reassigned.
export function factoryInScope(lines:string[], index:number, name:string, factory:"shared"|"unique", array=false) {
  const declaration = new RegExp("^\\s*(?:const\\s+)?auto\\s+"+name+"\\s*=\\s*std::make_"+factory+
    (array ? "\\s*<([\\w: ]+)\\[\\s*\\]\\s*>\\s*\\(\\s*[1-9]\\d*\\s*\\)" : "\\s*<([\\w: ]+)>\\s*\\([^;]*\\)")+"\\s*;\\s*$");
  const mention = new RegExp("\\b"+name+"\\b");
  const elementWrites = new RegExp("^(?:\\s*"+name+"\\[\\d+\\]\\s*=\\s*\\d+\\s*;)+\\s*$");
  const observer = new RegExp("^\\s*std::weak_ptr<[\\w: ]+>\\s+\\w+\\s*=\\s*"+name+"\\s*;\\s*$");
  for (let i=index-1;i>=0;i--) {
    const row=lines[i];
    const allocation=declaration.exec(row);
    if (allocation) return allocation[1].trim().replace(/\s+/g," ");
    if (/[{}#\\]/.test(row) || (mention.test(row) && !elementWrites.test(row) && !observer.test(row))) break;
  }
  return undefined;
}
