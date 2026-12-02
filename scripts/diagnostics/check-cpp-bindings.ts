import { bindingSuite } from "./cpp-binding-fixtures";
import { checkNativeExamples } from "./check-native-examples";

await checkNativeExamples(bindingSuite,new Set(process.argv.slice(2)));
