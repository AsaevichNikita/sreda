"""Generate or verify argument fixtures against the pinned collection validators."""
from copy import deepcopy
import hashlib
from itertools import permutations
import json
from pathlib import Path
import re
import runpy
import sys

docker = runpy.run_path("scripts/diagnostics/ansible-container-spec.py")
platform = docker["platform"]
sources = platform["sources"]
catalog = Path("src/shared/ansible-nested-modules.json")
container = "community.docker.docker_container"
seeds = {
    container: {"name": "edge", "image": "nginx:alpine"},
    "community.docker.docker_image": {"name": "example/app", "source": "build"},
    "community.docker.docker_image_build": {"name": "example/app", "path": "/srv/app"},
    "community.docker.docker_network": {"name": "app-net"},
    "community.docker.docker_swarm_service": {"name": "edge", "image": "nginx:alpine"},
    "kubernetes.core.k8s": {"kind": "Deployment", "name": "demo", "namespace": "qa"},
    "kubernetes.core.k8s_drain": {"name": "worker-1", "state": "drain"},
    "kubernetes.core.k8s_info": {"kind": "Deployment", "name": "demo", "namespace": "qa"},
    "kubernetes.core.k8s_json_patch": {
        "kind": "ConfigMap", "name": "demo", "namespace": "qa",
        "patch": [{"op": "add", "path": "/data/mode", "value": "dry"}],
    },
}
examples = {
    "healthcheck": {"test": ["CMD", "true"]},
    "build": {"path": "/srv/app"},
    "build.container_limits": {"cpusetcpus": "0"},
    "device_read_bps": {"path": "/dev/sdb", "rate": "10mb"},
    "device_write_bps": {"path": "/dev/sdb", "rate": "10mb"},
    "device_read_iops": {"path": "/dev/sdb", "rate": 250},
    "device_write_iops": {"path": "/dev/sdb", "rate": 250},
    "device_requests": {"driver": "nvidia", "capabilities": [["gpu"]]},
    "networks": {"name": "app-net"},
    "mounts": {"target": "/etc/app", "source": "/srv/app", "type": "bind"},
    "mounts.driver_config": {"name": "local"},
    "publish": {"target_port": 8080, "published_port": 8080},
    "configs": {"config_name": "app-config"},
    "secrets": {"secret_name": "app-secret"},
    "docker_image_build.secrets": {"id": "registry", "type": "env", "env": "REGISTRY_AUTH"},
    "outputs": {"type": "image"},
    "ipam_config": {"subnet": "172.20.0.0/24", "gateway": "172.20.0.1"},
    "wait_condition": {"type": "Available", "status": True},
    "server_side_apply": {"field_manager": "sreda-deploy"},
}
extra = {
    "": {"image": "nginx:alpine", "log_driver": "json-file", "log_options": {"max-size": "10m"},
        "restart_policy": "on-failure", "restart_retries": 3,
        "client_cert": "/etc/docker/client.crt", "client_key": "/etc/docker/client.key"},
    "outputs": {"dest": "/srv/artifacts", "context": "buildx", "name": ["example/app"], "push": False},
    "docker_image_build.secrets": {"src": "/run/secrets/registry", "value": "example-token"},
}
sibling_items = {
    "mounts": [{"target": "/var/lib/app", "source": "app-data", "type": "volume"}],
    "networks": [{"name": "backend"}],
    "publish": [{"target_port": 9090, "published_port": 9090}],
    "configs": [{"config_name": "base-config"}],
    "secrets": [{"secret_name": "shared-secret"}],
    "ipam_config": [{"subnet": "172.21.0.0/24", "gateway": "172.21.0.1"}],
    "docker_image_build.secrets": [{"id": "builder", "type": "env", "env": "BUILDER_AUTH"}],
    "outputs": [{"type": "tar", "dest": "/srv/backup/app.tar"}],
}
expected = {
    "choice": r"must be one of",
    "bool": r"unable to convert to bool",
    "int": r"unable to convert to int",
    "float": r"unable to convert to float",
    "dict": r"unable to convert to dict",
    "list-dict": r"unable to convert to dict",
    "required": r"missing required arguments",
    "exclusive": r"parameters are mutually exclusive",
    "together": r"parameters are required together",
    "required-by": r"missing parameter\(s\) required by",
    "required-if": r"following (?:are|is) missing|required when",
}

