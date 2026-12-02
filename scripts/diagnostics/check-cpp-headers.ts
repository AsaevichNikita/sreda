import { headerSuite } from "./cpp-header-fixtures";
import { checkNativeExamples } from "./check-native-examples";

await checkNativeExamples(headerSuite, new Set(process.argv.slice(2)));
