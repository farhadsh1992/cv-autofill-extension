"""Install a per-user service from a private copy, never from a browser directory."""

import os
import plistlib
import secrets
import shutil
import subprocess
from pathlib import Path

os.umask(0o077)
root = Path.home() / "Library/Application Support/CareerDesk"
root.mkdir(exist_ok=True, parents=True)
for name in ("approval", "pair"):
    if not (root / name).exists():
        (root / name).write_text(secrets.token_urlsafe(32))
if not (root / "settings.json").exists() or not (root / "career.sqlite").exists():
    raise SystemExit("Create settings.json and run desk.py index first")
shutil.copyfile(Path(__file__).with_name("desk.py"), root / "desk.py")
label = "local.careerdesk"
domain = f"gui/{os.getuid()}"
path = Path.home() / f"Library/LaunchAgents/{label}.plist"
path.parent.mkdir(exist_ok=True, parents=True)
path.write_bytes(
    plistlib.dumps(
        dict(
            Label=label,
            RunAtLoad=True,
            KeepAlive=True,
            ProgramArguments=[str(root / "env/bin/python"), str(root / "desk.py")],
            EnvironmentVariables=dict(
                PATH=f"{Path.home()}/.local/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin"
            ),
            StandardErrorPath=str(root / "service.log"),
        )
    )
)
subprocess.run(["launchctl", "bootout", domain + "/" + label], capture_output=True)
subprocess.run(["launchctl", "bootstrap", domain, str(path)], check=True)
