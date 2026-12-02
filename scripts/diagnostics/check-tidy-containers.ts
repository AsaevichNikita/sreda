import { checkNativeExamples } from "./check-native-examples";
import { containerSuites } from "./tidy-container-fixtures";

const selected = new Set(process.argv.slice(2));
const queue = containerSuites.filter(s=>!selected.size || selected.has(s.tidyRule!));
const errors:string[] = [];
async function check() {
  for (let suite; (suite=queue.shift());) {
    try { await checkNativeExamples(suite); }
    catch (error) { console.error(suite.name,error); errors.push(suite.name); }
  }
}
await Promise.all([check(),check(),check()]);
if (errors.length) throw new Error(errors.join(", "));
