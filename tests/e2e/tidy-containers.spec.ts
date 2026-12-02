import {test} from "@playwright/test";
import {containerSuites} from "../../scripts/diagnostics/tidy-container-fixtures";
import {checkExampleUi} from "./native-example-ui";

for (const suite of containerSuites) test(suite.name,()=>checkExampleUi(suite));
