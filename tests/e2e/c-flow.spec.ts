import { test } from "@playwright/test";
import { flowSuite } from "../../scripts/diagnostics/c-flow-fixtures";
import { checkExampleUi } from "./native-example-ui";

for (const language of ["c","cpp"] as const) test("Enum and control flow diagnostics in an imported "+language+" file", () => checkExampleUi(flowSuite(language)));
