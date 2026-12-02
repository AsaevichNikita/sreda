import { test } from "@playwright/test";
import { conceptSuite } from "../../scripts/diagnostics/cpp-concept-fixtures";
import { checkExampleUi } from "./native-example-ui";

test("C++ concept requirements diagnostics in an imported project",()=>checkExampleUi(conceptSuite));
