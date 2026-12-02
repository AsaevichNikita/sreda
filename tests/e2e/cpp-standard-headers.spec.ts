import { test } from "@playwright/test";
import { stdHeaderSuite, stdSourceSuite } from "../../scripts/diagnostics/cpp-standard-header-fixtures";
import { checkExampleUi } from "./native-example-ui";

for (const suite of [stdSourceSuite,stdHeaderSuite])
  test(suite.name + " offers the declaring standard header on Alt+Enter", () => checkExampleUi(suite));
