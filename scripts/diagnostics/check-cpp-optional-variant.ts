import {checkNativeExamples} from "./check-native-examples";
import {optionalVariantSuite} from "./cpp-optional-variant-fixtures";
await checkNativeExamples(optionalVariantSuite,new Set(process.argv.slice(2)));
