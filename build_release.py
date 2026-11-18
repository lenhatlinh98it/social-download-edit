"""Build a release of Grabber to give to other people: every feature except the Keys tab (no license key generator),
never locked, and no readable source - each of our modules is compiled to machine code with Nuitka (.pyd), then
PyInstaller bundles them with the libraries as usual. Result: dist/release/Grabber/ and dist/release/Grabber.zip.

Usage:  python -m pip install nuitka pyinstaller   (and Visual Studio Build Tools with C++)
        python build_release.py
"""
import ast
import os
import shutil
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor

import PyInstaller.__main__

ROOT = os.path.dirname(os.path.abspath(__file__))
NAME = "Grabber"
WORK = os.path.join(ROOT, "build", "release")
STAGE = os.path.join(WORK, "stage")
DIST = os.path.join(ROOT, "dist", "release")
SKIP = {"build.py", "build_release.py", "keygen.py"}  # build scripts and the key generator stay out


def own_modules():
    return sorted(f[:-3] for f in os.listdir(ROOT) if f.endswith(".py") and f not in SKIP)


def imports_of(mods):
    """Every top-level module our code imports (PyInstaller cannot look inside the compiled .pyd files)."""
    names = set()
    for m in mods:
        with open(os.path.join(ROOT, m + ".py"), encoding="utf-8") as f:
            tree = ast.parse(f.read())
        for node in ast.walk(tree):
            if isinstance(node, ast.Import):
                names.update(a.name for a in node.names)
            elif isinstance(node, ast.ImportFrom) and node.module and not node.level:
                names.add(node.module)
    own = set(mods) | {"keygen", "System"}  # System: .NET, through pywebview
    return sorted(n for n in names if n.split(".")[0] not in own)


def compile_module(m):
    out = os.path.join(WORK, "nuitka", m)
    cmd = [sys.executable, "-m", "nuitka", "--module", os.path.join(ROOT, m + ".py"), f"--output-dir={out}",
           "--remove-output", "--no-pyi-file", "--assume-yes-for-downloads", "--msvc=latest", "--quiet"]
    res = subprocess.run(cmd, capture_output=True, text=True)
    pyd = [f for f in os.listdir(out) if f.startswith(m + ".") and f.endswith(".pyd")] if os.path.isdir(out) else []
    if res.returncode or not pyd:
        raise SystemExit(f"Nuitka failed on {m}.py:\n{res.stdout[-2000:]}\n{res.stderr[-2000:]}")
    shutil.copyfile(os.path.join(out, pyd[0]), os.path.join(STAGE, pyd[0]))
    return m


def stage_web():
    web = os.path.join(STAGE, "web")
    shutil.copytree(os.path.join(ROOT, "web"), web)
    index = os.path.join(web, "index.html")
    with open(index, encoding="utf-8") as f:
        html = f.read()
    start = html.index('<button class="tab owner-only" data-view="keys">')
    end = html.index("</button>", start) + len("</button>")
    with open(index, "w", encoding="utf-8") as f:
        f.write(html[:start] + html[end:])  # no Keys tab


def build():
    shutil.rmtree(WORK, ignore_errors=True)
    os.makedirs(STAGE)
    mods = own_modules()
    print(f"Compiling {len(mods)} modules with Nuitka…", flush=True)
    with ThreadPoolExecutor(4) as pool:
        for m in pool.map(compile_module, mods):
            print("  compiled", m, flush=True)
    stage_web()
    launcher = os.path.join(STAGE, f"{NAME}.py")
    with open(launcher, "w", encoding="utf-8") as f:
        f.write("import app\n\napp.main()\n")
    extra = []
    if os.path.isfile(os.path.join(ROOT, "bin", "ffmpeg.exe")):
        extra += ["--add-binary", f"{os.path.join(ROOT, 'bin')}{os.pathsep}bin"]
    for pkg in ("faster_whisper", "ctranslate2", "playwright"):
        extra += ["--collect-all", pkg]
    for name in imports_of(mods) + mods:
        extra += ["--hidden-import", name]
    PyInstaller.__main__.run([
        *extra, launcher, "--name", NAME, "--windowed", "--noconfirm", "--clean",
        "--icon", os.path.join(ROOT, "assets", "icon.ico"),
        "--paths", STAGE,
        "--add-data", f"{os.path.join(STAGE, 'web')}{os.pathsep}web",
        "--add-data", f"{os.path.join(ROOT, 'assets')}{os.pathsep}assets",
        "--distpath", DIST, "--workpath", os.path.join(WORK, "pyi"), "--specpath", WORK,
    ])
    app_dir = os.path.join(DIST, NAME)
    leaked = [os.path.join(r, f) for r, _, fs in os.walk(app_dir) for f in fs
              if os.path.splitext(f)[0] in mods and f.endswith((".py", ".pyc"))]
    if leaked:
        raise SystemExit(f"Source left in the build: {leaked}")
    shutil.make_archive(os.path.join(DIST, NAME), "zip", DIST, NAME)
    print("Built:", os.path.join(app_dir, f"{NAME}.exe"))
    print("Zip:  ", os.path.join(DIST, f"{NAME}.zip"))


if __name__ == "__main__":
    build()
