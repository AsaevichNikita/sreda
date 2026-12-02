"""Build offline help indexes from upstream tool distributions and documentation."""
import argparse
from bisect import bisect_left
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import zipfile


ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "resources/diagnostics"
MS_REV = "baf3a848bead7f554235be482a8ad6a30db122f5"
LLVM_REV = "5b10d2d74929eae78912771222c9855af97496f4"
CODE = r"(?:CS|CA|IDE|NETSDK|IL)\d{4,5}"


def plain(s):
    s = re.sub(r"\[([^\]]+)\]\([^)]*\)", r"\1", s)
    s = re.sub(r"<xref:([^>?]+)[^>]*>", r"\1", s)
    s = re.sub(r":(?:command|variable|policy|prop_\w+|manual|genex|ref):`([^`]+)`", r"\1", s)
    return " ".join(s.replace("**", "").replace("`", "").strip("* \r\n").split())


def paragraph(text):
    for block in re.split(r"\n\s*\n", text.strip()):
        if block.startswith(("#", "|", "<", "!", "[!", "```", ":::", "..", "---")):
            continue
        cleaned = plain(block)
        if cleaned and len(cleaned) <= 1200:
            return cleaned
    return ""


def emit(provider, version, upstream, license_path, entries, aliases=None):
    if not entries:
        raise ValueError(f"{provider}: empty index")
    OUT.mkdir(parents=True, exist_ok=True)
    licenses = OUT / "licenses"
    licenses.mkdir(exist_ok=True)
    if license_path:
        shutil.copyfile(license_path, licenses / (provider + ".txt"))
    data = dict(provider=provider, version=version, upstream=upstream, entries=dict(sorted(entries.items())))
    if aliases:
        data["aliases"] = dict(sorted(aliases.items()))
    (OUT / (provider + ".json")).write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":"))+"\n", encoding="utf-8")
    print(f"{provider}: {len(entries)} indexed, {sum(bool(v.get('action')) for v in entries.values())} with explicit corrective guidance")


def aspnet(repo):
    rev = revision(repo)
    if rev != "0625923a82ca26d323ebe117f1503901b300a4f2":
        raise ValueError("Unexpected ASP.NET Core documentation revision")
    entries = {}
    for file in sorted((repo/"aspnetcore/diagnostics").glob("*.md")):
        code = file.stem.upper()
        if not re.fullmatch(r"(?:ASP|BL|MVC)\d{4}", code):
            continue
        body = file.read_text(encoding="utf-8-sig")
        minimum = re.search(r"^monikerRange: '>= aspnetcore-(\d+)\.\d+'$", body, re.M)
        if not minimum:
            raise ValueError(f"Review version applicability for {code}")
        if int(minimum[1]) > 10:
            continue
        heading = re.search(r"^# " + code + r": (.+)$", body, re.M)
        cause = re.search(r"^## Cause\s*\n([\s\S]*?)(?=^## |\Z)", body, re.M)
        if not heading or not cause:
            raise ValueError(f"Missing documentation for {code}")
        entries[code] = {"summary": plain(heading[1]), "reason": paragraph(cause[1]),
                         "url": f"https://learn.microsoft.com/en-us/aspnet/core/diagnostics/{file.stem}?view=aspnetcore-10.0"}
    emit("aspnet-analyzers",rev,"https://github.com/dotnet/AspNetCore.Docs/tree/"+rev,repo/"LICENSE",entries)


