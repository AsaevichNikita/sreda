import { test } from "@playwright/test";
import { constantSuite } from "../../scripts/diagnostics/cpp-constant-fixtures";
import { checkExampleUi } from "./native-example-ui";

test("C++ constant evaluation diagnostics in an imported project",()=>checkExampleUi(constantSuite));
