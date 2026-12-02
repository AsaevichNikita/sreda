import { test } from "@playwright/test";
import { stdioSuite } from "../../scripts/diagnostics/stdio-fixtures";
import { checkExampleUi } from "./native-example-ui";

for (const language of ["c","cpp"] as const)
  test("formatted I/O diagnostics and corrections in "+language,()=>checkExampleUi(stdioSuite(language)));