def microsoft(repo):
    rev = subprocess.check_output(["git", "-C", str(repo), "rev-parse", "HEAD"], text=True).strip()
    if rev != MS_REV:
        raise ValueError(f"Expected dotnet/docs {MS_REV}, found {rev}. Review upstream changes before updating.")
    directories = [
        "csharp/language-reference/compiler-messages", "csharp/misc", "fundamentals/code-analysis/quality-rules",
        "fundamentals/code-analysis/style-rules", "core/tools/sdk-errors", "core/deploying/trimming/trim-warnings",
    ]
    catalogs = {"roslyn": {}, "dotnet-analyzers": {}, "dotnet-sdk": {}, "dotnet-trim": {}}
    for directory in directories:
        for file in sorted((repo/"docs"/directory).glob("*.md")):
            content = file.read_text(encoding="utf-8-sig")
            parts = re.split(r"^---\s*$", content, maxsplit=2, flags=re.M)
            if len(parts) != 3:
                continue
            meta, body = parts[1:]
            body = re.sub(r"^```[^\n]*\n.*?^```[^\n]*$", "", body, flags=re.S|re.M)
            f1 = re.search(r"^f1_keywords:\s*\n((?:[ \t]*-[^\n]*\n)+)", meta, re.M)
            ids = set(re.findall(r"\b"+CODE+r"\b", f1[1])) if f1 else set()
            own = file.stem.upper()
            if re.fullmatch(CODE, own):
                ids.add(own)
            url = "https://learn.microsoft.com/en-us/dotnet/"+directory+"/"+file.stem
            heading = re.search(r"^# (.+)$", body, re.M)
            if not heading:
                continue
            title = plain(heading[1])
            # Only associate a corrective bullet with the code(s) it explicitly identifies.
            actions = {}
            titles = {}
            links = {}
            for line in body.splitlines():
                match = re.match(r"^\s*[-*]\s+\[?\*{0,2}("+CODE+r")\*{0,2}(?:\]\((#[a-z0-9-]+)\))?\s*(?::|\s[-–])\s*(.+)$", line)
                if match:
                    key, anchor, explanation = match.groups()
                    titles[key] = plain(explanation)
                    if anchor:
                        links[key] = anchor
                    continue
                if line.startswith("- ") and not line.startswith(("- **", "- [")):
                    first = plain(line[2:])
                    for group in re.findall(r"\(((?:(?:\*\*)?(?:"+CODE+r")(?:\*\*)?(?:, | and |\s)*?)+)\)", line):
                        for key in re.findall(CODE, group):
                            if len(first) <= 1100:
                                actions.setdefault(key, first)
            for key in sorted(ids):
                source = "roslyn" if key.startswith("CS") else "dotnet-sdk" if key.startswith("NETSDK") else "dotnet-trim" if key.startswith("IL") else "dotnet-analyzers"
                summary = titles.get(key, "")
                action = actions.get(key)
                reason = None
                if own == key:
                    summary = summary or re.sub(r"^"+key+r"\s*:\s*", "", title)
                    if re.fullmatch(r"(?:Compiler (?:Error|Warning)(?: \(level \d+\))? )?"+key, summary, re.I):
                        intro = re.split(r"^## ", body[heading.end():], maxsplit=1, flags=re.M)[0]
                        summary = paragraph(intro)
                        blocks = re.split(r"\n\s*\n", intro.strip(), maxsplit=2)
                        if len(blocks) > 1:
                            candidate = paragraph(blocks[1])
                            if len(candidate) >= 40 and not re.search(r"\b(?:example|sample)\b.*:\s*$", candidate, re.I):
                                reason = candidate
                    section = re.search(r"^## (?:How to fix (?:violations|a violation)|To correct this error|How to fix this warning)\s*\n(.*?)(?=^## |\Z)", body, re.I|re.S|re.M)
                    if section:
                        action = paragraph(section[1]) or action
                if not summary:
                    continue
                entry = {"summary":summary, "url":url+links.get(key,"")}
                if reason:
                    entry["reason"] = reason
                if action:
                    entry["action"] = action
                current = catalogs[source].get(key)
                if current is None or ("action" in entry and "action" not in current):
                    catalogs[source][key] = entry
    index = repo / "docs/core/tools/sdk-errors/index.md"
    for line_no, line in enumerate(index.read_text(encoding="utf-8").splitlines(), 1):
        row = re.fullmatch(r"\|(?:\[(NETSDK\d+)\]\(([^)]+)\)|(NETSDK\d+))\|(.+)\|", line)
        if row:
            code = row[1] or row[3]
            url = (f"https://learn.microsoft.com/en-us/dotnet/core/tools/sdk-errors/{Path(row[2]).stem}"
                   if row[2] and row[2].endswith(".md")
                   else f"https://github.com/dotnet/docs/blob/{rev}/docs/core/tools/sdk-errors/index.md#L{line_no}")
            catalogs["dotnet-sdk"].setdefault(code, {"summary":plain(row[4].replace("<br>", " ")), "url":url})
    for name, entries in catalogs.items():
        emit(name, rev, "https://github.com/dotnet/docs/tree/"+rev, repo/"LICENSE", entries)


