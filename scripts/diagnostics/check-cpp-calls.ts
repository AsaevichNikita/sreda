import { callSuite } from "./cpp-call-fixtures";
import { checkNativeExamples } from "./check-native-examples";

await checkNativeExamples(callSuite, new Set(process.argv.slice(2)));
