import { test } from "@playwright/test";
import { bindingSuite } from "../../scripts/diagnostics/cpp-binding-fixtures";
import { checkExampleUi } from "./native-example-ui";

test("C++20 structured bindings explain the problem and repair the active buffer",()=>checkExampleUi(bindingSuite));
