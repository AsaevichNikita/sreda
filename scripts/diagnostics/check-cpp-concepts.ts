import { conceptSuite } from "./cpp-concept-fixtures";
import { checkNativeExamples } from "./check-native-examples";

await checkNativeExamples(conceptSuite,new Set(process.argv.slice(2)));
