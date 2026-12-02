import { templateSuite } from "./cpp-template-fixtures";
import { checkNativeExamples } from "./check-native-examples";

await checkNativeExamples(templateSuite, new Set(process.argv.slice(2)));
