"""Build classroom ZIPs from dist and verified official Node.js binaries."""
import argparse
from hashlib import sha256
from pathlib import Path
from shutil import copyfileobj
from subprocess import check_output
from tempfile import NamedTemporaryFile
from urllib.request import urlopen
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo
import os
import platform
import tarfile

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "deliverables/portable"
CACHE = Path(os.environ.get("NODE_DIST_DIR", ROOT / ".qa/node-dist"))
VERSION = "24.24.0"
# https://nodejs.org/dist/v24.24.0/SHASUMS256.txt
DIGESTS = {
    "win-x64": "97cde0e6f2bfc44422cdb37ea507ca06f257b8bd70852ee532d44684e46561fc",
    "darwin-arm64": "a729e07b7a04780eaf657544ab0a6d6c25a64a06f835cbc4caf50d9fe4126e14",
    "darwin-x64": "584e8ea7a28ae61bd74d550c23883026b6febf7c0def35588a0ff62128875272",
    "linux-x64": "dde10a3a9dc4b3a942ecd0aef322dd9ed3ad869eebe7988cfba8101efd6ea937",
}
EXT = {"win": "cmd", "darwin": "command", "linux": "sh"}


def native_target():
    system = {"Windows": "win", "Darwin": "darwin", "Linux": "linux"}[platform.system()]
    machine = platform.machine().lower()
    arch = {"amd64": "x64", "x86_64": "x64", "aarch64": "arm64"}.get(machine, machine)
    return f"{system}-{arch}"


def node_files(target):
    windows = target.startswith("win-")
    prefix = f"node-v{VERSION}-{target}"
    archive = CACHE / (prefix + (".zip" if windows else ".tar.gz"))
    if not archive.exists():
        CACHE.mkdir(parents=True, exist_ok=True)
        url = f"https://nodejs.org/dist/v{VERSION}/{archive.name}"
        print("Downloading", url, flush=True)
        with NamedTemporaryFile(dir=CACHE, delete=False) as stream:
            temp = Path(stream.name)
        try:
            with urlopen(url, timeout=90) as response, temp.open("wb") as stream:
                copyfileobj(response, stream)
            if sha256(temp.read_bytes()).hexdigest() != DIGESTS[target]:
                raise SystemExit(f"Node.js SHA-256 校验不符 {url}")
            temp.replace(archive)
        finally:
            temp.unlink(missing_ok=True)
    elif sha256(archive.read_bytes()).hexdigest() != DIGESTS[target]:
        raise SystemExit(f"Node.js SHA-256 校验不符，请重新下载 {archive}")
    # Only these two members enter the release. No extraction of archive paths.
    if windows:
        with ZipFile(archive) as z:
            return z.read(prefix + "/node.exe"), z.read(prefix + "/LICENSE")
    with tarfile.open(archive, "r:gz") as tar:
        return tar.extractfile(prefix + "/bin/node").read(), tar.extractfile(prefix + "/LICENSE").read()


def write_file(z, name, data, executable=False):
    info = ZipInfo("ArgumentLearning/" + name, (2026, 1, 1, 0, 0, 0))
    info.create_system = 3
    info.external_attr = (0o100755 if executable else 0o100644) << 16
    z.writestr(info, data, compress_type=ZIP_DEFLATED, compresslevel=5)


def build(target):
    if target not in DIGESTS:
        raise SystemExit(f"不支持的平台 {target}，可用 --target 指定发行包。")
    binary, license_text = node_files(target)
    ext = EXT[target.split("-")[0]]
    shell = "cmd" if ext == "cmd" else "sh"
    # Explicit entrypoints and Git-tracked shared modules only. Never copy a home
    # directory, development dependencies, SQLite files or course working drafts.
    js = check_output(["git", "ls-files", "-z", "server/*.js", "src/*.js"], cwd=ROOT)
    files = {name for name in js.decode().split("\0") if name}
    files.update({"package.json", "server/demoData.js", "server/samples/catalog.json",
                  "tools/serve.cjs", "tools/launch." + shell,
                  "启动原型." + ext, "课堂演示." + ext, "dist/index.html"})
    files.update(p.relative_to(ROOT).as_posix() for p in (ROOT / "dist").rglob("*") if p.is_file())
    out = OUTPUT / f"ArgumentLearning-{target}.zip"
    OUTPUT.mkdir(parents=True, exist_ok=True)
    with NamedTemporaryFile(dir=OUTPUT, delete=False) as f:
        temp = Path(f.name)
    try:
        with ZipFile(temp, "w") as z:
            for name in sorted(files):
                path = ROOT / name
                if path.is_symlink() or ".sqlite" in path.name or path.name.startswith(".env"):
                    raise SystemExit(f"请检查不应发布的文件 {name}")
                write_file(z, name, path.read_bytes(), name.endswith((".command", ".sh")))
            write_file(z, "runtime/node.exe" if ext == "cmd" else "runtime/node", binary, True)
            write_file(z, "runtime/LICENSE", license_text)
            guide = (ROOT / "tools/portable-guide.txt").read_text(encoding="utf-8")
            write_file(z, "使用说明.txt", guide.replace("{ext}", ext).encode("utf-8-sig"))
        with ZipFile(temp) as z:
            bad = z.testzip()
            if bad:
                raise SystemExit(f"ZIP 校验失败 {bad}")
        temp.replace(out)
        print(f"{out.name} ({out.stat().st_size / 2**20:.1f} MiB)")
    finally:
        temp.unlink(missing_ok=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--target", choices=[*DIGESTS, "all"], default=native_target())
    choice = parser.parse_args().target
    for item in DIGESTS if choice == "all" else [choice]:
        build(item)
