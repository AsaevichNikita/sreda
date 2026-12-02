import { test } from "@playwright/test";
import { callSuite } from "../../scripts/diagnostics/cpp-call-fixtures";
import { checkExampleUi } from "./native-example-ui";

test("C++ captures, overloads and inheritance in an imported project", () => checkExampleUi(callSuite));