def local_key(module, scope):
    name = ".".join(scope)
    specific = module.rsplit(".", 1)[-1] + "." + name
    return specific if specific in examples else name

def normalized(options):
    values = {}
    for key, option in sorted(options.items()):
        kind = option.get("type", "str")
        value = {"type": kind.__name__ if callable(kind) else kind}
        for field in ("aliases", "choices"):
            if option.get(field):
                items = option[field]
                value[field] = [items] if isinstance(items, str) else list(items)
        if isinstance(option.get("elements"), str):
            value["elements"] = option["elements"]
        if option.get("options"):
            value["options"] = normalized(option["options"])
        values[key] = value
    return values

def validators():
    result = {}
    for collection in platform["SHARED"]:
        with sources["collection"](collection) as (names, read):
            result.update((name, spec) for name, spec in platform["specs"](collection, names, read)
                          if name in seeds)
            if collection == "community.docker":
                result[container] = docker["container_validator"](read)
    if result.keys() != seeds.keys():
        raise ValueError("Cannot locate all pinned module specs")
    return result

def rejected(validator, rule):
    errors = validator.validate(deepcopy(rule["before"])).error_messages
    matches = [error for error in errors if re.search(expected[rule["kind"]], error, re.I)
               and any(re.search(r"(?<!\w)" + re.escape(key) + r"(?!\w)", error) for key in rule["keys"])]
    return matches

def generate(module, validator):
    options = validator.argument_spec
    rules = []

    def inspect(fields, groups, scope, wrap):
        name = local_key(module, scope)
        seed = examples.get(name, {}) if scope else seeds[module]
        replacements = {**seed, **extra.get(name, {})}
        exclusive = groups.get("mutually_exclusive") or []

        def add(kind, keys, original, corrected, **data):
            bad, good = wrap(original), wrap(corrected)
            if bad == good:
                return False
            rule = {"kind": kind, "keys": list(keys), "before": bad, "after": good, **data}
            if scope:
                rule["scope"] = list(scope)
            if validator.validate(deepcopy(good)).error_messages or not rejected(validator, rule):
                return False
            rules.append(rule)
            return True

        def without_conflicts(args, key):
            conflicts = {other for group in exclusive if key in group for other in group if other != key}
            return {k: v for k, v in args.items() if k not in conflicts}

        if scope or module == container:
            for key, spec in sorted(fields.items()):
                kind = "choice" if spec.get("choices") else spec.get("type", "str")
                values = spec.get("choices")
                base = without_conflicts(seed, key)
                if kind == "choice":
                    good = base.get(key, spec.get("default", values[0]))
                    if good not in values:
                        good = values[0]
                    bad = good + "x" if isinstance(good, str) else "not-a-status"
                    add(kind, [key], {**base, key: bad}, {**base, key: good})
                elif kind in ("bool", "int", "float", "dict"):
                    good, bad = {"bool": (False, "maybe"), "int": (3, "three"),
                                 "float": (2.5, "two-and-a-half"), "dict": ({}, ["not-a-mapping"])}[kind]
                    if kind == "dict" and spec.get("options"):
                        good = examples.get(local_key(module, (*scope, key)), {})
                    good = base.get(key, good)
                    add(kind, [key], {**base, key: bad}, {**base, key: good})
                if spec.get("required") and key in seed:
                    add("required", [key], {k: v for k, v in seed.items() if k != key}, seed)
            for group in exclusive:
                for first, second in permutations((key for key in group if key in replacements), 2):
                    good = {**without_conflicts(seed, first), first: replacements[first]}
                    if add("exclusive", group, {**good, second: replacements[second]}, good):
                        break
            for group in groups.get("required_together") or []:
                if all(key in replacements for key in group):
                    good = {**seed, **{key: replacements[key] for key in group}}
                    add("together", group, {k: v for k, v in good.items() if k != group[-1]}, good)
            for key, required in (groups.get("required_by") or {}).items():
                required = [required] if isinstance(required, str) else required
                if all(k in replacements for k in [key, *required]):
                    good = {**seed, **{k: replacements[k] for k in [key, *required]}}
                    add("required-by", [key, *required], {k: v for k, v in good.items() if k not in required}, good)
            for key, value, required, *mode in groups.get("required_if") or []:
                if not all(k in replacements for k in required):
                    continue
                base = {k: v for k, v in seed.items() if k not in required}
                good = {**base, key: value}
                for k in required:
                    good = {**without_conflicts(good, k), k: replacements[k]}
                bad = {k: v for k, v in good.items() if k not in required}
                add("required-if", [key, *required], bad, good, condition=value, conditionId=str(value).lower(),
                    **({"any": True} if mode and mode[0] else {}))

        for key, spec in sorted(fields.items()):
            child = (*scope, key)
            name = local_key(module, child)
            if spec.get("type") == "list" and spec.get("elements") == "dict" and name in examples:
                item = examples[name]
                base = without_conflicts(seed, key)
                add("list-dict", [key], {**base, key: [item, "not-a-mapping"]}, {**base, key: [item]})
            if not spec.get("options"):
                continue
            def parent(values):
                entry = [*sibling_items.get(name, []), values] if spec.get("type") == "list" else values
                return wrap({**seed, key: entry})
            inspect(spec["options"], spec, child, parent)

    inspect(options, {key: getattr(validator, "_" + key) for key in platform["GROUPS"]}, (), lambda args: args)
    return {"options": normalized(options), "rules": rules}

