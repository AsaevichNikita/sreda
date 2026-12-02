import { checkNativeExamples } from "./check-native-examples";
import { castSuite } from "./cpp-cast-fixtures";

await checkNativeExamples(castSuite,new Set(process.argv.slice(2)));
