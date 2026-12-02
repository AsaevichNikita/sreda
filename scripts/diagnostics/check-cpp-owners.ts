import { checkNativeExamples } from "./check-native-examples";
import { ownerSuite } from "./cpp-owner-fixtures";

await checkNativeExamples(ownerSuite,new Set(process.argv.slice(2)));
