import { flowSuite } from "./c-flow-fixtures";
import { checkNativeExamples } from "./check-native-examples";

for (const language of ["c","cpp"] as const) await checkNativeExamples(flowSuite(language), new Set(process.argv.slice(2)));
