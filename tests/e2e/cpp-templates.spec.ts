import { test } from "@playwright/test";
import { templateSuite } from "../../scripts/diagnostics/cpp-template-fixtures";
import { checkExampleUi } from "./native-example-ui";

test("C++ template diagnostics, bilingual examples and keyboard repairs in an imported folder", () => checkExampleUi(templateSuite));
