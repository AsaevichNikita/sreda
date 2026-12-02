import { stdioSuite } from "./stdio-fixtures";
import { checkNativeExamples } from "./check-native-examples";

for (const language of ["c","cpp"] as const)
  await checkNativeExamples(stdioSuite(language),new Set(process.argv.slice(2)));