def nuget(repo):
    rev = revision(repo)
    if rev != "30c0a128b39a56cdfc275e1101d65c166aadb4fe":
        raise ValueError("Review the new NuGet documentation revision")
    entries = {}
    for file in (repo/"docs/reference/errors-and-warnings").glob("*.md"):
        code = file.stem.upper()
        if not re.fullmatch(r"NU\d{4}", code):
            continue
        body = file.read_text(encoding="utf-8-sig")
        quote = re.search(r"^>[ \t]+(.+)$", body, re.M)
        heading = re.search(r"^# (.+)$", body, re.M)
        if not heading:
            continue
        summary = plain(re.split(r"<br\s*/?>", quote[1], flags=re.I)[0] if quote else heading[1])
        entries[code] = {"summary":summary, "url":"https://learn.microsoft.com/en-us/nuget/reference/errors-and-warnings/"+code.lower()}
        reasons = re.findall(r"^#{2,4} Issue[ \t]*\n\s*([^#>\n][^\n]*)", body, re.M|re.I)
        if len(reasons) == 1:
            entries[code]["reason"] = plain(reasons[0])
        solutions = re.findall(r"^#{2,4} Solution[ \t]*\n([\s\S]*?)(?=^#{1,4} |\Z)", body, re.M|re.I)
        if len(solutions) == 1:
            first = re.split(r"\n\s*\n", solutions[0].strip(), maxsplit=1)[0]
            if first and not first.startswith(("<", ">", "|", "[!", "\x60\x60\x60")):
                action = plain(first.removeprefix("- "))
                if len(action) <= 800 and not action.endswith(":"):
                    entries[code]["action"] = action
    emit("nuget",rev,"https://github.com/NuGet/docs.microsoft.com-nuget/tree/"+rev,repo/"LICENSE",entries)


def msbuild(repo):
    rev = revision(repo)
    if rev != "c81086bff81a1eab53b5dcb8cb48d076a225cd06":
        raise ValueError("Review the new MSBuild documentation revision")
    entries = {}
    for file in (repo/"docs/msbuild/errors").glob("msb*.md"):
        code = file.stem.upper()
        if not re.fullmatch(r"MSB\d{4}", code):
            continue
        body = re.sub(r"<!--.*?-->", "", file.read_text(encoding="utf-8"), flags=re.S)
        message = re.search(r"^\s*`"+code+r": ([^\n]+?)`\s*$", body, re.M)
        section = re.search(r"^## Description\s*\n(.+?)(?=^## |\Z)", body, re.M|re.S)
        reason = paragraph(section[1]) if section else ""
        if not message and not reason:
            continue
        entries[code] = {"summary":plain(message[1]) if message else reason,
                         "url":"https://learn.microsoft.com/en-us/visualstudio/msbuild/errors/"+file.stem}
        if message and reason:
            entries[code]["reason"] = reason
    emit("msbuild",rev,"https://github.com/MicrosoftDocs/visualstudio-docs/tree/"+rev,repo/"LICENSE",entries)


