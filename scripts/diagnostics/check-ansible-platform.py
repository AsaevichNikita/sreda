"""Confirm before/after fixture types using Ansible Core and pinned platform specs."""
import hashlib
import json
from pathlib import Path
import re
import runpy

platform = runpy.run_path("scripts/diagnostics/ansible-platform-specs.py")
sources = platform["sources"]
fixtures = json.loads(Path("src/shared/ansible-platform-modules.json").read_text(encoding="utf8"))
expected = {
    "choice": r"must be one of",
    "list-choice": r"must be one or more of",
    "bool": r"unable to convert to bool",
    "int": r"unable to convert to int",
    "dict": r"unable to convert to dict",
    "required": r"missing required arguments",
    "exclusive": r"parameters are mutually exclusive",
    "one-of": r"one of the following is required",
    "together": r"parameters are required together",
    "required-by": r"missing parameter\(s\) required by",
    "required-if": r"following (?:are|is) missing|required when",
}
verified = {}
used_modules = []
for collection in platform["SHARED"]:
    with sources["collection"](collection) as (names,read):
        for name,validator in platform["specs"](collection,names,read):
            if name not in fixtures:continue
            used_modules.append(name)
            for rule in fixtures[name]["rules"]:
                keys,kind=rule["keys"],rule["kind"]
                id="/".join([name,kind,*keys,*([rule["conditionId"]] if "conditionId" in rule else [])])
                original=rule["before"]
                corrected=rule["after"]
                bad=validator.validate(original).error_messages
                good=validator.validate(corrected).error_messages
                if not any(re.search(expected[kind],error,re.I) and any(key in error for key in keys) for error in bad):
                    raise ValueError((id,bad))
                if good or original==corrected or id in verified: raise ValueError((id,good))
                verified[id]={"before":original,"after":corrected,"errors":bad}
if set(used_modules)!={name for name in fixtures if not name.startswith("ansible.windows.")}:
    raise ValueError("Missing source for a tested module")
inputs=json.loads(Path("scripts/diagnostics/ansible-platform-inputs.json").read_text(encoding="utf8"))
hashes={name:hashlib.sha256(Path(name).read_bytes()).hexdigest() for name in inputs}
record={"mode":"ArgumentSpecValidator","version":"2.20.0","wheel":sources["CORE"][1],
        "sources":{name:sources["COLLECTIONS"][name][1] for name in platform["SHARED"]},
        "hashes":hashes,"verified":verified}
path=Path(".sreda/diagnostic-audit/ansible-platform-python.json")
path.parent.mkdir(parents=True,exist_ok=True)
temporary=path.with_suffix(".tmp")
temporary.write_text(json.dumps(record,ensure_ascii=False,indent=2)+"\n",encoding="utf8")
temporary.replace(path)
print(f"{len(verified)} rejected/corrected pairs on {len(used_modules)} Docker and Kubernetes modules")
