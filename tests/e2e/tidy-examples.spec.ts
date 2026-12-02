import { test } from "@playwright/test";
import { tidySuites } from "../../scripts/diagnostics/tidy-example-fixtures";
import { checkExampleUi } from "./native-example-ui";

for (const suite of tidySuites) test(suite.name, () => checkExampleUi(suite));
