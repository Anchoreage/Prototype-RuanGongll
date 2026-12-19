"""Launch the unpacked distribution with an isolated home and no global Node.js."""
from contextlib import contextmanager
from pathlib import Path
from socket import socket
from subprocess import Popen, STDOUT, check_call, run
from tempfile import TemporaryDirectory
from time import monotonic, sleep
from urllib.request import Request, urlopen
from zipfile import ZipFile
import json
import os
import re
import sys

from package_portable import EXT, OUTPUT, native_target


def unpack(archive, dest):
    if sys.platform == "darwin":
        check_call(["ditto", "-x", "-k", archive, dest])
    elif os.name == "nt":
        with ZipFile(archive) as z:
            z.extractall(dest)
    else:
        check_call(["unzip", "-q", archive, "-d", dest])


def request(base, path, credentials=None, token=None):
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = "Bearer " + token
    payload = json.dumps(credentials).encode() if credentials else None
    with urlopen(Request(base + path, payload, headers), timeout=10) as response:
        return response.read()


@contextmanager
def launch(script, home, port):
    log = home / "service.log"
    windows = os.name == "nt"
    command = [os.environ["COMSPEC"], "/d", "/c", "call", str(script)] if windows else [str(script)]
    # The bundled runtime must work with only system commands in PATH.
    env = dict(os.environ, HOME=str(home), USERPROFILE=str(home), PORT=str(port), ARG_NO_BROWSER="1",
               CASE_DATA_DIR=str(home / "日常 数据"), NODE_PATH="", NODE_OPTIONS="")
    env["PATH"] = str(Path(os.environ["SystemRoot"]) / "System32") if windows else "/usr/bin:/bin"
    with log.open("wb") as output:
        child = Popen(command, cwd=home, env=env, stdout=output, stderr=STDOUT)
    try:
        deadline = monotonic() + 25
        while child.poll() is None and monotonic() < deadline:
            match = re.search(rb"http://127\.0\.0\.1:(\d+)/", log.read_bytes())
            if match:
                assert int(match[1]) != port, "未避开被占用的端口"
                yield match[0].decode()
                return
            sleep(.1)
        raise RuntimeError(log.read_text(encoding="utf-8", errors="replace"))
    finally:
        if child.poll() is None:
            if windows:
                run(["taskkill", "/PID", str(child.pid), "/T", "/F"], check=True)
            else:
                child.terminate()
        child.wait(timeout=10)


def check(root):
    target = native_target()
    ext = EXT[target.split("-")[0]]
    dest = root / "中文 路径"
    dest.mkdir()
    unpack(OUTPUT / f"ArgumentLearning-{target}.zip", dest)
    app = dest / "ArgumentLearning"
    assert (app / "runtime" / ("node.exe" if os.name == "nt" else "node")).is_file()
    assert not (app / "node_modules").exists()
    assert not list(app.rglob("*.sqlite*"))
    with socket() as busy:
        busy.bind(("127.0.0.1", 0))
        busy.listen()
        port = busy.getsockname()[1]
        with launch(app / ("启动原型." + ext), root, port) as url:
            assert json.loads(request(url, "api/status")) == {"initialized": False}
            index = request(url, "")
            assert index == (app / "dist/index.html").read_bytes()
            assets = re.findall(r'(?:src|href)="/(assets/[^"]+)"', index.decode())
            assert len(assets) >= 2
            for path in assets:
                assert request(url, path) == (app / "dist" / path).read_bytes()
        assert (root / "日常 数据/workspace.sqlite").is_file()
        previous = None
        for _ in range(2):
            with launch(app / ("课堂演示." + ext), root, port) as url:
                assert json.loads(request(url, "api/status"))["demo"]
                token = json.loads(request(url, "api/login", {"username": "admin", "password": "123456"}))["token"]
                cases = json.loads(request(url, "api/cases", token=token))["cases"]
                ids = {item["id"] for item in cases}
                assert len(ids) == 4 and (previous is None or ids == previous)
                previous = ids
        assert (root / ".argument-learning/classroom-demo/workspace.sqlite").is_file()
        with launch(app / ("启动原型." + ext), root, 0) as url:
            assert json.loads(request(url, "api/status")) == {"initialized": False}
    print(f"PASS {target}: native launch, assets, fallback port, demo login, persistence, isolated data")


if __name__ == "__main__":
    with TemporaryDirectory() as directory:
        check(Path(directory))
