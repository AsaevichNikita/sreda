import { constantSuite } from "./cpp-constant-fixtures";
import { checkNativeExamples } from "./check-native-examples";

await checkNativeExamples(constantSuite,new Set(process.argv.slice(2)));
