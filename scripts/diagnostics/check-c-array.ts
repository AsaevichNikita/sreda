import { arraySuite } from "./c-array-fixtures";
import { checkNativeExamples } from "./check-native-examples";

for (const lang of ["c", "cpp"] as const) await checkNativeExamples(arraySuite(lang), new Set(process.argv.slice(2)));
