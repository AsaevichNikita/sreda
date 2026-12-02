import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { execute } from "../../src/main/process";
import { parseDiagnostics } from "../../src/main/diagnostics";
import { diagnosticHelp } from "../../src/shared/diagnostic-help";
import { springRuntime } from "./spring-runtime";

const runtime = await springRuntime();
type Pair = {
  code: string;
  source: "Spring Boot" | "Spring MVC";
  bad: string;
  good: string;
  badProperties?: string;
  goodProperties?: string;
};
const cases: Pair[] = [];
const imports = `package lab;
import java.time.Clock;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.*;
import org.springframework.context.annotation.*;
import org.springframework.web.bind.annotation.*;
`;
function boot(body: string, annotations = "") {
  return (
    imports +
    `@SpringBootApplication
${annotations}
public class Application {
  public static void main(String[] args) {
    try (var context = SpringApplication.run(Application.class, args)) {
      System.out.println("SREDA_OK");
    }
  }
  ${body}
}`
  );
}
const clock = "@Bean Clock early() { return Clock.systemUTC(); }";
const label = "@Bean String label(Clock clock) { return clock.toString(); }";
function bean(code: string, bad: string, good: string) {
  cases.push({ code, source: "Spring Boot", bad: boot(bad), good: boot(good) });
}
bean("missing-bean", label, clock + "\n" + label);
const clocks =
  clock + "\n@Bean Clock late() { return Clock.systemDefaultZone(); }\n";
bean(
  "ambiguous-bean",
  clocks + label,
  clocks + label.replace("label(Clock", 'label(@Qualifier("early") Clock'),
);
const cyclic = `record Left() {} record Right() {}
@Bean Left left(Right right) { return new Left(); }
@Bean Right right(Left left) { return new Right(); }`;
bean("dependency-cycle", cyclic, cyclic.replace("right(Left left)", "right()"));
const duplicate = `@Configuration static class A { @Bean String label(){return "a";} }
@Configuration static class B { @Bean String label(){return "b";} }`;
bean(
  "duplicate-bean",
  duplicate,
  duplicate.replace('label(){return "b"', 'secondLabel(){return "b"'),
);
const configuration = `@ConfigurationProperties("sample")
public record Options(int capacity) {}`;
const bound = boot(
  configuration,
  "@EnableConfigurationProperties(Application.Options.class)",
);
cases.push({
  code: "property-binding",
  source: "Spring Boot",
  bad: bound,
  good: bound,
  badProperties: "sample.capacity=many",
  goodProperties: "sample.capacity=24",
});
cases.push({
  code: "missing-config-resource",
  source: "Spring Boot",
  bad: boot(""),
  good: boot(""),
  badProperties: "spring.config.import=classpath:/feature.properties",
  goodProperties: "spring.config.import=optional:classpath:/feature.properties",
});

const busyPort =
  imports +
  `@SpringBootApplication
public class Application {
  public static void main(String[] args) throws Exception {
    try (var other = new java.net.ServerSocket(0,1,java.net.InetAddress.getByName("127.0.0.1"));
         var app = SpringApplication.run(Application.class,"--spring.main.web-application-type=servlet",
            "--server.address=127.0.0.1","--server.port="+other.getLocalPort())) {
      System.out.println("SREDA_OK");
    }
  }
}`;
cases.push({
  source: "Spring Boot",
  code: "port-in-use",
  bad: busyPort,
  good: busyPort.replace(
    '"--server.port="+other.getLocalPort()',
    '"--server.port=0"',
  ),
});
const mvcImports = `package lab;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.*;
`;
function mvc(action: string, request: string) {
  return (
    mvcImports +
    `public class Application {
  @RestController static class Api { ${action} }
  public static void main(String[] args) throws Exception {
    var dispatcher = MockMvcBuilders.standaloneSetup(new Api()).build();
    var response = dispatcher.perform(${request}).andReturn().getResponse();
    System.out.println("SREDA_HTTP " + response.getStatus());
    if (response.getStatus() == 200) System.out.println("SREDA_OK");
  }
}`
  );
}
function request(code: string, action: string, bad: string, good: string) {
  cases.push({
    source: "Spring MVC",
    code,
    bad: mvc(action, bad),
    good: mvc(action, good),
  });
}
const getMapping = '@GetMapping("/items") public String data(';
request(
  "missing-parameter",
  getMapping + '@RequestParam("q") String q){return q;}',
  'get("/items")',
  'get("/items").param("q","milk")',
);
request(
  "missing-header",
  getMapping + '@RequestHeader("X-Mode") String mode){return mode;}',
  'get("/items")',
  'get("/items").header("X-Mode","compact")',
);
request(
  "missing-cookie",
  getMapping + '@CookieValue("mode") String mode){return mode;}',
  'get("/items")',
  'get("/items").cookie(new jakarta.servlet.http.Cookie("mode","compact"))',
);
request(
  "argument-type",
  getMapping + '@RequestParam("limit") int limit){return ""+limit;}',
  'get("/items").param("limit","ten")',
  'get("/items").param("limit","10")',
);
request(
  "unsupported-method",
  getMapping + '){return "ok";}',
  'post("/items")',
  'get("/items")',
);
request(
  "unsupported-media-type",
  '@PostMapping(value="/items",consumes="text/plain") public String put(@RequestBody String value){return value;}',
  'post("/items").contentType("application/xml").content("hello")',
  'post("/items").contentType("text/plain").content("hello")',
);
request(
  "not-acceptable",
  '@GetMapping(value="/items",produces="text/plain") public String show(){return "ok";}',
  'get("/items").accept(MediaType.APPLICATION_XML)',
  'get("/items").accept(MediaType.TEXT_PLAIN)',
);
request(
  "missing-body",
  '@PostMapping("/items") public String put(@RequestBody String value){return value;}',
  'post("/items").contentType("text/plain")',
  'post("/items").contentType("text/plain").content("hello")',
);
request(
  "unreadable-body",
  'public record Item(int count) {} @PostMapping("/items") public String put(@RequestBody Item value){return "ok";}',
  'post("/items").contentType("application/json").content("{")',
  'post("/items").contentType("application/json").content("{\\"count\\":2}")',
);
request(
  "missing-part",
  '@PostMapping("/items") public String put(@RequestPart("file") org.springframework.web.multipart.MultipartFile f){return f.getName();}',
  'multipart("/items")',
  'multipart("/items").file("file",new byte[]{1})',
);
request(
  "converted-null",
  getMapping + '@RequestParam("id") java.util.UUID id){return id.toString();}',
  'get("/items").param("id","")',
  'get("/items").param("id","00000000-0000-0000-0000-000000000001")',
);
const wrongPath =
  '@GetMapping("/items/{id}") public String item(@PathVariable("item") String value){return value;}';