def ruff(tools):
    py = tools/"python-tools"/("Scripts/python.exe" if os.name == "nt" else "bin/python")
    cmd = [str(py), "-m", "ruff"]
    version = subprocess.check_output(cmd+["--version"], text=True).split()[1]
    all_rules = json.loads(subprocess.check_output(cmd+["rule", "--all", "--output-format", "json"]))
    entries = {}
    for item in all_rules:
        if not item.get("code") or "Removed" in item.get("status", {}) or "Deprecated" in item.get("status", {}):
            continue
        body = item["explanation"]
        what = re.search(r"^## What it does\s*\n(.*?)(?=^## |\Z)", body, re.M|re.S)
        why = re.search(r"^## Why is this bad\?\s*\n(.*?)(?=^## |\Z)", body, re.M|re.S)
        entry = {"summary":paragraph(what[1]) if what else item["name"], "url":"https://docs.astral.sh/ruff/rules/"+item["name"]+"/"}
        if why:
            entry["reason"] = paragraph(why[1])
        # Preserve explicit advice only; the existence of a native fix is instance-dependent.
        for block in re.split(r"\n\s*\n", why[1] if why else ""):
            if re.match(r"^(?:Instead,|Use |Replace |Remove |Prefer |Consider )", block.strip()) and plain(block) != entry.get("reason"):
                entry["action"] = plain(block)
                break
        entries[item["code"]] = entry
    license_path = next((tools/"python-tools").glob(f"**/ruff-{version}.dist-info/licenses/LICENSE"))
    emit("ruff", version, f"https://github.com/astral-sh/ruff/tree/{version}", license_path, entries)


def go(tools):
    home = tools/"go"
    version = (home/"VERSION").read_text().splitlines()[0]
    lines = (home/"src/internal/types/errors/codes.go").read_text(encoding="utf-8").splitlines()
    entries, comments = {}, []
    for number, line in enumerate(lines, 1):
        if line.lstrip().startswith("//"):
            comments.append(line.split("//",1)[1].lstrip())
            continue
        name = line.strip()
        if re.fullmatch(r"[A-Z]\w+", name) and comments and comments[0].startswith(name+" "):
            description = " ".join(comments).split("Example:")[0].strip()
            entries[name] = {"summary":description, "url":f"https://github.com/golang/go/blob/{version}/src/internal/types/errors/codes.go#L{number-len(comments)}"}
        comments = []
    constants = (home/"src/internal/types/errors/code_string.go").read_text(encoding="utf-8")
    aliases = {f"ErrorCode({number})": name for name, number in re.findall(r"x\[(\w+)-(\d+)\]", constants) if name in entries}
    emit("go-types", version, f"https://github.com/golang/go/blob/{version}/src/internal/types/errors/codes.go", home/"LICENSE", entries, aliases)


def cmake(tools):
    home = next((tools/"cmake/share").glob("cmake-*"))
    entries = {}
    for file in sorted((home/"Help/policy").glob("CMP*.rst")):
        body = file.read_text(encoding="utf-8")
        paragraphs = re.split(r"\n\s*\n", body)
        candidates = [plain(block) for block in paragraphs[1:] if block.strip() and not block.startswith(("..", "  ", "*"))]
        if candidates:
            entry = {"summary":candidates[0], "url":f"https://cmake.org/cmake/help/v{home.name[6:]}/policy/{file.stem}.html"}
            if len(candidates)>1 and len(candidates[1]) <= 1100:
                entry["reason"] = candidates[1]
            entries[file.stem] = entry
    license_path = tools/"cmake/doc/cmake/LICENSE.rst"
    emit("cmake", home.name, "https://gitlab.kitware.com/cmake/cmake", license_path, entries)


def revision(repo):
    return subprocess.check_output(["git", "-C", str(repo), "rev-parse", "HEAD"], text=True).strip()

