"""Stream only the selected public archive entries and their files into the backend."""
import json
import re
import subprocess
import sys
import tempfile
from pathlib import Path
from zipfile import ZipFile

root = Path(__file__).resolve().parents[1]
events = sys.argv[1:] == ["--events"]
manifest_file = "eventReports.json" if events else "managedPages.json"
paths = json.loads((root / "src/website" / manifest_file).read_text("utf8"))
archive = json.loads((root / "scripts/website.json").read_text("utf8"))
pages = {key: archive[key] for key in paths}
manifest = json.dumps(pages, ensure_ascii=False)
with tempfile.TemporaryFile() as stream:
    with ZipFile(stream, "w") as bundle:
        bundle.writestr("pages.json", manifest)
        for file in sorted(set(re.findall(r"/archiv/[a-f0-9]+\.[a-z0-9]+", manifest))):
            bundle.write(root / "public" / file[1:], file[1:])
    stream.seek(0)
    script = "import_events.py" if events else "import_pages.py"
    subprocess.run(["docker", "compose", "exec", "-T", "backend", "python", script],
                   cwd=root.parent, stdin=stream, check=True)
