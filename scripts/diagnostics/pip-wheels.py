"""Make reproducible local packages for the pip restore checks."""
import base64
import csv
import hashlib
import io
import sys
from pathlib import Path
from zipfile import ZipFile, ZipInfo


def wheel(folder, name, version, metadata=(), tag="py3-none-any"):
    module = name.replace("-", "_")
    info = f"{module}-{version}.dist-info"
    fields = ["Metadata-Version: 2.2", f"Name: {name}", f"Version: {version}", *metadata, ""]
    contents = {
        module + "/__init__.py": f'def installed_version():\n    return "{version}"\n',
        info + "/METADATA": "\n".join(fields) + "\n",
        info + "/WHEEL": f"Wheel-Version: 1.0\nGenerator: sreda-audit\nRoot-Is-Purelib: true\nTag: {tag}\n",
    }
    record = io.StringIO(newline="")
    writer = csv.writer(record, lineterminator="\n")
    for member, body in contents.items():
        raw = body.encode()
        digest = base64.urlsafe_b64encode(hashlib.sha256(raw).digest()).decode().rstrip("=")
        writer.writerow([member, "sha256=" + digest, len(raw)])
    writer.writerow([info + "/RECORD", "", ""])
    contents[info + "/RECORD"] = record.getvalue()
    with ZipFile(folder / f"{module}-{version}-{tag}.whl", "w") as archive:
        for member, body in contents.items():
            archive.writestr(ZipInfo(member), body.encode())


if __name__ == "__main__":
    target = Path(sys.argv[1])
    target.mkdir(exist_ok=True, parents=True)
    wheel(target, "sreda-demo", "1.0", ["Provides-Extra: cli", "Provides-Extra: web"])
    wheel(target, "sreda-demo", "2.0", ["Provides-Extra: cli", "Provides-Extra: web"])
    wheel(target, "sreda-future", "1.0", ["Requires-Python: >=99"])
    wheel(target, "sreda-parent", "1.0", ["Requires-Dist: sreda-demo==2.0"])
