"""Starts a script again inside of Blender, which brings its own Python. For the other scripts in this folder."""

import os
import shutil
import subprocess
import sys
from pathlib import Path


def find_blender():
    """The newest one, wherever it is usually installed. BLENDER may name another one."""
    folders = [Path(os.environ.get(name, "")) / "Blender Foundation" for name in ("ProgramFiles", "LOCALAPPDATA")]
    installed = [path for folder in folders if folder.is_dir() for path in folder.glob("Blender */blender.exe")]
    version = lambda path: [int(part) for part in path.parent.name.split()[-1].split(".") if part.isdigit()]
    return os.environ.get("BLENDER") or shutil.which("blender") or max(installed, key=version, default=None)


def run(script):
    """Never comes back: ends together with Blender, and in the same way."""
    blender = find_blender()
    if not blender:
        sys.exit(
            "Blender was not found. Install it from https://www.blender.org/download/ (into C:\\Program Files\\Blender Foundation\\),\n"
            "or put the path of blender.exe into the environment variable BLENDER. Nothing has been changed."
        )
    command = [str(blender), "--background", "--factory-startup", "--python-exit-code", "1", "--python", script, "--", *sys.argv[1:]]
    sys.exit(subprocess.run(command).returncode)
