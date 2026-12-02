"""Validate collection fixtures against the pinned Ansible argument specs."""
import json
from pathlib import Path
import re
import runpy
import tarfile
import zipfile

core = runpy.run_path("scripts/diagnostics/check-ansible-specs.py")
sha = core["sha"]
sources = {
    "ansible.posix": (
        "ansible-posix-2.2.2.tar.gz",
        "00a58c5d804c9adc99c3c3dc1b9f2246f4bb5f7337941440e0956f0e31c3b82b",
    ),
    "community.general": (
        "community-general-14.0.1.tar.gz",
        "816291784a3369a888119a6a5d00593beec44d919605ac6553b0a54274470beb",
    ),
}
directory = Path(".sreda/diagnostic-sources/ansible-collections")
for package,digest in sources.values():
    if sha(directory/package) != digest:
        raise ValueError("Unexpected checksum for " + package)

def plugin_source(module):
    collection,name = module.rsplit(".",1)
    with tarfile.open(directory/sources[collection][0]) as archive:
        members = [member for member in archive.getmembers()
                   if member.isfile() and member.name.startswith("plugins/modules/")
                   and member.name.endswith("/"+name+".py")]
        member, = members
        with archive.extractfile(member) as stream:
            return stream.read()

expected_error = {
    "choice": r"value of .+ must be one of:",
    "bool": r"unable to convert to bool:",
    "int": r"unable to convert to int:",
    "dict": r"unable to convert to dict:",
    "required": r"missing required arguments:",
    "one-of": r"one of the following is required:",
    "exclusive": r"parameters are mutually exclusive:",
    "required-if": r"(?:following are missing|following is missing|required when)",
    "required-by": r"missing parameter\(s\) required by",
    "together": r"parameters are required together:",
}
read = lambda path: json.loads(Path(path).read_text(encoding="utf8"))
fixtures = read("src/shared/ansible-collection-modules.json")
verified = {}
with zipfile.ZipFile(core["wheel"]) as archive:
    for module,spec in fixtures.items():
        validator = (core["validator_for_source"](archive,plugin_source(module)) if "." in module
                     else core["validator"](archive,module))
        for rule in spec["rules"]:
            key,kind = rule["keys"][0],rule["kind"]
            suffix = [rule["conditionId"]] if "conditionId" in rule else []
            code = "/".join([module,kind,*rule["keys"],*suffix])
            before,after = rule["before"],rule["after"]
            failures = validator.validate(before).error_messages
            corrected = validator.validate(after).error_messages
            if (not any(re.search(expected_error[kind],error,re.IGNORECASE)
                        and any(k in error for k in rule["keys"]) for error in failures)
                    or corrected or before == after or code in verified):
                raise ValueError((code,failures,corrected))
            verified[code] = {"before":before,"after":after,"errors":failures}

inputs = read("scripts/diagnostics/ansible-collection-inputs.json")
record = {"version":core["revision"],"wheel":core["expected"],
          "sources":{name:digest for name,(_,digest) in sources.items()},
          "hashes":{file:sha(file) for file in inputs},"verified":verified}
target = Path(".sreda/diagnostic-audit/ansible-collections-native.json")
target.parent.mkdir(parents=True,exist_ok=True)
temporary = target.with_suffix(".tmp")
temporary.write_text(json.dumps(record,ensure_ascii=False,indent=2)+"\n",encoding="utf8")
temporary.replace(target)
print(f"{len(verified)} rejected/corrected pairs across {len(fixtures)} modules")
