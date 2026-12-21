"""执行 pnpm build 和 pnpm build:single 后，使用 .check/carnival/electron 中解压的 Windows Electron x64 构建。"""

import hashlib
from pathlib import Path
import subprocess
import sys
import zipfile

source = Path(__file__).resolve().parent
root = source.parents[1]
kit = root / ".check" / "carnival"
runtime = kit / "electron"
output = root / "submit" / "嘉年华提交"
payload = kit / "runtime.zip"

output.mkdir(parents=True, exist_ok=True)
if "--reuse" not in sys.argv:
    if not (runtime / "electron.exe").is_file():
        raise FileNotFoundError(runtime / "electron.exe")
    with zipfile.ZipFile(payload, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=5) as archive:
        for file in sorted(runtime.rglob("*")):
            rel = file.relative_to(runtime)
            if not file.is_file() or rel.name == "default_app.asar":
                continue
            if rel.parts[0] == "locales" and rel.name not in ("en-US.pak", "zh-CN.pak"):
                continue
            archive.write(file, rel.as_posix())
        archive.write(root / "dist-single/index.html", "resources/app/index.html")
        for file in sorted((root / "dist").rglob("*")):
            if file.is_file():
                archive.write(file, "resources/app/web/" + file.relative_to(root / "dist").as_posix())
        archive.write(source / "main.cjs", "resources/app/main.cjs")
        archive.write(source / "desktop-protocol.cjs", "resources/app/desktop-protocol.cjs")
        archive.write(source / "game.ico", "resources/app/game.ico")
        archive.writestr("resources/app/package.json",
                         '{"name":"reagent-era","version":"0.2.0","main":"main.cjs"}')

with payload.open("rb") as stream:
    digest = hashlib.file_digest(stream, "sha256").hexdigest()[:24]
compiler = Path("C:/Windows/Microsoft.NET/Framework64/v4.0.30319/csc.exe")
debug = "--debug" in sys.argv
destination = kit / "launcher-debug.exe" if debug else output / "试剂纪元-Windows-x64.exe"
subprocess.run([
    str(compiler), "/nologo", "/target:exe" if debug else "/target:winexe",
    "/define:DEBUG" if debug else "/optimize+", "/platform:x64",
    "/codepage:65001", "/reference:System.Windows.Forms.dll",
    "/reference:System.IO.Compression.dll", "/reference:System.IO.Compression.FileSystem.dll",
    "/win32icon:" + str(source / "game.ico"),
    "/resource:" + str(payload) + ",runtime." + digest,
    "/out:" + str(destination),
    str(source / "launcher.cs"),
], check=True)
print(f"Runtime package {digest}")
