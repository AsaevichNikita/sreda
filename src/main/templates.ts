import fs from "node:fs/promises";
import path from "node:path";
import { createTemplate } from "./workspace";
import { projectTemplates, type TemplateId } from "../shared/languages";
import { infrastructureTemplates } from "./infrastructure-templates";
import { copyGradleWrapper, javaBuildFiles, javaSettings } from "./java-templates";
import type { JavaProjectOptions } from "../shared/project-options";

export async function createLanguageTemplate(
  parent: string,
  name: string,
  template: TemplateId,
  java?: JavaProjectOptions,
): Promise<string> {
  const entry = projectTemplates.find((value) => value.id === template);
  if (!entry) throw new Error("Unknown project template");
  if (entry.language === "c" || entry.language === "cpp")
    return createTemplate(
      parent,
      name,
      entry.language,
      entry.buildSystem as "cmake" | "make",
    );
  if (!/^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/.test(name))
    throw new Error(
      "Use a project name beginning with a Latin letter, followed by letters, digits, - or _",
    );
  const root = path.join(parent, name);
  const javaOptions = entry.language === "java" ? javaSettings(java) : undefined;
  await fs.mkdir(root);
  const files: Record<string, string> = {
    ".gitignore":
      ".sreda/\n.venv/\n__pycache__/\n.ruff_cache/\n.pytest_cache/\nbin/\nobj/\ntarget/\n*.exe\n",
    ".sreda/project.json": JSON.stringify({ template }, null, 2),
    ".editorconfig":
      "root = true\n\n[*]\ncharset = utf-8\nend_of_line = lf\ninsert_final_newline = true\nindent_style = space\nindent_size = 4\n",
  };
  if (entry.language === "devops") {
    Object.assign(files, infrastructureTemplates(template, name));
    files[".editorconfig"] += "\n[*.{yaml,yml}]\nindent_size = 2\n";
  }
  if (entry.language === "python") {
    files["pyproject.toml"] =
      '[tool.ruff]\nline-length = 100\n\n[tool.pyright]\ntypeCheckingMode = "basic"\nvenvPath = "."\nvenv = ".venv"\n';
    files["requirements.txt"] =
      template === "python-fastapi"
        ? "fastapi>=0.115,<1\nuvicorn>=0.34,<1\n"
        : "";
    files["pyproject.toml"] = `[build-system]
requires = ["setuptools>=66.1"]
build-backend = "setuptools.build_meta"

[project]
name = "${name.replace(/[-_]+$/, "")}"
version = "0.1.0"
requires-python = ">=3.10"
dynamic = ["dependencies"]

[tool.setuptools]
py-modules = ["main"]

[tool.setuptools.dynamic]
dependencies = {file = ["requirements.txt"]}

` + files["pyproject.toml"];
    files["main.py"] =
      template === "python-fastapi"
        ? 'from fastapi import FastAPI\n\napp = FastAPI(title="' +
          name +
          '")\n\n\n@app.get("/")\ndef home() -> dict[str, str]:\n    return {"message": "Hello from Sreda!"}\n\n\n@app.get("/health")\ndef health() -> dict[str, str]:\n    return {"status": "ok"}\n'
        : 'def main() -> None:\n    answer = 42\n    print(f"Hello from Sreda! {answer}")\n\n\nif __name__ == "__main__":\n    main()\n';
    files["test_main.py"] =
      'import unittest\n\n\nclass SmokeTest(unittest.TestCase):\n    def test_arithmetic(self) -> None:\n        self.assertEqual(15 + 15, 30)\n\n\nif __name__ == "__main__":\n    unittest.main()\n';
  } else if (entry.language === "go") {
    files["go.mod"] = `module example.com/${name}\n\ngo 1.24.0\n`;
    files["main.go"] =
      template === "go-http"
        ? 'package main\n\nimport (\n\t"encoding/json"\n\t"flag"\n\t"log"\n\t"net/http"\n\t"time"\n)\n\nfunc main() {\n\tport := flag.String("port", "8080", "HTTP port")\n\tflag.Parse()\n\tmux := http.NewServeMux()\n\tmux.HandleFunc("GET /", func(w http.ResponseWriter, r *http.Request) {\n\t\tw.Header().Set("Content-Type", "application/json")\n\t\t_ = json.NewEncoder(w).Encode(map[string]string{"message": "Hello from Sreda!"})\n\t})\n\tmux.HandleFunc("GET /health", func(w http.ResponseWriter, r *http.Request) {\n\t\tw.Header().Set("Content-Type", "application/json")\n\t\t_ = json.NewEncoder(w).Encode(map[string]string{"status": "ok"})\n\t})\n\tserver := &http.Server{Addr: "127.0.0.1:" + *port, Handler: mux, ReadHeaderTimeout: 5 * time.Second}\n\tlog.Printf("Listening on http://%s", server.Addr)\n\tlog.Fatal(server.ListenAndServe())\n}\n'
        : 'package main\n\nimport "fmt"\n\nfunc main() {\n\tanswer := 42\n\tfmt.Printf("Hello from Sreda! %d\\n", answer)\n}\n';
    files["main_test.go"] =
      'package main\n\nimport "testing"\n\nfunc TestArithmetic(t *testing.T) {\n\tif got := 15 + 15; got != 30 {\n\t\tt.Fatalf("sum = %d, want 30", got)\n\t}\n}\n';
  } else if (entry.language === "java") {
    if (template.includes("spring")) {
      files["pom.xml"] =
        `<project xmlns="http://maven.apache.org/POM/4.0.0" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="http://maven.apache.org/POM/4.0.0 https://maven.apache.org/xsd/maven-4.0.0.xsd">\n  <modelVersion>4.0.0</modelVersion>\n  <parent><groupId>org.springframework.boot</groupId><artifactId>spring-boot-starter-parent</artifactId><version>4.2.0</version><relativePath/></parent>\n  <groupId>local.sreda</groupId><artifactId>${name}</artifactId><version>0.0.1-SNAPSHOT</version>\n  <properties><java.version>21</java.version></properties>\n  <dependencies>\n    <dependency><groupId>org.springframework.boot</groupId><artifactId>spring-boot-starter-webmvc</artifactId></dependency>\n    <dependency><groupId>org.springframework.boot</groupId><artifactId>spring-boot-starter-test</artifactId><scope>test</scope></dependency>\n  </dependencies>\n  <build><plugins><plugin><groupId>org.springframework.boot</groupId><artifactId>spring-boot-maven-plugin</artifactId></plugin></plugins></build>\n</project>\n`;
      files["src/main/java/local/sreda/Application.java"] =
        'package local.sreda;\n\nimport java.util.Map;\nimport org.springframework.boot.SpringApplication;\nimport org.springframework.boot.autoconfigure.SpringBootApplication;\nimport org.springframework.web.bind.annotation.GetMapping;\nimport org.springframework.web.bind.annotation.RestController;\n\n@SpringBootApplication\n@RestController\npublic class Application {\n    public static void main(String[] args) {\n        SpringApplication.run(Application.class, args);\n    }\n\n    @GetMapping("/")\n    public Map<String, String> home() {\n        return Map.of("message", "Hello from Sreda!");\n    }\n\n    @GetMapping("/health")\n    public Map<String, String> health() {\n        return Map.of("status", "ok");\n    }\n}\n';
      files["src/main/resources/application.properties"] =
        "server.address=127.0.0.1\nserver.port=8080\n";
    } else
      files["src/Main.java"] =
        'public class Main {\n    public static void main(String[] args) {\n        int answer = 42;\n        System.out.println("Hello from Sreda! " + answer);\n    }\n}\n';
    javaBuildFiles(name, template, javaOptions!, files);
    if (entry.buildSystem === "gradle") await copyGradleWrapper(root);
  } else if (entry.language === "csharp") {
    const web = template === "csharp-web";
    files[`${name}.csproj`] =
      `<Project Sdk="Microsoft.NET.Sdk${web ? ".Web" : ""}">\n  <PropertyGroup>\n${web ? "" : "    <OutputType>Exe</OutputType>\n"}    <TargetFramework>net10.0</TargetFramework>\n    <ImplicitUsings>enable</ImplicitUsings>\n    <Nullable>enable</Nullable>\n  </PropertyGroup>\n</Project>\n`;
    files["Program.cs"] = web
      ? 'var builder = WebApplication.CreateBuilder(args);\nvar app = builder.Build();\n\napp.MapGet("/", () => new { message = "Hello from Sreda!" });\napp.MapGet("/health", () => new { status = "ok" });\n\napp.Run();\n'
      : 'var answer = 42;\nConsole.WriteLine($"Hello from Sreda! {answer}");\n';
  } else if (entry.language === "lua") {
    const rock = name.toLowerCase();
    files[`${rock}-0.1.0-1.rockspec`] = `rockspec_format = "3.0"
package = "${rock}"
version = "0.1.0-1"
source = { url = "file://main.lua" }
dependencies = { "lua >= 5.4, < 5.5" }
build = {
    type = "builtin",
    modules = {},
    install = { bin = { ["${rock}"] = "main.lua" } },
}
`;
    files["main.lua"] =
      'local function main()\n    local answer = 42\n    print("Hello from Sreda! " .. answer)\nend\n\nmain()\n';
    files[".luarc.json"] = JSON.stringify(
      {
        runtime: { version: "Lua 5.4" },
        workspace: { checkThirdParty: false },
      },
      null,
      2,
    );
    files["stylua.toml"] =
      'column_width = 100\nindent_type = "Spaces"\nindent_width = 4\n';
  }
  for (const [relative, content] of Object.entries(files)) {
    const file = path.join(root, relative);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, content);
  }
  return root;
}
