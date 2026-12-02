import { test } from "@playwright/test";
import { specialMemberSuite } from "../../scripts/diagnostics/cpp-special-member-fixtures";
import { checkExampleUi } from "./native-example-ui";

test("C++ copy, move and comparison diagnostics in an imported project",()=>checkExampleUi(specialMemberSuite));
