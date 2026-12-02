import { test } from "@playwright/test";
import { castSuite } from "../../scripts/diagnostics/cpp-cast-fixtures";
import { checkExampleUi } from "./native-example-ui";

test("C++20 casts and member pointers in an imported project",()=>checkExampleUi(castSuite));
