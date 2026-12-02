import fs from "node:fs/promises";
import path from "node:path";
import { Parser, Language, type Node } from "web-tree-sitter";
import { jenkinsSource, type JenkinsCode } from "../shared/jenkins-rules";
import type { IDEEvent } from "../shared/types";
import {LocalDiagnosticSession} from "./local-diagnostics";
import {call,inspectDirective,span,statements,type Call,type Fix} from "./jenkins-directives";

type Position = { line: number; character: number };
type Range = { start: Position; end: Position };
type Issue = { code: JenkinsCode; message: string; range: Range; fix?: Fix };

let loading: Promise<Parser> | undefined;
async function groovyParser() {
  await Parser.init();
  const wasm = await fs.readFile(
    path.join(
      process.env.SREDA_APP_PATH ?? process.cwd(),
      "resources/parsers/tree-sitter-groovy.wasm",
    ),
  );
  const language = await Language.load(wasm);
  return new Parser().setLanguage(language);
}
const position = (p: { row: number; column: number }): Position => ({
  line: p.row,
  character: p.column,
});
const topSections = new Set(
  "agent stages environment post tools options parameters triggers libraries".split(
    " ",
  ),
);
const stageSections = new Set(
  "agent when steps post options input tools environment parallel matrix failFast stages".split(
    " ",
  ),
);
const workSections = new Set(["steps", "stages", "parallel", "matrix"]);
const commonSteps = new Set(
  "sh bat powershell pwsh echo checkout archiveArtifacts junit stash unstash sleep deleteDir dir withEnv retry timeout script".split(
    " ",
  ),
);
const optionalEmpty: Record<string, JenkinsCode> = {
  environment: "ModelValidatorImpl.NoEnvVars",
  tools: "ModelValidatorImpl.NoTools",
  when: "ModelValidatorImpl.EmptyWhen",
  post: "ModelValidatorImpl.EmptySection",
  options: "ModelValidatorImpl.EmptySection",
  parameters: "ModelValidatorImpl.EmptySection",
  triggers: "ModelValidatorImpl.EmptySection",
  libraries: "ModelValidatorImpl.EmptySection",
  excludes: "ModelValidatorImpl.NoExcludes",
};

function wrappedSteps(group: Call[], source: string): Fix {
  const first = group[0].node,
    last = group[group.length - 1].node;
  const start = position(first.startPosition),
    end = position(last.endPosition);
  const indent = source.slice(
    source.lastIndexOf("\n", first.startIndex - 1) + 1,
    first.startIndex,
  );
  const eol = source.includes("\r\n") ? "\r\n" : "\n";
  const standalone = /^[\t ]*$/.test(indent);
  // Only insert delimiters. Re-indenting the body could change a multiline string.
  return {
    ru: "Обернуть команды в steps",
    en: "Wrap commands in steps",
    edits: [
      {
        range: { start, end: start },
        newText: standalone
          ? "steps {" + eol + indent + (indent.includes("\t") ? "\t" : "    ")
          : "steps { ",
      },
      ...group
        .slice(1)
        .filter(
          (c) =>
            standalone &&
            /^[\t ]*$/.test(
              source.slice(
                source.lastIndexOf("\n", c.node.startIndex - 1) + 1,
                c.node.startIndex,
              ),
            ),
        )
        .map((c) => {
          const p = position(c.node.startPosition);
          return {
            range: { start: p, end: p },
            newText: indent.includes("\t") ? "\t" : "    ",
          };
        }),
      {
        range: { start: end, end },
        newText: standalone ? eol + indent + "}" : " }",
      },
    ],
  };
}

