"""Index Spring Boot runtime metadata against the matching official manual."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
from zipfile import ZipFile

parser = argparse.ArgumentParser()
parser.add_argument("classpath", type=Path, help="Maven classpath.txt from check-spring.ts")
parser.add_argument("appendix", type=Path, help="Official Common Application Properties HTML")
args = parser.parse_args()
version = "4.2.0"
url = "https://docs.spring.io/spring-boot/appendix/application-properties/index.html"
html = args.appendix.read_text(encoding="utf-8")
if f'data-version="{version}"' not in html:
    raise ValueError("Reference manual does not match the selected Spring Boot version")
anchors = {key: anchor for anchor, key in re.findall(
    r'<a id="(application-properties\.[^"]+)"></a><a href="[^"]+"><code>([\w.-]+)</code>', html)}
entries, groups, jars, notices = {}, {}, {}, set()
out = Path("resources/diagnostics")
for file in map(Path, args.classpath.read_text(encoding="utf-8").strip().split(os.pathsep)):
    if not file.name.startswith("spring-boot-") or file.name.startswith("spring-boot-test"):
        continue
    if not file.name.endswith("-" + version + ".jar"):
        raise ValueError(f"Unexpected artifact version {file.name}")
    with ZipFile(file) as jar:
        meta = "META-INF/spring-configuration-metadata.json"
        if meta not in jar.namelist():
            continue
        jars[file.name] = hashlib.sha256(file.read_bytes()).hexdigest()
        notices.add(jar.read("META-INF/NOTICE.txt").decode("utf-8").strip())
        if file.name == f"spring-boot-{version}.jar":
            (out/"licenses/spring-boot.txt").write_bytes(jar.read("META-INF/LICENSE.txt"))
        data = json.loads(jar.read(meta))
        for group in data.get("groups", []):
            if group.get("type") and group["type"] == group.get("sourceType") and not group.get("sourceMethod"):
                groups[group["name"]] = group["type"]
        for p in data.get("properties", []):
            key, kind, summary = p["name"], p.get("type"), p.get("description")
            if key not in anchors or not kind or not summary or p.get("deprecation"):
                continue
            entries[key] = dict(summary=summary, propertyType=kind, url=url+"#"+anchors[key])
            default = p.get("defaultValue")
            if isinstance(default, (str, bool, int, float)):
                value = str(default).lower() if isinstance(default, bool) else str(default)
                # Only offer a portable scalar literal. Dynamic defaults and composite
                # values can depend on the environment or other properties.
                if re.fullmatch(r"[A-Za-z0-9_-][A-Za-z0-9_.-]{0,63}", value):
                    entries[key]["propertyDefault"] = value

assert jars and entries and notices and "server.port" in entries
catalog = dict(provider="spring-boot", version=version,
    upstream="https://github.com/spring-projects/spring-boot/tree/v"+version,
    artifacts=dict(sorted(jars.items())), bindingGroups=dict(sorted(groups.items())), entries=dict(sorted(entries.items())))
(out/"spring-boot.json").write_text(json.dumps(catalog, ensure_ascii=False, separators=(",",":"))+"\n",encoding="utf-8")
(out/"licenses/spring-boot-NOTICE.txt").write_text("\n\n".join(sorted(notices))+"\n",encoding="utf-8")
print(len(entries), "properties with a matching documentation anchor,",len(groups),"configuration groups")
