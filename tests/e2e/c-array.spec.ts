import { test } from "@playwright/test";
import { arraySuite } from "../../scripts/diagnostics/c-array-fixtures";
import { checkExampleUi } from "./native-example-ui";

for (const language of ["c", "cpp"] as const) {
  test("Array and bit-field diagnostics in an imported " + language + " file", () => checkExampleUi(arraySuite(language)));
}
