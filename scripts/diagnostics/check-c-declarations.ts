import { checkNativeExamples } from "./check-native-examples";
import { cDeclarationSuite } from "./c-declaration-fixtures";

await checkNativeExamples(cDeclarationSuite,new Set(process.argv.slice(2)));
