"""Validate Sreda's literal module-argument examples using the pinned upstream validator."""
import ast
import hashlib
import json
from pathlib import Path
import sys
import zipfile
from copy import deepcopy

revision = "2.20.0"
expected = "665f9e46401509f1f799b0fc624ce162127765885d61607c5e31a0f77652d7b6"
wheel = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(
    ".sreda/diagnostic-sources/ansible-core/ansible_core-2.20.0-py3-none-any.whl")
sha = lambda p: hashlib.sha256(Path(p).read_bytes()).hexdigest()
if sha(wheel) != expected:
    raise ValueError("Unexpected ansible-core wheel digest")
sys.path.insert(0, str(wheel.resolve()))
from ansible.module_utils.common.arg_spec import ArgumentSpecValidator
from ansible.module_utils.common.parameters import env_fallback

def literal(node, env):
    if isinstance(node, ast.Constant):
        return node.value
    if isinstance(node, ast.Name) and node.id in env:
        return deepcopy(env[node.id])
    if isinstance(node, ast.Subscript):
        return literal(node.value,env)[literal(node.slice,env)]
    if isinstance(node, ast.BinOp) and isinstance(node.op,ast.Mult):
        a,b = literal(node.left,env),literal(node.right,env)
        if isinstance(a,int) and isinstance(b,int): return a*b
    if isinstance(node,ast.Call) and not node.keywords:
        if isinstance(node.func,ast.Name) and node.func.id=="list" and len(node.args)==1:
            return list(literal(node.args[0],env))
        if isinstance(node.func,ast.Attribute) and node.func.attr=="keys" and not node.args:
            return list(literal(node.func.value,env))
        if isinstance(node.func,ast.Name) and node.func.id in {"get_argument_spec","url_argument_spec","url_redirect_argument_spec"} and not node.args:
            return deepcopy(env[node.func.id])
    if isinstance(node, (ast.Tuple, ast.List)):
        return [literal(x, env) for x in node.elts]
    if isinstance(node, ast.Dict) and all(k is not None for k in node.keys):
        return {literal(k,env):literal(v,env) for k,v in zip(node.keys,node.values)}
    if isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and node.func.id == "dict" and not node.args and all(k.arg for k in node.keywords):
        return {k.arg:literal(k.value,env) for k in node.keywords}
    raise ValueError(ast.unparse(node)[:80])

def local_constants(statements,env,stop=None):
    for statement in statements:
        if stop is not None and statement.lineno >= stop: break
        if isinstance(statement,ast.FunctionDef) and statement.name in {"get_argument_spec","url_argument_spec","url_redirect_argument_spec"}:
            simple=[n for n in statement.body if isinstance(n,ast.Return)]
            if len(simple)==1:
                try: env[statement.name]=literal(simple[0].value,env)
                except (KeyError,ValueError,TypeError): pass
        if isinstance(statement,ast.Assign) and len(statement.targets)==1:
            target=statement.targets[0]
            try:
                val=literal(statement.value,env)
                if isinstance(target,ast.Name): env[target.id]=val
                if isinstance(target,ast.Subscript):
                    keys=[]
                    while isinstance(target,ast.Subscript):
                        keys.append(literal(target.slice,env));target=target.value
                    if isinstance(target,ast.Name):
                        dest=env[target.id]
                        for k in reversed(keys[1:]):dest=dest[k]
                        dest[keys[0]]=val
            except (KeyError,ValueError,TypeError):
                if isinstance(target,ast.Name):env.pop(target.id,None)
        if isinstance(statement,ast.Expr) and isinstance(statement.value,ast.Call):
            c=statement.value
            if isinstance(c.func,ast.Attribute) and c.func.attr=="update":
                target=c.func.value
                keys=[]
                try:
                    while isinstance(target,ast.Subscript):
                        keys.append(literal(target.slice,env))
                        target=target.value
                    if not isinstance(target,ast.Name) or target.id not in env: continue
                    additions={}
                    for arg in c.args: additions.update(literal(arg,env))
                    additions.update({p.arg:literal(p.value,env) for p in c.keywords})
                    destination=env[target.id]
                    for key in reversed(keys): destination=destination[key]
                    destination.update(additions)
                except (TypeError,ValueError,KeyError):
                    if isinstance(target,ast.Name): env.pop(target.id,None)

def validator(archive, module):
    return validator_for_source(archive,archive.read(f"ansible/modules/{module}.py"))

def validator_for_source(archive, source):
    tree = ast.parse(source)
    call, = [n for n in ast.walk(tree) if isinstance(n, ast.Call) and
             isinstance(n.func, ast.Name) and n.func.id == "AnsibleModule"]
    env = {}
    local_constants(ast.parse(archive.read("ansible/module_utils/urls.py")).body, env)
    if any(isinstance(k.value,ast.Name) and k.value.id=="yumdnf_argument_spec" for k in call.keywords):
        local_constants(ast.parse(archive.read("ansible/module_utils/yumdnf.py")).body,env)
    local_constants(tree.body, env)
    for function in tree.body:
        if isinstance(function, ast.FunctionDef) and function.lineno < call.lineno <= function.end_lineno:
            local_constants(function.body, env, call.lineno)
    groups = ("mutually_exclusive", "required_together", "required_one_of", "required_if", "required_by")
    keywords = {}
    for keyword in call.keywords:
        if keyword.arg is None:
            keywords.update(literal(keyword.value,env))
        elif keyword.arg in (*groups,"argument_spec","add_file_common_args"):
            keywords[keyword.arg]=literal(keyword.value,env)
    options = keywords["argument_spec"]
    if keywords.get("add_file_common_args"):
        common = {"env_fallback": env_fallback}
        local_constants(ast.parse(archive.read("ansible/module_utils/basic.py")).body, common)
        options = {**common["FILE_COMMON_ARGUMENTS"], **options}
    return ArgumentSpecValidator(options, **{k: keywords[k] for k in groups if k in keywords})

if __name__ == "__main__":
    read = lambda p: json.loads(Path(p).read_text(encoding="utf-8"))
    fixtures = read("scripts/diagnostics/ansible-cases.json")
    verified = {}
    with zipfile.ZipFile(wheel) as archive:
        validators = {name: validator(archive, name) for name in {i.split("/")[0] for i in fixtures}}
        for case, pair in fixtures.items():
            name, kind, key, *_ = case.split("/")
            # Ansible's action plugin passes this controller-provided private argument.
            implicit = {"_async_dir": "/tmp/async"} if name == "async_status" else {}
            check = validators[name].validate
            before = check({**implicit, **deepcopy(pair["before"])}).error_messages
            after = check({**implicit, **deepcopy(pair["after"])}).error_messages
            if not before or after or pair["before"] == pair["after"]:
                raise ValueError((case, before, after))
            verified[case] = {**pair, "errors": before}
    files = read("scripts/diagnostics/ansible-inputs.json")
    result = {"version": revision, "wheel": expected, "inputs": {p: sha(p) for p in files}, "verified": verified}
    output = Path(".sreda/diagnostic-audit/ansible-native.json")
    output.parent.mkdir(parents=True, exist_ok=True)
    temp = output.with_suffix(".tmp")
    temp.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    temp.replace(output)
    print(f"{len(verified)} rejected/corrected pairs across {len(validators)} builtin modules on ansible-core {revision}")
