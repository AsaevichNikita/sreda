"""Check IDE fixtures against the pinned Docker collection's preprocessing code."""
import ast
from copy import deepcopy
from datetime import timedelta
from pathlib import Path
import json
import hashlib
import os
import re
import runpy
import sys

docker=runpy.run_path("scripts/diagnostics/ansible-container-spec.py")
from ansible.module_utils.common.text.converters import to_text
from ansible.module_utils.common.text.formatters import human_to_bytes

environment={"os":os,"re":re,"timedelta":timedelta,"to_text":to_text,"human_to_bytes":human_to_bytes}
utilities={"normalize_healthcheck","convert_duration_to_nanosecond","clean_dict_booleans_for_docker_api","omit_none_from_dict"}
methods={"_preprocess_mounts","_parse_port_range","_is_volume_permissions","_split_colon_ipv6","_preprocess_ports","_preprocess_env","_preprocess_healthcheck","_preprocess_log"}
constants={"_DEFAULT_IP_REPLACEMENT_STRING","_MOUNT_OPTION_TYPES"}
def functions(read,filename,wanted,constant_names):
    source=ast.parse(read(filename),filename)
    selected=[n for n in source.body if isinstance(n,ast.FunctionDef) and n.name in wanted and not n.decorator_list or
              isinstance(n,ast.Assign) and isinstance(n.targets[0],ast.Name) and n.targets[0].id in constant_names]
    selected=[ast.ImportFrom(module="__future__",names=[ast.alias(name="annotations")],level=0),*selected]
    exec(compile(ast.fix_missing_locations(ast.Module(selected,[])),filename,"exec"),environment)

with docker["platform"]["sources"]["collection"]("community.docker") as (_,read):
    validator=docker["container_validator"](read)
    functions(read,"plugins/module_utils/_util.py",utilities,set())
    functions(read,"plugins/module_utils/_module_container/base.py",methods,constants)

class Rejected(ValueError):
    pass

class RecordedWarning(ValueError):
    pass

class Recorder:
    def fail_json(self,msg,**kwargs):
        raise Rejected(msg)
    def warn(self,msg):
        raise RecordedWarning(msg)

pairs=[]
def add(code,phase,before,after,expected,*,parameter=None,keyboard=False):
    pairs.append((code,phase,before,after,expected,parameter,keyboard))

sample_values={
 "create_mountpoint": True,"labels":{"purpose":"demo"},"no_copy":True,"non_recursive":True,"propagation":"rshared",
 "read_only_force_recursive":True,"read_only_non_recursive":True,"subpath":"config","tmpfs_size":"10m","tmpfs_mode":"0700",
 "tmpfs_options":[{"mode":"0700"}],"volume_driver":"local","volume_options":{"device":"tmpfs"},
}
for option,allowed in environment["_MOUNT_OPTION_TYPES"].items():
    fields={"target":"/opt/demo",option:sample_values[option]}
    bad_type="volume" if allowed[0]!="volume" else "tmpfs"
    bad={**fields,"type":bad_type}
    good={**fields,"type":allowed[0]}
    if allowed[0]=="bind":
        good["source"]="/srv/demo"
    keyboard=not isinstance(sample_values[option],(list,dict))
    if keyboard:
        good={key:value for key,value in bad.items() if key!=option}
    add("mount-option-"+option,"mounts",{"mounts":[bad]},{"mounts":[good]},option+" cannot be specified",
        parameter="mounts/"+option,keyboard=keyboard)
tmpfs={"target":"/tmp/data","type":"tmpfs"}
mount={"target":"/opt/demo","source":"/srv/demo","type":"bind"}
add("mount-source","mounts",{"mounts":[{"target":"/opt/demo","type":"bind"}]},{"mounts":[mount]},"source must be specified",parameter="mounts/source")
add("mount-target-duplicate","mounts",{"mounts":[mount,{**mount,"source":"/srv/backup"}]},
    {"mounts":[mount,{**mount,"target":"/opt/backup","source":"/srv/backup"}]},"appears twice",parameter="mounts/target")
add("mount-target-legacy-duplicate","mounts",{"mounts":[mount],"volumes":["/srv/backup:/opt/demo:ro"]},
    {"mounts":[mount],"volumes":["/srv/backup:/opt/backup:ro"]},"appears both",parameter="mounts/target")
add("volume-target-duplicate","mounts",{"volumes":["/srv/demo:/opt/demo:ro","/srv/backup:/opt/demo:ro"]},
    {"volumes":["/srv/demo:/opt/demo:ro","/srv/backup:/opt/backup:ro"]},"appears twice",parameter="volumes")
add("mount-tmpfs-size","mounts",{"mounts":[{**tmpfs,"tmpfs_size":"several"}]},
    {"mounts":[{**tmpfs,"tmpfs_size":"10m"}]},"Failed to convert tmpfs_size",parameter="mounts/tmpfs_size")
add("mount-tmpfs-mode","mounts",{"mounts":[{**tmpfs,"tmpfs_mode":"rwx------"}]},
    {"mounts":[{**tmpfs,"tmpfs_mode":"0700"}]},"not an octal string",parameter="mounts/tmpfs_mode",keyboard=True)
add("mount-tmpfs-count","mounts",{"mounts":[{**tmpfs,"tmpfs_options":[{"mode":"0700","uid":"103"}]}]},
    {"mounts":[{**tmpfs,"tmpfs_options":[{"mode":"0700"},{"uid":"103"}]}]},"one-element dictionary",parameter="mounts/tmpfs_options")
