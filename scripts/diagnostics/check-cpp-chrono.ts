import {checkNativeExamples} from "./check-native-examples";
import {chronoSuite} from "./cpp-chrono-fixtures";
await checkNativeExamples(chronoSuite,new Set(process.argv.slice(2)));
