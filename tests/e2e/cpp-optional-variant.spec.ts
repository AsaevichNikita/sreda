import {test} from "@playwright/test";
import {optionalVariantSuite} from "../../scripts/diagnostics/cpp-optional-variant-fixtures";
import {checkExampleUi} from "./native-example-ui";
import {checkCompilerHeaderUi} from "./native-compiler-header-ui";

test("Clang explains optional and variant mistakes and applies the offered repairs",()=>checkExampleUi(optionalVariantSuite));
test("Run locates optional and variant mistakes in an imported header and runs every repair",()=>checkCompilerHeaderUi(optionalVariantSuite));
