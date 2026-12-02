import { test } from "@playwright/test";
import { coroutineSuite } from "../../scripts/diagnostics/cpp-coroutine-fixtures";
import { checkExampleUi } from "./native-example-ui";

test("C++20 coroutine diagnostics and repairs in the editor",()=>checkExampleUi(coroutineSuite));
