import { checkNativeExamples } from "./check-native-examples";
import { librarySuites } from "./tidy-library-fixtures";

const names = process.argv.slice(2);
const queue = librarySuites.filter(s => !names.length || names.includes(s.name) || names.includes(s.tidyRule!));
const failures: string[] = [];
async function checkNext() {
  for (let suite; (suite = queue.shift());) {
    try { await checkNativeExamples(suite); }
    catch (error) { failures.push(suite.name); console.error(suite.name, error); }
  }
}
await Promise.all([checkNext(), checkNext(), checkNext()]);
if (failures.length) throw new Error("Unverified: " + failures.join(", "));
