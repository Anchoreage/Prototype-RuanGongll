"""Package current course sources and the Vite build for offline presentation."""
from pathlib import Path
from subprocess import check_output
from tempfile import NamedTemporaryFile
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parents[1]
TARGET = Path("deliverables/法律论证标注系统项目原型.zip")


def git_files(*args):
    output = check_output(["git", "ls-files", "-z", *args], cwd=ROOT)
    return {Path(name) for name in output.decode().split("\0") if name}


# Include pending frontend changes, but never sweep private working files,
# previous releases or the separate UI archive into a course submission.
fonts = {
    Path("public/fonts/jetbrains-mono-latin-500-normal.woff2"),
    Path("public/fonts/OFL-JetBrainsMono.txt"),
    Path("public/fonts/barlow-condensed-latin-700-normal.woff2"),
    Path("public/fonts/barlow-condensed-latin-800-normal.woff2"),
    Path("public/fonts/OFL-BarlowCondensed.txt"),
    Path("public/fonts/alimama-shuheiti-bold.woff2"),
    Path("public/fonts/LICENSE-AlimamaShuHeiTi.txt"),
}
tracked = git_files("--cached")
pending = git_files("--others", "--exclude-standard", "--", "src", "tests", "tools/acceptance",
                    "server/accounts.js", "server/userDirectory.js", "tools/demo-account.mjs", "tools/demo-data.mjs",
                    "eslint.config.js", "docs/验收截图")
sources = {
    path for path in tracked | pending | fonts
    if path.parts[0] not in {"archive", "dist"} and path != TARGET
    and (path in tracked or path in fonts or path.suffix in {".js", ".jsx", ".css", ".mjs", ".png"})
    and (ROOT / path).is_file() and not (ROOT / path).is_symlink()
}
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
            info.create_system = 3
            info.external_attr = (0o100755 if path.suffix in {".command", ".sh"} else 0o100644) << 16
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