def clang_format(repo, tools):
    if revision(repo) != LLVM_REV:
        raise ValueError("Expected llvmorg-23.1.6")
    tool = tools/"llvm/bin"/("clang-format.exe" if os.name == "nt" else "clang-format")
    if "23.1.6" not in subprocess.check_output([tool, "--version"], text=True):
        raise ValueError("Expected clang-format 23.1.6")
    dump = subprocess.check_output([tool, "--style=LLVM", "--dump-config"], text=True, encoding="utf-8")
    defaults = dict(re.findall(r"^(\w+):[ \t]*(.*)$", dump, re.M))
    rst = "clang/docs/ClangFormatStyleOptions.rst"
    doc = (repo/rst).read_text(encoding="utf-8")
    headers = list(re.finditer(r"^\*\*(\w+)\*\* \(``([^`]+)``\)[^\n]*\n", doc, re.M))
    entries = {}
    for i, m in enumerate(headers):
        name, kind = m.groups()
        if name not in defaults and name != "BasedOnStyle":
            continue
        section = doc[m.end():headers[i+1].start() if i+1 < len(headers) else len(doc)]
        intro = re.split(r"\n\s*\n", section.strip(), maxsplit=1)[0]
        intro = re.sub(r":\w+:`([^<`]+?)(?:\s*<[^>]+>)?`", r"\1", intro)
        summary = plain(intro)
        if kind == "deprecated" or not summary or summary.lower().startswith("deprecated"):
            continue
        line = doc.count("\n", 0, m.start())+1
        option = {"kind":kind}
        # Only scalar defaults can be offered as single-line substitutions.
        scalar = "LLVM" if name == "BasedOnStyle" else defaults[name].strip()
        if name != "Language" and re.fullmatch(r"(?:-?\d+|[A-Za-z]\w*)", scalar):
            option["example"] = scalar
        values = list(dict.fromkeys(re.findall(r"^  \* ``\w+`` \(in configuration: ``([\w-]+)``\)", section, re.M)))
        if values:
            option["values"] = values
        entries[name] = {"summary":summary, "formatOption":option,
                         "url":f"https://github.com/llvm/llvm-project/blob/{LLVM_REV}/{rst}#L{line}"}
    emit("clang-format","23.1.6","https://github.com/llvm/llvm-project/tree/"+LLVM_REV,None,entries)
    # LLVM accepts compatibility aliases and user installations may use another version.
    # This schema supplies completions; the installed formatter validates configuration.
    props = {key: {"description":entry["summary"]} for key, entry in entries.items()}
    schema = {"title":"clang-format 23.1.6", "type":"object", "properties":props}
    (ROOT/"resources/schemas/clang-format.json").write_text(json.dumps(schema,ensure_ascii=False,separators=(",",":"))+"\n", encoding="utf-8")