def write_json(file, value):
    file.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n", encoding="utf8")

native = validators()
if "--write" in sys.argv:
    write_json(catalog, {module: generate(module, validator) for module, validator in sorted(native.items())})

fixtures = json.loads(catalog.read_text(encoding="utf8"))
if fixtures.keys() != native.keys():
    raise ValueError("Missing fixture for a pinned module")
proofs = {}
for module, spec in fixtures.items():
    validator = native[module]
    if spec["options"] != normalized(validator.argument_spec) or not spec["rules"]:
        raise ValueError("Unexpected catalog for " + module)
    for rule in spec["rules"]:
        identity = "/".join([module, rule["kind"], *rule.get("scope", []), *rule["keys"],
                             *([rule["conditionId"]] if "conditionId" in rule else [])])
        bad = rejected(validator, rule)
        good = validator.validate(deepcopy(rule["after"])).error_messages
        if identity in proofs or not bad or good or rule["before"] == rule["after"]:
            raise ValueError((identity, bad, good))
        proofs[identity] = {"before": rule["before"], "after": rule["after"], "errors": bad}
inputs = json.loads(Path("scripts/diagnostics/ansible-nested-inputs.json").read_text(encoding="utf8"))
hashes = {file: hashlib.sha256(Path(file).read_bytes()).hexdigest() for file in inputs}
record = {"mode": "ArgumentSpecValidator", "version": "2.20.0", "wheel": sources["CORE"][1],
          "sources": {name: sources["COLLECTIONS"][name][1] for name in platform["SHARED"]},
          "hashes": hashes, "verified": proofs}
destination = Path(".sreda/diagnostic-audit/ansible-nested-python.json")
destination.parent.mkdir(parents=True, exist_ok=True)
temporary = destination.with_suffix(".tmp")
write_json(temporary, record)
temporary.replace(destination)
print(f"{len(proofs)} rejected/corrected pairs in {len(fixtures)} Docker and Kubernetes modules")
