"""Package tracked sources and the current Vite build for offline presentation."""
from pathlib import Path
from subprocess import check_output
from tempfile import NamedTemporaryFile
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parents[1]
TARGET = Path("deliverables/法律论证标注系统项目原型.zip")
tracked = check_output(["git", "ls-files", "-z"], cwd=ROOT).decode().split("\0")
sources = {Path(name) for name in tracked if name and not name.startswith("dist/")}
sources.discard(TARGET)
build = ROOT / "dist"
if not (build / "index.html").is_file():
    raise SystemExit("请先执行 npm run build。")
sources.update(file.relative_to(ROOT) for file in build.rglob("*") if file.is_file())

with NamedTemporaryFile(dir=ROOT / TARGET.parent, suffix=".tmp", delete=False) as stream:
    temp = Path(stream.name)
try:
    with ZipFile(temp, "w", compression=ZIP_DEFLATED, compresslevel=7) as archive:
        for path in sorted(sources):
            info = ZipInfo(path.as_posix(), (2026, 1, 1, 0, 0, 0))
            info.external_attr = 0o100644 << 16
            info.compress_type = ZIP_DEFLATED
            archive.writestr(info, (ROOT / path).read_bytes())
    with ZipFile(temp) as archive:
        for path in sources:
            if archive.read(path.as_posix()) != (ROOT / path).read_bytes():
                raise RuntimeError(f"打包校验失败：{path}")
    temp.replace(ROOT / TARGET)
    print(f"{TARGET} ({len(sources)} files)")
finally:
    temp.unlink(missing_ok=True)