def llvm(repo, tools):
    if revision(repo) != LLVM_REV:
        raise ValueError("Expected llvmorg-23.1.6")
    upstream = "https://github.com/llvm/llvm-project"
    entries = {}
    for file in sorted((repo/"clang/include/clang/Basic").glob("Diagnostic*.td")):
        body = file.read_text(encoding="utf-8")
        declarations = re.finditer(r"^[ \t]*def ((?:err_|fatal_|pp_err_)\w+)\s*:\s*(?:Error|Fatal)\s*<", body, re.M)
        newlines = [m.start() for m in re.finditer("\n", body)]
        for match in declarations:
            number = 1 + bisect_left(newlines, match.start())
            key = match[1].removeprefix("err_")
            entries[key] = {"summary":"", "url":f"{upstream}/blob/{LLVM_REV}/{file.relative_to(repo).as_posix()}#L{number}"}
        for number, line in enumerate(body.splitlines(), 1):
            for group in re.findall(r'DiagGroup<"([a-zA-Z0-9+_-]+)"', line):
                entries["-W"+group] = {"summary":"", "url":f"{upstream}/blob/{LLVM_REV}/{file.relative_to(repo).as_posix()}#L{number}"}
    license_file = repo/"llvm/LICENSE.TXT"
    emit("clang", LLVM_REV, upstream+"/tree/"+LLVM_REV, license_file, entries)
    exe = tools/"llvm/bin"/("clang-tidy.exe" if os.name == "nt" else "clang-tidy")
    active = set(subprocess.check_output([str(exe), "--list-checks", "-checks=*"], text=True).split())
    entries = {}
    for file in sorted((repo/"clang-tools-extra/docs/clang-tidy/checks").glob("*/*.rst")):
        key = file.parent.name+"-"+file.stem
        if key not in active:
            continue
        body = file.read_text(encoding="utf-8")
        head = re.search(r"^=+\s*\n", body, re.M)
        if not head:
            continue
        intro = body[head.end():].lstrip()
        # Canonical rule pages often begin with a note pointing backward from an alias.
        # The next paragraph explains the diagnostic the editor actually reports.
        blocks = re.split(r"\n\s*\n", intro, maxsplit=1)
        if len(blocks) == 2 and re.search(r"\bredirects? (?:here|to this check)\b", plain(blocks[0])):
            intro = blocks[1]
        summary = paragraph(intro)
        if not summary or "is an alias" in summary or summary.startswith(":orphan:"):
            continue
        entries[key] = {"summary":summary,"url":"https://clang.llvm.org/extra/clang-tidy/checks/"+file.parent.name+"/"+file.stem+".html"}
    emit("clang-tidy", LLVM_REV, upstream+"/tree/"+LLVM_REV, license_file, entries)


def jdt(tools):
    jar, = (tools/"jdtls/plugins").glob("org.eclipse.jdt.core.compiler.batch_*.jar")
    javap = tools/"jdk/bin"/("javap.exe" if os.name == "nt" else "javap")
    interface = "org.eclipse.jdt.core.compiler.IProblem"
    listing = subprocess.check_output([str(javap), "-constants", "-classpath", str(jar), interface], text=True)
    values = dict(re.findall(r"\bint (\w+) = (-?\d+);", listing))
    mask = int(values["IgnoreCategoriesMask"])
    with zipfile.ZipFile(jar) as archive:
        messages = archive.read("org/eclipse/jdt/internal/compiler/problem/messages.properties").decode("utf-8")
    known = set(map(int, re.findall(r"^(\d+)\s*=", messages, re.M)))
    entries = {}
    for name, code in values.items():
        if int(code) & mask not in known or (int(code) & mask) == 0 or name == "IgnoreCategoriesMask":
            continue
        url = "https://help.eclipse.org/latest/topic/org.eclipse.jdt.doc.isv/reference/api/org/eclipse/jdt/core/compiler/IProblem.html#"+name
        entries[code] = {"summary":"", "url":url}
    emit("jdt", jar.stem.split("_")[-1], "https://github.com/eclipse-jdt/eclipse.jdt.core", None, entries)


def lua(tools):
    home = tools/"lua-ls"
    version = json.loads((tools/"lua-ls-source.json").read_text(encoding="utf-8-sig"))["url"].split("/download/")[1].split("/")[0]
    body = (home/"locale/en-us/setting.lua").read_text(encoding="utf-8")
    entries = {}
    for key, description in re.findall(r"^config\.diagnostics\['([\w-]+)'\]\s*=\s*\n'(.+)'$",body,re.M):
        if not (home/"script/core/diagnostics"/(key+".lua")).is_file():
            continue
        description = description.replace("\\'", "'").removeprefix("Enable ").rstrip(".")
        entries[key] = {"summary":description[:1].upper()+description[1:]+".","url":"https://luals.github.io/wiki/diagnostics/#"+key}
    emit("luals",version,"https://github.com/LuaLS/lua-language-server/tree/"+version,home/"LICENSE",entries)