function inspect(root: Node, source: string): Issue[] {
  const issues: Issue[] = [];
  function reportNode(code:JenkinsCode,at:Node,message:string,fix?:Fix){
    issues.push({code,message,range:span(at),fix});
  }
  function report(code: JenkinsCode, at: Call, message: string, fix?: Fix) {
    reportNode(code,at.token,message,fix);
  }
  function visit(section: Call, inParallel = false, parent?:string) {
    const { name, body } = section;
    const nodes = body?statements(body):[];
    // A closure with an explicit arrow is a different grammar production.
    // Ignore incomplete or ambiguous structures instead of inferring missing directives.
    if (nodes.some((n) => n.isMissing || n.type === "ERROR")) return;
    const children = nodes.map(call).filter((c): c is Call => !!c);
    inspectDirective(section,parent,nodes,children,reportNode);
    if (!body) return;
    const complete = children.length === nodes.length;
    const named = (key: string) => children.some((item) => item.name === key);
    function required(key: string) {
      if (complete && !named(key))
        report(
          "ModelValidatorImpl.RequiredSection",
          section,
          "Missing required section '" + key + "' in " + name,
        );
    }
    function duplicates(
      key: (c: Call) => string | undefined,
      code: JenkinsCode,
    ) {
      const seen = new Set<string>();
      for (const c of children) {
        const id = key(c);
        if (id === undefined) continue;
        if (seen.has(id)) report(code, c, "Repeated '" + id + "' in " + name);
        seen.add(id);
      }
    }
    if (name === "pipeline" || name === "stage" || name === "matrix") {
      duplicates((c) => c.name, "Parser.MultipleOfSection");
      if (name === "pipeline") {
        required("agent");
        required("stages");
        for (const c of children)
          if (!topSections.has(c.name) && c.name!=="notifications")
            report(
              "Parser.UndefinedSection",
              c,
              "Unknown pipeline section '" + c.name + "'",
            );
      } else if (name === "matrix") {
        required("axes");
        required("stages");
      } else {
        const work = children.filter((c) => workSections.has(c.name));
        const unknown = children.filter((c) => !stageSections.has(c.name));
        const canWrap =
          complete &&
          !work.length &&
          unknown.length > 0 &&
          unknown.every((c) => commonSteps.has(c.name)) &&
          children.indexOf(unknown.at(-1)!) -
            children.indexOf(unknown[0]) +
            1 ===
            unknown.length;
        const wrap = canWrap ? wrappedSteps(unknown, source) : undefined;
        for (const c of unknown)
          report(
            "ModelParser.UnknownStageSection",
            c,
            "Unknown stage section '" + c.name + "'",
            wrap,
          );
        if (!work.length && complete && !unknown.length)
          report(
            "ModelValidatorImpl.NothingForStage",
            section,
            "This stage has no steps, stages, parallel or matrix",
          );
        if (new Set(work.map((c) => c.name)).size > 1)
          report(
            "ModelValidatorImpl.TwoOfStepsStagesParallel",
            section,
            "Stage declares multiple execution sections",
          );
        if (named("parallel") || named("matrix")) {
          for (const c of children) {
            if (inParallel && ["parallel", "matrix"].includes(c.name))
              report(
                "ModelValidatorImpl.NoNestedWithinNestedStages",
                c,
                "Nested parallel or matrix",
              );
            if (c.name === "agent")
              report(
                "ModelValidatorImpl.AgentInNestedStages",
                c,
                "Agent on a stage containing parallel or matrix",
              );
            if (c.name === "tools")
              report(
                "ModelValidatorImpl.ToolsInNestedStages",
                c,
                "Tools on a stage containing parallel or matrix",
              );
          }
        }
      }
      for (const c of children) {
        if (name === "stage" && !stageSections.has(c.name)) continue;
        if (name === "pipeline" && !topSections.has(c.name)) continue;
        visit(c, inParallel || name === "matrix",name);
      }
    } else if (name === "stages" || name === "parallel") {
      if (!nodes.length)
        report("ModelValidatorImpl.NoStages", section, "No stages in " + name);
      duplicates((c) => {
        const args = c.node.childForFieldName("arguments");
        const literal = args?.firstNamedChild?.text;
        return c.name === "stage" &&
          literal &&
          /^(?:'[^'\\]*'|"[^"\\$]*")$/.test(literal)
          ? literal.slice(1, -1)
          : undefined;
      }, "ModelValidatorImpl.DuplicateStageName");
      for (const c of children) {
        if (c.name !== "stage") {
          report("ModelParser.ExpectedStage", c, "Expected a stage in " + name);
          continue;
        }
        if (!c.node.childForFieldName("arguments")?.namedChildCount)
          report(
            c.body
              ? "ModelParser.ExpectedStringLiteral"
              : "ModelParser.ExpectedStageName",
            c,
            "Stage needs a name",
          );
        if (!c.body)
          report("ModelParser.StageWithoutBlock", c, "Stage has no block");
        else visit(c, inParallel || name === "parallel",name);
      }
    } else if (name === "steps") {
      if (!nodes.length)
        report("ModelValidatorImpl.NoSteps", section, "No commands in steps");
    } else if (name === "axes" || name==="exclude") {
      if (name==="axes" && !nodes.length)
        report("ModelValidatorImpl.NoAxes", section, "No axis in axes");
      for (const c of children) if (c.name === "axis") visit(c,false,name);
    } else if (name === "axis") {
      required("name");
      if(parent!=="exclude" || !named("notValues"))required("values");
    } else if (name === "input") {
      duplicates((c) => c.name, "Parser.MultipleOfSection");
      if (complete && !named("message"))
        report(
          "ModelValidatorImpl.MissingInputMessage",
          section,
          "Missing message in input",
        );
      for(const child of children)if(child.name==="parameters")visit(child,false,name);
    } else if (Object.hasOwn(optionalEmpty, name)) {
      if (!nodes.length) {
        // Keep comments even if the user removes an empty section through Alt+Enter.
        const fix = /^\{\s*\}$/.test(body.text)
          ? {
              ru: "Убрать пустой блок " + name,
              en: "Remove empty " + name + " block",
              edits: [{ range: span(section.node), newText: "" }],
            }
          : undefined;
        report(optionalEmpty[name], section, "Empty " + name + " block", fix);
      }
      if (name === "post")
        duplicates((c) => c.name, "ModelValidatorImpl.DuplicateBuildCondition");
      if (name === "options")
        duplicates((c) => c.name, "ModelValidatorImpl.DuplicateOptionName");
      if (name === "triggers")
        duplicates((c) => c.name, "ModelValidatorImpl.DuplicateTriggerName");
      if (name==="excludes")for(const child of children)if(child.name==="exclude")visit(child,false,name);
    }
  }
  for (const node of statements(root)) {
    const c = call(node);
    if (c?.name === "pipeline" && !c.node.hasError) visit(c);
    else if(c?.body && !c.node.hasError)for(const child of statements(c.body).map(call)){
      if(child?.name==="pipeline"&&child.body)
        report("ModelParser.PipelineBlockNotAtTop",child,"Declarative pipeline must be at the top level");
    }
  }
  return issues;
}

export async function jenkinsIssues(source: string) {
  if (!source || source.length > 1024 * 1024) return [];
  const parser = await (loading ??= groovyParser().catch((error) => {
    loading = undefined;
    throw error;
  }));
  const deadline = performance.now() + 100;
  const tree = parser.parse(source, undefined, {
    progressCallback: () => performance.now() > deadline,
  });
  if (!tree) {
    parser.reset();
    return [];
  }
  try {
    return inspect(tree.rootNode, source);
  } finally {
    tree.delete();
  }
}

export class JenkinsSession extends LocalDiagnosticSession {
  constructor(emit:(event:IDEEvent)=>void){super(jenkinsSource,jenkinsIssues,emit);}
}
