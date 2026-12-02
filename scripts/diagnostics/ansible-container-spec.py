"""Derive the Docker API engine's Ansible spec from its pinned declarations."""
import ast
from copy import deepcopy
import runpy

platform=runpy.run_path("scripts/diagnostics/ansible-platform-specs.py")
literal=platform["literal"]
GROUPS=platform["GROUPS"]

def find_args(tree, function):
    matches=[node for node in ast.walk(tree) if isinstance(node,ast.Call) and ast.unparse(node.func)==function]
    call,=matches
    return {kw.arg:kw.value for kw in call.keywords}

def container_validator(read):
    utils="plugins/module_utils/"
    util={"env_fallback":platform["env_fallback"]}
    platform["statements"](ast.parse(read(utils+"_util.py")).body,util)
    base=ast.parse(read(utils+"_module_container/base.py"))
    engine=ast.parse(read(utils+"_module_container/docker_api.py"))
    module=ast.parse(read(utils+"_module_container/module.py"))
    selected=find_args(module,"engine_driver.setup")
    metadata={key:literal(value,{}) for key,value in selected.items()}
    options=metadata.pop("argument_spec")
    active={call.func.value.id for stmt in engine.body if isinstance(stmt,ast.Expr)
            for call in [stmt.value] if isinstance(call,ast.Call) and isinstance(call.func,ast.Attribute)
            and call.func.attr=="add_engine" and isinstance(call.func.value,ast.Name) and call.args
            and isinstance(call.args[0],ast.Constant) and call.args[0].value=="docker_api"}
    declarations={}
    order=[]
    for statement in base.body:
        if not isinstance(statement,ast.Assign) or len(statement.targets)!=1 or not isinstance(statement.targets[0],ast.Name):
            continue
        name=statement.targets[0].id
        if name=="OPTIONS":
            order=[node.id for node in statement.value.elts]
        elif name in active:
            declarations[name]=statement.value
    if not order or set(order)!=active or set(declarations)!=active:
        raise ValueError("Docker engine options no longer match the pinned declarations")
    for name in order:
        current=declarations[name]
        chain=[]
        while isinstance(current,ast.Call) and isinstance(current.func,ast.Attribute) and current.func.attr=="add_option":
            chain.append(current)
            current=current.func.value
        if ast.unparse(current.func)!="OptionGroup":
            raise ValueError("Unexpected Docker option group: "+name)
        for keyword in current.keywords:
            if keyword.arg not in {"ansible_"+key for key in GROUPS}:continue
            key=keyword.arg.removeprefix("ansible_")
            item=literal(keyword.value,{})
            if key=="required_by":metadata.setdefault(key,{}).update(item)
            else:metadata.setdefault(key,[]).extend(item)
        for option in reversed(chain):
            name=literal(option.args[0],{})
            fields={item.arg:literal(item.value,{}) for item in option.keywords if item.arg in (
                "value_type","ansible_type","elements","ansible_elements","ansible_suboptions",
                "ansible_choices","ansible_aliases","not_an_ansible_option")}
            if fields.get("not_an_ansible_option"):continue
            chosen=fields.get("ansible_type") or fields["value_type"]
            result={"type":"list" if chosen=="set" else chosen}
            if result["type"]=="list":
                element=fields.get("ansible_elements") or fields["elements"]
                result["elements"]="list" if element=="set" else element
            for key,field in [("options","ansible_suboptions"),("choices","ansible_choices"),("aliases","ansible_aliases")]:
                if fields.get(field) is not None:result[key]=fields[field]
            options[name]=result
    for key in ("mutually_exclusive","required_together"):
        metadata[key]=deepcopy(util["DOCKER_"+key.upper()])+metadata.get(key,[])
    return platform["ArgumentSpecValidator"]({**util["DOCKER_COMMON_ARGS"],**options},**metadata)
