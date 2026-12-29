"""Keeps the three places that list commands in step with src-tauri/src/commands.

Run after adding, renaming or removing a command: python3 scripts/commands.py
"""

import json
import re
from pathlib import Path

root = Path(__file__).resolve().parent.parent / "src-tauri"
commands = [
    (path.stem, name)
    for path in sorted((root / "src/commands").glob("*.rs"))
    for name in re.findall(
        r"#\[tauri::command[^\]]*\]\s*(?:#\[[^\]]*\]\s*)*pub (?:async )?fn (\w+)",
        path.read_text(),
    )
]


def replace(file, pattern, text):
    path = root / file
    source, count = re.subn(pattern, lambda _: text, path.read_text(), flags=re.S)
    assert count == 1, f"{file} does not have exactly one command list"
    path.write_text(source)


names = "".join(f'            "{name}",\n' for _, name in commands)
replace("build.rs", r"commands\(&\[.*?\]\)", f"commands(&[\n{names}        ])")
handlers = "".join(f"            commands::{module}::{name},\n" for module, name in commands)
replace(
    "src/lib.rs", r"generate_handler!\[.*?\]", f"generate_handler![\n{handlers}        ]"
)

path = root / "capabilities/default.json"
capability = json.loads(path.read_text())
kept = [p for p in capability["permissions"] if not p.startswith("allow-")]
capability["permissions"] = kept + [f"allow-{n.replace('_', '-')}" for _, n in commands]
path.write_text(json.dumps(capability, indent=2) + "\n")
print(f"{len(commands)} commands")