add("mount-tmpfs-key","mounts",{"mounts":[{**tmpfs,"tmpfs_options":[{0:"0700"}]}]},
    {"mounts":[{**tmpfs,"tmpfs_options":[{"mode":"0700"}]}]},"must be a string",parameter="mounts/tmpfs_options")
add("mount-tmpfs-value","mounts",{"mounts":[{**tmpfs,"tmpfs_options":[{"nr_inodes":128}]}]},
    {"mounts":[{**tmpfs,"tmpfs_options":[{"nr_inodes":"128"}]}]},"must be a string or null",parameter="mounts/tmpfs_options",keyboard=True)
add("volume-mode","mounts",{"volumes":["/var/log:/data:ro,rprivat","/var/cache:/cache:rw"]},
    {"volumes":["/var/log:/data:ro,rprivate","/var/cache:/cache:rw"]},"invalid volumes mode",parameter="volumes",keyboard=True)

for code,bad,good,reason in [
 ("publish-all","all","8080:80","no longer allowed"),
 ("publish-addr","localhost:8080:80","127.0.0.1:8080:80","must be IPv4 or IPv6 addresses"),
 ("publish-bracket","[::1:8080:80","[::1]:8080:80","Cannot find closing"),
 ("publish-parts","::1:8080:80","[::1]:8080:80","expected 1 to 3"),
 ("publish-target","8080:http","8080:80","Invalid port:"),
 ("publish-target-range","8000-8001:81-80","8000-8001:80-81","Invalid port range"),
 ("publish-source-range","bad:80-81","8000-8001:80-81","Invalid port:"),
]:
    after={"publish_all_ports":True} if code=="publish-all" else {"published_ports":[good]}
    add(code,"ports",{"published_ports":[bad]},after,reason,parameter="published_ports",
        keyboard=code in {"publish-addr","publish-parts","publish-target-range"})
for code,bad,good,reason in [
 ("expose-scalar","http","80","Cannot parse port "),
 ("expose-range","81-80","80-81","Cannot parse port range"),
]:
    add(code,"ports",{"exposed_ports":[bad]},{"exposed_ports":[good]},reason,parameter="exposed_ports",keyboard=code=="expose-range")
add("publish-protocol","ports",{"published_ports":["8080:80/tcp/tcp"]},
    {"published_ports":["8080:80/tcp"]},"too many values",parameter="published_ports",keyboard=True)
add("env-string","env",{"env":{"DEBUG":False,"MODE":"qa"}},{"env":{"DEBUG":"false","MODE":"qa"}},"Non-string value",parameter="env",keyboard=True)
add("log-option-string","log",{"log_driver":"json-file","log_options":{"max-file":3}},
    {"log_driver":"json-file","log_options":{"max-file":"3"}},"Non-string value",parameter="log_options",keyboard=True)
for key in ("interval","timeout","start_period","start_interval"):
    add("health-duration-"+key,"healthcheck",{"healthcheck":{"test":["CMD","true"],key:"10 seconds"}},
        {"healthcheck":{"test":["CMD","true"],key:"10s"}},"Invalid time duration",parameter="healthcheck/"+key,keyboard=True)

confirmed,cases={},{}
for code,phase,before,after,expected,parameter,keyboard in pairs:
    def validate(args):
        result=validator.validate({"name":"demo","image":"nginx:alpine",**deepcopy(args)})
        if result.error_messages:
            raise AssertionError(result.error_messages)
        values={key:result.validated_parameters[key] for key in args}
        return environment["_preprocess_"+phase](Recorder(),values)
    try:
        validate(before)
    except ValueError as exc:
        if expected not in str(exc):
            raise AssertionError((code,exc))
        validate(after)
        cases[code]={"parameter":parameter,"before":before,"after":after,"keyboard":keyboard}
        confirmed[code]={"phase":phase,"before":before,"after":after,"error":str(exc),"warning":isinstance(exc,RecordedWarning)}
    else:
        raise AssertionError("Upstream accepted the faulty example: "+code)

def write(file,data):
    file.write_text(json.dumps(data,ensure_ascii=False,indent=2)+"\n",encoding="utf8")

catalog=Path("src/shared/ansible-container-cases.json")
content={"mountOptions":environment["_MOUNT_OPTION_TYPES"],"cases":cases}
if "--write" in sys.argv:
    write(catalog,content)
if json.loads(catalog.read_text(encoding="utf8"))!=json.loads(json.dumps(content)):
    raise ValueError("Catalog differs from the tested cases. Regenerate it with --write.")
inputs=json.loads(Path("scripts/diagnostics/ansible-container-inputs.json").read_text(encoding="utf8"))
hashes={file:hashlib.sha256(Path(file).read_bytes()).hexdigest() for file in inputs}
sources=docker["platform"]["sources"]
destination=Path(".sreda/diagnostic-audit/ansible-container-native.json")
destination.parent.mkdir(parents=True,exist_ok=True)
temporary=destination.with_suffix(".tmp")
write(temporary,{"validator":"docker_container preprocess","collection":sources["COLLECTIONS"]["community.docker"][1],
                 "wheel":sources["CORE"][1],"verified":confirmed,"hashes":hashes})
temporary.replace(destination)
print(f"{len(confirmed)} preprocessing errors or warnings cleared in community.docker.docker_container")
