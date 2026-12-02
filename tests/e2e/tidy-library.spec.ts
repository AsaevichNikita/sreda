import { test } from "@playwright/test";
import { librarySuites } from "../../scripts/diagnostics/tidy-library-fixtures";
import { checkExampleUi } from "./native-example-ui";

for (const suite of librarySuites) test(suite.name, () => checkExampleUi(suite));
