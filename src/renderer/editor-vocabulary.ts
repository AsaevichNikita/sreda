import { yamlVocabulary } from "./yaml-vocabulary";
import { configTextVocabulary } from "./text-config-vocabulary";
export type Vocabulary = {
  names: string[];
  prefix: string;
  suffix?: RegExp;
  insert?: (name: string) => string;
  source: string;
};
const words = (value: string) => value.split(" ");
const dockerFlags: Record<string, string> = {
  FROM: "--platform",
  COPY: "--from --chown --chmod --link --parents --exclude",
  ADD: "--chown --chmod --link --checksum --keep-git-dir --exclude",
  RUN: "--mount --network --security",
  HEALTHCHECK: "--interval --timeout --start-period --start-interval --retries",
};
const editorConfigValues: Record<string, string> = {
  root: "true false",
  indent_style: "tab space unset",
  indent_size: "tab unset",
  end_of_line: "lf crlf cr unset",
  charset: "utf-8 utf-8-bom utf-16be utf-16le latin1 unset",
  insert_final_newline: "true false unset",
  trim_trailing_whitespace: "true false unset",
};
const springValues: Record<string, string> = {
  "spring.main.banner-mode": "off console log",
  "spring.main.web-application-type": "none servlet reactive",
  "spring.jpa.hibernate.ddl-auto": "none validate update create create-drop",
  "spring.main.allow-bean-definition-overriding": "true false",
};
export function inGroovyLiteralOrComment(text: string, offset: number, onOpaque?: (start: number, end: number) => void) {
  const prefix = text.slice(0, offset);
  const open = /\/\/|\/\*|"""|'''|["']/g;
  for (let match; (match = open.exec(prefix));) {
    const delimiter = match[0];
    const close = delimiter === "/*" ? "*/" : delimiter === "//" ? "\n" : delimiter;
    let end = prefix.indexOf(close, open.lastIndex);
    if (delimiter !== "//" && delimiter !== "/*") {
      while (end !== -1) {
        let start = end;
        while (start && prefix[start - 1] === "\\") start--;
        if ((end - start) % 2 === 0) break;
        end = prefix.indexOf(close, end + 1);
      }
    }
    if (end === -1) return true;
    open.lastIndex = end + close.length;
    onOpaque?.(match.index, open.lastIndex);
  }
  return false;
}

export function jenkinsCompletionScope(text: string, offset: number): string | undefined {
  const parts: string[] = [];
  let start = 0;
  if (inGroovyLiteralOrComment(text, offset, (from, to) => {
    parts.push(text.slice(start, from), " ");
    start = to;
  })) return;
  parts.push(text.slice(start, offset));
  const blocks: string[] = [];
  for (const [token, name] of parts.join("").matchAll(/\b([\w]+)[ \t]*(?:\([^()]*\)[ \t]*)?\{|[{}]/g)) {
    if (token === "}") blocks.pop();
    else blocks.push(name ?? "");
  }
  if (!blocks.length) return "root";
  if (!blocks.includes("pipeline") || blocks.includes("script")) return "scripted";
  if (blocks.includes("steps")) return "steps";
  const current = blocks.at(-1);
  if (blocks.at(-2) === "post" && current && /^(?:always|changed|fixed|regression|aborted|failure|success|unstable|unsuccessful|cleanup)$/.test(current)) return "steps";
  return current;
}
export function vocabulary(
  file: string,
  language: string,
  before: string,
  after: string,
  text: string,
  offset: number,
): Vocabulary | undefined {
  const name = file.split(/[\\/]/).pop()!.toLowerCase();
  const tail = after.replace(/^[\w-]*/, "");
  const token = /[\w.-]*$/.exec(before)![0],
    word = /[\w-]*$/.exec(before)![0];
  const result = (
    names: string,
    source: string,
    prefix = word,
    insert?: Vocabulary["insert"],
  ): Vocabulary => ({ names: words(names), source, prefix, insert });
  const config = configTextVocabulary(file, before, after, text, offset);
  if (config?.names.length) return config;
  if (language === "yaml") {
    const vocabulary = yamlVocabulary(file, text, offset, before);
    if (vocabulary)
      return result(vocabulary[0], vocabulary[1], word, (n) =>
        /^[\w-]*\s*:/.test(after) ? n : n + ": ",
      );
  }
  if (language === "dockerfile" && /^\s*RUN\s+(?:--\S+\s+)*--network=[\w-]*$/i.test(before))
    return result("default none host", "Dockerfile · RUN --network");
  if (language === "dockerfile" && /^\s*\w+\s+(?:--\S+\s+)*--[\w-]*$/.test(before)) {
    const directive = before.trimStart().split(/\s/, 1)[0].toUpperCase();
    const flags = dockerFlags[directive];
    if (flags) return result(flags, "Dockerfile", word, n =>
      /^[\w-]*=/.test(after) ? n : n + (n === "--link" || n === "--parents" || n === "--keep-git-dir" ? " " : "="),
    );
  }
  if (
    language === "dockerfile" &&
    /^\s*[A-Za-z]*$/.test(before) &&
    !/\\\s*\r?\n[^\n]*$/.test(text.slice(0, offset))
  )
    return result(
      "FROM RUN COPY ADD WORKDIR ENV ARG ENTRYPOINT CMD LABEL EXPOSE USER VOLUME HEALTHCHECK ONBUILD SHELL STOPSIGNAL",
      "Dockerfile",
      word,
      (n) => n + " ",
    );
  if (
    (language === "c" || language === "cpp") &&
    /^\s*#\s*include\s*<stdio\.h>/m.test(text) &&
    /(?:^|[\s=({;])\w+$/.test(before)
  )
    return result(
      "printf fprintf sprintf snprintf puts putchar getchar fgets fputs fread fwrite fopen fclose fflush perror sscanf stdin stdout stderr",
      "stdio.h",
    );
  if (language === "go") {
    const pkg = /(?:^|[^\w.])(fmt|http)\.\w*$/.exec(before)?.[1];
    if (!pkg) return;
    const importPath = pkg === "fmt" ? "fmt" : "net/http";
    const imported = [...text.matchAll(/^\s*import\s+(?:"([^"\n]+)"|\(([^)]*)\))/gm)].some(
      m => m[1] === importPath || m[2]?.split("\n").some(s => s.trim() === '"' + importPath + '"')
    );
    const prior = text.slice(0,offset);
    const shadowed = new RegExp("\\b" + pkg + "(?:\\s*,\\s*\\w+)*\\s*:=|\\b(?:var|const|type)\\s+(?:\\w+\\s*,\\s*)*" + pkg +
      "\\b|[,(]\\s*" + pkg + "\\s+[\\w*]").test(prior) ||
      [...prior.matchAll(/\b(?:var|const|type)\s*\(([^)]*)/g)].some(
        m => new RegExp("(?:^|[;\\n])\\s*(?:\\w+\\s*,\\s*)*" + pkg + "\\b").test(m[1])
      );
    if (imported && !shadowed)
      return pkg === "http"
        ? result("Handle HandleFunc ListenAndServe ListenAndServeTLS NewServeMux NewRequest Serve ServeFile Error Redirect NotFound", "Go · net/http")
        : result("Println Print Printf Fprint Fprintf Fprintln Sprint Sprintf Sprintln Errorf Scan Scanf Scanln", "Go · fmt");
  }
  if ((name === "cmakelists.txt" || name.endsWith(".cmake")) &&
      /(?:^\s*set\(\s*CMAKE_BUILD_TYPE\s+|(?:^|\s)-DCMAKE_BUILD_TYPE(?::STRING)?=)[\w-]*$/.test(before) &&
      !inGroovyLiteralOrComment(text, offset))
    return result("Debug Release RelWithDebInfo MinSizeRel", "CMake · Build type");
  if (
    (name === "cmakelists.txt" || name.endsWith(".cmake")) &&
    /^\s*\w*$/.test(before)
  )
    return result(
      "cmake_minimum_required project set option include include_directories find_package add_executable add_library add_subdirectory target_link_libraries target_compile_features target_compile_options target_include_directories target_sources target_compile_definitions add_custom_command add_custom_target enable_testing add_test install configure_file message if foreach function",
      "CMake",
      word,
      (n) => (tail.trimStart().startsWith("(") ? n : n + "($0)"),
    );
  if (
    (name === "makefile" || name === "gnumakefile" || name.endsWith(".mk")) &&
    /\$\([\w-]*$/.test(before)
  )
    return result(
      "CURDIR MAKE MAKEFLAGS MAKEFILE_LIST CC CXX CFLAGS CXXFLAGS CPPFLAGS LDFLAGS LDLIBS AR RM SHELL wildcard patsubst foreach shell abspath",
      "GNU Make",
      word,
      (n) => (tail.startsWith(")") ? n : n + ")"),
    );
  if (name === "go.mod") {
    const moduleToken = /[\w.+/-]*$/.exec(before)![0];
    if (/^\s*(?:replace|exclude|require)\s+[\w.+/-]*$/.test(before)) {
      const modules = new Set([...text.matchAll(/^\s*(?:module\s+|require\s+)?([\w.+/-]+\.[\w.+/-]+\/\S+)(?=\s+v\d|\s*$)/gm)].map(match => match[1]));
      if (modules.size) return { names: [...modules], prefix: moduleToken, source: "Go modules in this file", suffix: /^[\w.+/-]*/ };
    }
    if (/^\s*\w*$/.test(before)) return result(
      "module go require replace exclude retract toolchain tool godebug",
      "Go modules",
      word,
      (n) => n + " ",
    );
  }
  if (
    (name.endsWith(".gradle") || name.endsWith(".gradle.kts")) &&
    /^\s*(?:[\w.]+\s*\{\s*)*[\w-]*$/.test(before) &&
    !inGroovyLiteralOrComment(text, offset)
  )
    return result(
      "plugins repositories dependencies implementation testImplementation compileOnly runtimeOnly annotationProcessor testRuntimeOnly mavenCentral version group tasks java application sourceSets buildscript subprojects allprojects",
      "Gradle",
    );
  if (name === "pom.xml" || /\.(?:csproj|props|targets)$/.test(name)) {
    const maven = name === "pom.xml";
    if (!maven && /<(?:\w+:)?OutputType>\s*\w*$/.test(before))
      return result("Exe WinExe Library Module AppContainerExe WinMDObj", "MSBuild · OutputType");
    if (maven && /<(?:\w+:)?scope>\s*\w*$/.test(before))
      return result("compile provided runtime test system import", "Maven · Dependency scope");
    if (maven && /<(?:\w+:)?packaging>\s*\w*$/.test(before))
      return result("jar war ear ejb rar pom maven-plugin", "Maven · Packaging");
    const attribute = !maven && /<(PackageReference|ProjectReference|Compile|Content|None|EmbeddedResource)\b[^<>]*\s([\w-]*)$/.exec(before);
    if (attribute && !inGroovyLiteralOrComment(text, offset))
      return result(attribute[1] === "PackageReference"
        ? "Include Update Remove Version Condition PrivateAssets IncludeAssets ExcludeAssets GeneratePathProperty"
        : "Include Update Remove Exclude Condition Link", "MSBuild · " + attribute[1], attribute[2],
      n => /^\s*=/.test(tail) ? n : n + '="$0"');
    if (!/<[\w.-]*$/.test(before)) return;
    return result(
      name === "pom.xml"
        ? "project modelVersion parent groupId artifactId version packaging name properties dependencies dependency dependencyManagement scope classifier type build plugins plugin executions goals modules module profiles repositories"
        : "Project PropertyGroup ItemGroup TargetFramework TargetFrameworks OutputType Nullable ImplicitUsings PackageReference ProjectReference Compile Reference LangVersion Target UsingTask",
      name === "pom.xml" ? "Maven" : "MSBuild",
      word,
      (n) =>
        /^\s*(?:\/?>|[\w:.-]+\s*=)/.test(tail) ? n : n + ">$0</" + n + ">",
    );
  }
  if (language === "xml" && /<[\w.-]*$/.test(before) && !/<!--(?:(?!-->)[\s\S])*$/.test(text.slice(0, offset))) {
    const names = new Set([...text.matchAll(/<([\w.-]+)(?=[\s>])/g)].map(match => match[1]));
    if (/<settings(?:\s[^>]*)?>[^]*<[\w.-]*$/.test(before)) names.add("option");
    if (names.size) return { names: [...names], prefix: word, source: "XML · Elements",
      insert: n => /^\s*\/?\s*>/.test(tail) ? n : n + ">$0</" + n + ">" };
  }
  if (/^application(?:-[\w-]+)?\.properties$/.test(name)) {
    const setting = /^\s*([\w.-]+)(?:[ \t\f]+[=:]?[ \t\f]*|[=:][ \t\f]*)[\w-]*$/.exec(before)?.[1];
    const values = setting && (setting.startsWith("logging.level.")
      ? "TRACE DEBUG INFO WARN ERROR FATAL OFF" : springValues[setting]);
    if (values) return result(values, "Spring Boot");
    if (/^\s*[\w.-]*$/.test(before)) return result(
      "server.port server.address server.servlet.context-path spring.application.name spring.profiles.active spring.datasource.url spring.datasource.username management.endpoints.web.exposure.include logging.level.root " + Object.keys(springValues).join(" "),
      "Spring Boot", token, n => /^[\w.-]*[=:\t\f ]/.test(after) ? n : n + "=",
    );
  }
  if (language === "java") {
    if (/\bSystem\.(?:out|err)\.\w*$/.test(before))
      return result(
        "println print printf append flush write format",
        "java.io.PrintStream",
      );
    if (/@\w*$/.test(before) && text.includes("org.springframework"))
      return result(
        "GetMapping PostMapping PutMapping DeleteMapping PatchMapping RequestMapping RestController RequestBody RequestParam PathVariable ControllerAdvice SpringBootApplication Bean Configuration",
        "Spring",
      );
  }
  if (language === "csharp") {
    // Console may be a local, parameter, type or using alias. Let the language
    // server resolve ambiguous receivers instead of inventing framework members.
    const consoleReceiver = /(?:^|[^\w.])(?:(System)\.)?Console\.\w*$/.exec(
      before,
    );
    const shadowsConsole =
      /\busing\s+Console\s*=|\b(?:class|struct|interface|record|enum)\s+Console\b|\b[\w.<>\[\]?]+\s+Console\s*(?:[=;,){}]|=>)/.test(
        text,
      );
    if (consoleReceiver && (consoleReceiver[1] || !shadowsConsole))
      return result(
        "WriteLine Write ReadLine ReadKey Read Clear Error Out ForegroundColor BackgroundColor",
        "System.Console",
      );
    const app = /\b([\w]+)\.\w*$/.exec(before)?.[1];
    if (
      app &&
      /WebApplication/.test(text) &&
      new RegExp(
        "\\b" + app + "\\s*=\\s*(?:[\\w.]+\\.Build\\(|WebApplication\\.)",
      ).test(text)
    )
      return result(
        "MapGet MapPost MapPut MapPatch MapDelete MapMethods MapGroup MapControllers UseRouting UseAuthorization UseAuthentication UseMiddleware Run RunAsync",
        "ASP.NET Core",
      );
  }
  if (language === "python") {
    const receiver = /@([A-Za-z_]\w*)\.\w*$/.exec(before)?.[1];
    if (
      receiver &&
      /(?:from|import)\s+fastapi\b/.test(text) &&
      new RegExp(
        "\\b" + receiver + "\\s*=\\s*(?:fastapi\\.)?(?:FastAPI|APIRouter)\\(",
      ).test(text)
    )
      return result(
        "get post put delete patch options head websocket api_route",
        "FastAPI",
      );
  }
  if (language === "lua") {
    const receiver = /(?:^|[^\w.])(string|table)\.\w*$/.exec(before)?.[1];
    if (!receiver) return;
    const prior = text.slice(0, offset);
    if (
      new RegExp(
        "\\blocal\\s+(?:[\\w]+\\s*,\\s*)*" +
          receiver +
          "\\b|\\bfunction\\b[^()\\n]*\\([^()]*\\b" +
          receiver +
          "\\b[^()]*\\)",
      ).test(prior)
    )
      return;
    if (receiver === "string")
      return result(
        "upper lower sub len find match gmatch gsub format rep reverse byte char dump pack unpack",
        "Lua · string",
      );
    if (receiver === "table")
      return result(
        "insert remove concat sort move pack unpack",
        "Lua · table",
      );
  }
  if (language === "shell" && /(?:^|[;|&])\s*[\w-]*$/.test(before))
    return result(
      "printf echo read test export declare local source set unset cd pwd pushd popd jobs wait trap return exit alias type command mapfile",
      "Bash",
    );
  if (language === "helm" && /{{[^}]*$/.test(before))
    return result(
      "include template define end if else with range default quote required toYaml fromYaml nindent indent printf list dict lookup",
      "Helm",
    );
  if (name.endsWith(".psd1") && /^\s*\w*$/.test(before) && /^\s*@\{/m.test(text))
    return result("RootModule ModuleVersion GUID Author CompanyName Copyright Description PowerShellVersion CompatiblePSEditions RequiredModules NestedModules FunctionsToExport CmdletsToExport VariablesToExport AliasesToExport PrivateData HelpInfoURI",
      "PowerShell module manifest", word, n => /^\s*=/.test(tail) ? n : n + " = ");
  if (
    language === "powershell" &&
    /(?:^|[;|{])\s*[A-Za-z][A-Za-z-]*$/.test(before)
  )
    return result(
      "Get-ChildItem Get-Command Get-Content Get-Item Get-Location Get-Process Get-Service Get-Help Set-Location Set-Content Write-Host Write-Output Write-Error Select-Object Where-Object ForEach-Object Test-Path Join-Path ConvertFrom-Json ConvertTo-Json",
      "PowerShell",
    );
  if (language === "bat" && /(?:^|[&|])\s*@?[A-Za-z]+$/.test(before))
    return result(
      "echo set setlocal endlocal call cd copy dir exit for goto if mkdir move popd pushd start type",
      "cmd.exe",
    );
  if (name === "build.ninja" && /^\s*\w*$/.test(before))
    return result(
      "rule build default pool include subninja command description depfile deps restat generator",
      "Ninja",
    );
  if (name === ".clang-tidy" && /^\s*[\w]*$/.test(before))
    return result(
      "Checks WarningsAsErrors HeaderFilterRegex ExcludeHeaderFilterRegex CheckOptions FormatStyle ExtraArgs ExtraArgsBefore InheritParentConfig",
      "clang-tidy",
      word,
      (n) => (tail.trimStart().startsWith(":") ? n : n + ": "),
    );
  if (name === ".editorconfig") {
    const setting = /^\s*(\w+)\s*=\s*[\w-]*$/.exec(before)?.[1]?.toLowerCase();
    const values = setting && editorConfigValues[setting];
    if (values) return result(values, "EditorConfig");
    if (/^\s*\w*$/.test(before)) return result(
      "root indent_style indent_size tab_width end_of_line charset trim_trailing_whitespace insert_final_newline",
      "EditorConfig", word, n => tail.trimStart().startsWith("=") ? n : n + " = ",
    );
  }
  return;
}
