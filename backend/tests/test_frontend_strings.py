"""U04: all Hebrew UI text lives in frontend/js/strings.he.js, so the interface can be translated from one file."""
import re
from pathlib import Path

JS = Path(__file__).resolve().parents[2] / "frontend" / "js"
HEBREW = re.compile("[֐-׿]")


def test_strings_file_exists():
    assert (JS / "strings.he.js").is_file()


def test_no_hebrew_outside_strings_file():
    found = [f"{path.name}:{n}: {line.strip()}"
             for path in sorted(JS.glob("*.js")) if path.name != "strings.he.js"
             for n, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1)
             if HEBREW.search(line) or "he-IL" in line]
    assert not found, "Move these texts to frontend/js/strings.he.js:\n" + "\n".join(found)
