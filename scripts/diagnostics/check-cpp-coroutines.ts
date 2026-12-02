import { checkNativeExamples } from "./check-native-examples";
import { coroutineSuite } from "./cpp-coroutine-fixtures";

await checkNativeExamples(coroutineSuite,new Set(process.argv.slice(2)));