def pyright(repo):
    rev = revision(repo)
    if rev != "a28cce4077d87b80bead12de809f79845e39c8ba":
        raise ValueError("Expected Pyright 1.1.414")
    body = (repo/"docs/configuration.md").read_text(encoding="utf-8")
    url = "https://github.com/microsoft/pyright/blob/"+rev+"/docs/configuration.md"
    entries = {}
    for line in body.splitlines():
        match = re.match(r'- <a name="(report\w+)"></a> \*\*\1\*\* \[[^\]]+\]: (.+)', line)
        if match:
            text = plain(match[2].split("The default value")[0]).removeprefix("Generate or suppress diagnostics for ")
            entries[match[1]] = {"summary":text[:1].upper()+text[1:], "url":url+"#"+match[1]}
    emit("pyright",rev,url,repo/"LICENSE.txt",entries)


def shellcheck(repo):
    rev = revision(repo)
    if rev != "e417fe7548aed458e854d994cc65d5c6c5c68bf8":
        raise ValueError("Expected pinned ShellCheck wiki revision")
    entries = {file.stem:{"summary":"", "url":"https://www.shellcheck.net/wiki/"+file.stem}
               for file in sorted(repo.glob("SC[0-9][0-9][0-9][0-9].md"))}
    emit("shellcheck",rev,"https://github.com/koalaman/shellcheck/wiki",None,entries)


def pydantic(repo):
    rev = revision(repo)
    if rev != "1642a816171707dd8c58da6fff8061a59348402c":
        raise ValueError("Expected Pydantic v2.14.4")
    entries = {}
    for kind in ("validation_errors", "usage_errors"):
        file = repo/"docs/errors"/(kind+".md")
        body = file.read_text(encoding="utf-8")
        for match in re.finditer(r"^## \x60([a-z0-9_]+)\x60\s*\n([\s\S]*?)(?=^## |\Z)",body,re.M):
            summary = paragraph(match[2])
            if not summary:
                continue
            entries[match[1]] = {"summary":summary, "url":"https://github.com/pydantic/pydantic/blob/"+rev+"/docs/errors/"+kind+".md#"+match[1]}
        if kind == "usage_errors":
            for match in re.finditer(r"^## (.+?) \{#([a-z0-9-]+)\}\s*\n([\s\S]*?)(?=^## |\Z)",body,re.M):
                summary = paragraph(match[3])
                if summary:
                    line = body.count("\n",0,match.start())+1
                    entries[match[2]] = {"summary":summary, "url":f"https://github.com/pydantic/pydantic/blob/{rev}/docs/errors/{kind}.md#L{line}"}
    emit("pydantic",rev,"https://github.com/pydantic/pydantic/tree/"+rev,repo/"LICENSE",entries)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--tools", type=Path, default=ROOT/".tools")
    parser.add_argument("--sources", type=Path, default=ROOT/".sreda/diagnostic-sources")
    parser.add_argument("providers", nargs="+", choices=["microsoft","msbuild","nuget","aspnet","ruff","go","cmake","llvm","clang-format","jdt","lua","pyright","shellcheck","pydantic"])
    args = parser.parse_args()
    for name in args.providers:
        if name == "microsoft":
            microsoft(args.sources/"dotnet-docs")
        elif name == "msbuild":
            msbuild(args.sources/"msbuild-docs")
        elif name == "nuget":
            nuget(args.sources/"nuget-docs")
        elif name == "aspnet":
            aspnet(args.sources/"aspnet-docs")
        elif name == "llvm":
            llvm(args.sources/"llvm", args.tools)
        elif name == "clang-format":
            clang_format(args.sources/"llvm", args.tools)
        elif name == "pyright":
            pyright(args.sources/"pyright")
        elif name == "shellcheck":
            shellcheck(args.sources/"shellcheck-wiki")
        elif name == "pydantic":
            pydantic(args.sources/"pydantic")
        else:
            {"ruff":ruff,"go":go,"cmake":cmake,"jdt":jdt,"lua":lua}[name](args.tools)
