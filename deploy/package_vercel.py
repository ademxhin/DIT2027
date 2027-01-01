"""Stage only the public shop and its Flask runtime in a fresh directory."""

import shutil
import subprocess
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def package():
    tracked = subprocess.check_output(
        ["git", "ls-files", "-z", "--", "backend", "public"], cwd=ROOT
    ).decode().split("\0")
    files = {path: path for path in tracked if path}
    files.update({
        "app.py": "app.py",
        "deploy/vercel_app.py": "deploy/vercel_app.py",
        "deploy/vercel.json": "vercel.json",
        "deploy/pyproject.toml": "pyproject.toml",
    })
    target = Path(tempfile.mkdtemp(prefix="dit2027-vercel-"))
    for source, dest in files.items():
        path = ROOT / source
        allowed = {".py", ".sql", ".json", ".toml", ".woff2", ".svg", ".txt", ".css", ".js", ".html"}
        if path.is_symlink() or path.suffix not in allowed:
            raise ValueError(f"Review unexpected file before publishing: {source}")
        (target / dest).parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(path, target / dest)
    return target


if __name__ == "__main__":
    print(package())
