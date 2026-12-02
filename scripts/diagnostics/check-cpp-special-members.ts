import { specialMemberSuite } from "./cpp-special-member-fixtures";
import { checkNativeExamples } from "./check-native-examples";

await checkNativeExamples(specialMemberSuite,new Set(process.argv.slice(2)));
