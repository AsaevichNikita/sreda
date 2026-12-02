import { test } from "@playwright/test";
import { headerSuite } from "../../scripts/diagnostics/cpp-header-fixtures";
import { checkExampleUi } from "./native-example-ui";

test("public C++ declarations in an imported header and its consuming program", () => checkExampleUi(headerSuite));
