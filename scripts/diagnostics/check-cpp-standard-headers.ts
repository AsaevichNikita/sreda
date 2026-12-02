import { stdHeaderSuite, stdSourceSuite } from "./cpp-standard-header-fixtures";
import { checkNativeExamples } from "./check-native-examples";

const selected = new Set(process.argv.slice(2));
for (const suite of [stdSourceSuite,stdHeaderSuite]) await checkNativeExamples(suite,selected);
