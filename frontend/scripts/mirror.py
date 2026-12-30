"""Mirror public assets from the legacy website. Run with Python 3 and curl."""
import json
import subprocess
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import urlparse

base = Path(__file__).resolve().parents[1]
folder = base / "public" / "archiv"
folder.mkdir(exist_ok=True)
assets = json.loads((base / "scripts" / "archiv.json").read_text(encoding="utf8"))
signatures = {
    ".pdf": (b"%PDF-",), ".mp4": (b"ftyp",), ".gif": (b"GIF8",), ".bmp": (b"BM",),
    ".jpg": (b"\xff\xd8\xff",), ".jpeg": (b"\xff\xd8\xff",), ".png": (b"\x89PNG",),
}


def mirror(name):
    target = folder / name
    url = assets[name]
    if target.parent != folder or urlparse(url).hostname != "doebrich-stiftung.de":
        raise ValueError(name)
    if target.exists():
        return True
    temp = target.with_suffix(".part")
    try:
        subprocess.run(["curl", "--proto", "=https", "-fsL", "--max-time", "1200",
                        "--output", str(temp), url], check=True)
        with temp.open("rb") as stream:
            head = stream.read(16)
        if not any(head.startswith(sig, 4 if target.suffix == ".mp4" else 0)
                   for sig in signatures[target.suffix]):
            return False
        temp.replace(target)
        return True
    except subprocess.CalledProcessError:
        return False
    finally:
        temp.unlink(missing_ok=True)


if __name__ == "__main__":
    ordered = sorted(assets, key=lambda n: (
        not n.endswith(".pdf"), "fg-thumbs" in assets[n], "Stiftungsfest" in assets[n]))
    with ThreadPoolExecutor(max_workers=5) as pool:
        missing = [n for n, ok in zip(ordered, pool.map(mirror, ordered)) if not ok]
    print("Unavailable:", len(missing), "of", len(assets))
    for name in missing:
        print(name)
