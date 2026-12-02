"""Read pinned Ansible platform collection sources for the local validators."""
import hashlib
from pathlib import Path
import tarfile
import zipfile
from contextlib import contextmanager

COLLECTIONS = {
    "community.docker": ("community-docker-5.4.0.tar.gz", "098e671822180a4170af061eca281df431e0747c7d66450bc75e9adb727abe19"),
    "kubernetes.core": ("kubernetes-core-6.6.0.tar.gz", "46915a47dc933469dcd44cbb4e722203876ff7777d2a9b3e81c93060c662ce49"),
    "ansible.windows": ("ansible-windows-3.9.2.tar.gz", "d1452eb1fa6b55ec75a81be32daa08e9ab0d5086dc3ad5ec8687e3a80b366422"),
}
CORE = ("ansible_core-2.20.0-py3-none-any.whl", "665f9e46401509f1f799b0fc624ce162127765885d61607c5e31a0f77652d7b6")
ROOT = Path(".sreda/diagnostic-sources")

def verified(directory, source):
    name,digest = source
    path = directory/name
    if hashlib.sha256(path.read_bytes()).hexdigest() != digest:
        raise ValueError("Unexpected digest for " + name)
    return path

def core_path():
    return verified(ROOT/"ansible-core",CORE)

@contextmanager
def collection(name):
    with tarfile.open(verified(ROOT/"ansible-collections",COLLECTIONS[name])) as archive:
        def read(member):
            entry = archive.getmember(member)
            if not entry.isfile():
                raise ValueError("Source is not a regular file: " + member)
            with archive.extractfile(entry) as stream:
                return stream.read()
        yield {member.name for member in archive.getmembers() if member.isfile()},read

if __name__ == "__main__":
    destination=Path(".sreda/ansible-windows-specs")
    destination.mkdir(parents=True,exist_ok=True)
    with zipfile.ZipFile(core_path()) as archive:
        (destination/"Ansible.Basic.cs").write_bytes(archive.read("ansible/module_utils/csharp/Ansible.Basic.cs"))
    with collection("ansible.windows") as (names,read):
        for name in names:
            path=Path(name)
            if name.startswith("plugins/modules/") and path.suffix==".ps1":
                (destination/path.name).write_bytes(read(name))
