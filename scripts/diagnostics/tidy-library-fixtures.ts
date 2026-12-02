import examples from "../../src/shared/tidy-library-examples.json" with {type:"json"};
import fixtures from "./tidy-library-cases.json" with {type:"json"};
import inputs from "./tidy-library-inputs.json" with {type:"json"};
import type { ExampleSuite } from "./native-example";

export const librarySuites: ExampleSuite[] = [];
for (const [id, example] of Object.entries(examples)) {
  const fixture = fixtures[id as keyof typeof fixtures];
  for (const language of ["cpp", "c"] as const) {
    const text = language === "cpp" ? example : "c" in example ? example.c : undefined;
    if (!text) continue;
    const suffix = "\nint main(" + (language === "c" ? "void" : "") + ") { return (" + fixture.check + ") ? 0 : 1; }\n";
    librarySuites.push({
      name: "tidy-" + language + "-" + id, language, inputs, tidyRule: id,
      undo: id === "modernize-use-default-member-init" ? id : "",
      examples: [{...example, ...text, id, code: id, severity: id.startsWith("modernize-") ? 4 : 2, bad: text.before + suffix, good: text.after + suffix,
        action: "action" in fixture ? fixture.action : undefined}],
    });
  }
}
