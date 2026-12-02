"""Resolve literal upstream argument declarations; never import a collection module."""
import ast
from copy import deepcopy
import json
from pathlib import Path
import runpy
import sys

sources=runpy.run_path("scripts/diagnostics/ansible-platform-sources.py")
sys.path.insert(0, str(sources["core_path"]().resolve()))
from ansible.module_utils.common.arg_spec import ArgumentSpecValidator
from ansible.module_utils.common.parameters import env_fallback

GROUPS=("mutually_exclusive","required_together","required_one_of","required_if","required_by")
SHARED={
    "kubernetes.core":("args_common.py","helm_args_common.py"),
    "community.docker":("_util.py","_compose_v2.py"),
}

class Unsupported(ValueError):
    pass

def kws(keywords,env,depth):
    result={}
    for part in keywords:
        value=literal(part.value,env,depth)
        if part.arg is None:
            result.update(value)
        else:
            result[part.arg]=value
    return result

def generator(function,args,kw,env,depth):
    signature=function.args
    if signature.vararg or signature.kwarg or signature.posonlyargs or signature.kwonlyargs or depth>12:
        raise Unsupported(function.name)
    names=[node.arg for node in signature.args]
    values={name:literal(default,env,depth) for name,default in zip(names[len(names)-len(signature.defaults):],signature.defaults)}
    values.update(zip(names,args))
    values.update(kw)
    if set(values)!=set(names):
        raise Unsupported(function.name)
    return statements(function.body,{**env,**values},depth)

def literal(node,env,depth=0):
    if isinstance(node,ast.Constant):
        return node.value
    if isinstance(node,ast.Name):
        return env[node.id]
    if isinstance(node,ast.Subscript):
        return literal(node.value,env,depth)[literal(node.slice,env,depth)]
    if isinstance(node,(ast.Tuple,ast.List)):
        return [literal(item,env,depth) for item in node.elts]
    if isinstance(node,ast.Dict):
        result={}
        for key,value in zip(node.keys,node.values):
            value=literal(value,env,depth)
            if key is None: result.update(value)
            else: result[literal(key,env,depth)]=value
        return result
    if isinstance(node,ast.UnaryOp) and isinstance(node.op,ast.USub):
        return -literal(node.operand,env,depth)
    if isinstance(node,ast.BinOp) and isinstance(node.op,ast.Add):
        return literal(node.left,env,depth)+literal(node.right,env,depth)
    if isinstance(node,ast.Call):
        name=ast.unparse(node.func)
        args=[literal(item,env,depth) for item in node.args]
        kw=kws(node.keywords,env,depth)
        if name=="dict": return dict(*args,**kw)
        if name=="list" and len(args)<=1 and not kw: return list(*args)
        if name=="copy.deepcopy" and len(args)==1 and not kw: return deepcopy(args[0])
        if isinstance(node.func,ast.Attribute):
            target=literal(node.func.value,env,depth)
            if isinstance(target,dict) and node.func.attr in ("update","setdefault","pop","get","keys"):
                return getattr(target,node.func.attr)(*args,**kw)
            if isinstance(target,list) and node.func.attr in ("extend","append"):
                return getattr(target,node.func.attr)(*args,**kw)
        if isinstance(env.get(name),ast.FunctionDef):
            return generator(env[name],args,kw,env,depth+1)
    raise Unsupported(ast.unparse(node)[:110])

def statements(body,env,depth=0,stop=None):
    for node in body:
        if stop is not None and node.lineno>=stop: break
        try:
            if isinstance(node,ast.FunctionDef):
                env[node.name]=node
            elif isinstance(node,ast.Return):
                return literal(node.value,env,depth)
            elif isinstance(node,(ast.Assign,ast.AnnAssign)) and node.value:
                targets=node.targets if isinstance(node,ast.Assign) else [node.target]
                value=literal(node.value,env,depth)
                for target in targets:
                    if isinstance(target,ast.Name): env[target.id]=value
                    elif isinstance(target,ast.Subscript):
                        literal(target.value,env,depth)[literal(target.slice,env,depth)]=value
            elif isinstance(node,ast.Expr) and isinstance(node.value,ast.Call):
                literal(node.value,env,depth)
        except (KeyError,TypeError,ValueError,AttributeError):
            if isinstance(node,ast.Return): raise
            if isinstance(node,ast.Assign):
                for target in node.targets:
                    if isinstance(target,ast.Name): env.pop(target.id,None)

def list_dict_str(value):
    if isinstance(value,(list,dict,str)):
        return value
    raise TypeError("expected list, dict, or string")

def specs(collection,names,read):
    common={"env_fallback":env_fallback}
    for source in SHARED[collection]:
        statements(ast.parse(read("plugins/module_utils/"+source)).body,common)
        if source=="args_common.py":
            # This upstream converter accepts these literal types without coercion.
            common["list_dict_str"]=list_dict_str
            statements(ast.parse(read("plugins/module_utils/"+source)).body,common)
            common["RESOURCE_ARG_SPEC"]["resource_definition"]["type"]=list_dict_str
    cli_args={}
    if collection=="community.docker":
        cli_env=deepcopy(common)
        statements(ast.parse(read("plugins/module_utils/_common_cli.py")).body,cli_env)
        cli_args=cli_env["DOCKER_COMMON_ARGS"]
    for path in sorted(names):
        if not path.startswith("plugins/modules/") or not path.endswith(".py") or Path(path).stem.startswith("_"):
            continue
        name=collection+"."+Path(path).stem
        try:
            tree=ast.parse(read(path))
            calls=[node for node in ast.walk(tree) if isinstance(node,ast.Call)
                and any(kw.arg=="argument_spec" for kw in node.keywords)]
            call,=calls
            env=deepcopy(common)
            statements(tree.body,env)
            for function in tree.body:
                if isinstance(function,ast.FunctionDef) and function.lineno<call.lineno<=function.end_lineno:
                    statements(function.body,env,stop=call.lineno)
            selected=[kw for kw in call.keywords if kw.arg in (None,"argument_spec",*GROUPS)]
            config=kws(selected,env,0)
            options=config["argument_spec"]
            if collection=="community.docker" and ast.unparse(call.func)!="AnsibleModule":
                inherited=cli_args if ast.unparse(call.func)=="AnsibleModuleDockerClient" else env["DOCKER_COMMON_ARGS"]
                options={**inherited,**options}
                config["mutually_exclusive"]=env["DOCKER_MUTUALLY_EXCLUSIVE"]+config.get("mutually_exclusive",[])
                config["required_together"]=env["DOCKER_REQUIRED_TOGETHER"]+config.get("required_together",[])
            yield name,ArgumentSpecValidator(options,**{key:config[key] for key in GROUPS if key in config})
        except (KeyError,ValueError,TypeError,AttributeError) as error:
            print("Skipped",name,str(error)[:125],file=sys.stderr)

if __name__=="__main__":
    inventory={}
    for collection in SHARED:
        with sources["collection"](collection) as (names,read):
            for name,spec in specs(collection,names,read):
                inventory[name]={"options":spec.argument_spec,
                    "groups":{key:getattr(spec,"_"+key) for key in GROUPS}}
    Path(".sreda/ansible-platform-inventory.json").write_text(
        json.dumps(inventory,ensure_ascii=False,indent=2,default=lambda item:item.__name__ if callable(item) else str(item)),encoding="utf8")
    print(f"{len(inventory)} literal Docker and Kubernetes argument specs")