cases.push({
  code: "missing-path-variable",
  source: "Spring MVC",
  bad: mvc(wrongPath, 'get("/items/42")'),
  good: mvc(
    wrongPath.replace('@PathVariable("item")', '@PathVariable("id")'),
    'get("/items/42")',
  ),
});
const response =
  'public record Item(int count) {} @GetMapping(value="/items",produces="application/x-sreda") public Item item(){return new Item(2);}';
cases.push({
  source: "Spring MVC",
  code: "unwritable-response",
  bad: mvc(response, 'get("/items")'),
  good: mvc(
    response.replace("application/x-sreda", "application/json"),
    'get("/items")',
  ),
});
const routes = `@GetMapping("/items") public String list(){return "all";}
@GetMapping("/items") public String latest(){return "latest";}`;
cases.push({
  code: "ambiguous-mapping",
  source: "Spring MVC",
  bad: mvc(routes, 'get("/items/latest")'),
  good: mvc(
    routes.replace(
      /@GetMapping\("\/items"\)(?= public String latest)/,
      '@GetMapping("/items/latest")',
    ),
    'get("/items/latest")',
  ),
});

const proof: Record<
  string,
  Record<string, { before: string; after: string; url: string }>
> = { "Spring Boot": {}, "Spring MVC": {} };
const skipped: Record<string, string> = {};
const digest = (text: string) =>
  createHash("sha256").update(text).digest("hex");
for (const test of cases) {
  const dir = path.join(runtime.root, test.code);
  await fs.mkdir(dir);
  const file = path.join(dir, "Application.java");
  const props = path.join(dir, "application.properties");
  const cp = dir + path.delimiter + runtime.classpath;
  async function run(text: string, properties = "") {
    await fs.writeFile(file, text);
    await fs.writeFile(
      props,
      "spring.main.web-application-type=none\nspring.main.banner-mode=off\n" +
        properties +
        "\n",
    );
    const compiled = await execute(
      runtime.javac,
      ["-encoding", "UTF-8", "-parameters", "-cp", cp, "-d", dir, file],
      dir,
      { env: runtime.env },
    );
    assert.equal(compiled.code, 0, compiled.stderr.slice(-2000));
    const result = await execute(
      runtime.java,
      ["-Dfile.encoding=UTF-8", "-cp", cp, "lab.Application"],
      dir,
      { env: runtime.env },
    );
    const log = result.stdout + "\n" + result.stderr;
    return { log, items: parseDiagnostics(log, dir), exit: result.code };
  }
  const bad = await run(test.bad, test.badProperties);
  const good = await run(test.good, test.goodProperties);
  for (const [name, res] of [
    ["before", bad],
    ["after", good],
  ] as const)
    await fs.writeFile(path.join(dir, name + ".log"), res.log);
  const relevant = (d: (typeof bad.items)[number]) =>
    d.source === test.source && d.code === test.code;
  const issue = bad.items.find(relevant);
  if (
    test.code === "property-binding" ||
    test.code === "missing-config-resource"
  ) {
    assert.equal(
      issue?.path,
      props,
      "Spring origin should open the properties file",
    );
    assert.equal(issue.line, 3);
  }
  const help = issue && diagnosticHelp(issue);
  const status = Number(
    /^SREDA_HTTP (\d{3})$/m.exec(bad.log.replaceAll("\r", ""))?.[1],
  );
  if (
    !bad.log.includes("SREDA_OK") &&
    (bad.exit !== 0 || /SREDA_HTTP [45]\d\d\b/.test(bad.log)) &&
    issue?.severity === (status >= 400 && status < 500 ? "warning" : "error") &&
    good.exit === 0 &&
    good.log.includes("SREDA_OK") &&
    !good.items.some(relevant) &&
    help?.matched &&
    help.documentation &&
    help.action &&
    help.explanation
  ) {
    proof[test.source][test.code] = {
      before: digest(test.bad + "\0" + (test.badProperties ?? "")),
      after: digest(test.good + "\0" + (test.goodProperties ?? "")),
      url: help.documentation,
    };
  } else {
    skipped[test.code] =
      "before exit " +
      bad.exit +
      ", corrected exit " +
      good.exit +
      ", matching help " +
      !!help;
  }
  console.log(
    test.source,
    test.code,
    proof[test.source][test.code] ? "verified" : skipped[test.code],
  );
}
await fs.writeFile(
  path.join(runtime.audit, "spring.json"),
  JSON.stringify(
    {
      version: runtime.version,
      verified: proof,
      skipped,
    },
    null,
    2,
  ) + "\n",
);
console.log("Run directory", runtime.root);
