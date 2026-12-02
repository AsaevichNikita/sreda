import { tidySuites } from "./tidy-example-fixtures";
import { checkNativeExamples } from "./check-native-examples";

const selected = process.argv.slice(2);
const failures = [];
for (const suite of tidySuites.filter(s => !selected.length || selected.includes(s.name) || selected.includes(s.tidyRule!))) {
  try { await checkNativeExamples(suite); }
  catch (error) { failures.push(suite.name); console.error(suite.name,error); }
}
if (failures.length) throw new Error("Unverified: " + failures.join(", "));
