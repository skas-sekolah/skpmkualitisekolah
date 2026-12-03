"""Build the existing MOEIS extension as a reproducible download for SK@S."""
from pathlib import Path
import json
import re
import zipfile

root = Path(__file__).resolve().parents[1]
source = root / "extensions" / "moeis-skas"
target = root / "public" / "templates" / "SKAS-MOEIS-Standard4.zip"
files = sorted(p for p in source.iterdir() if p.is_file() and p.suffix in {".js", ".json", ".html", ".css", ".md", ".txt"})
names = {p.name for p in files}
manifest = json.loads((source / "manifest.json").read_text())
required = {"manifest.json", manifest["action"]["default_popup"], manifest["background"]["service_worker"]}
required.update(re.findall(r'<script[^>]+src="([^"]+)"', (source / manifest["action"]["default_popup"]).read_text()))
if not required <= names:
    raise RuntimeError("Extension files missing: " + ", ".join(sorted(required - names)))
target.parent.mkdir(parents=True, exist_ok=True)
with zipfile.ZipFile(target, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as archive:
    for path in files:
        info = zipfile.ZipInfo(path.name, date_time=(2026, 1, 1, 0, 0, 0))
        info.compress_type = zipfile.ZIP_DEFLATED
        info.external_attr = 0o100644 << 16
        archive.writestr(info, path.read_bytes())
with zipfile.ZipFile(target) as archive:
    if archive.testzip() is not None or "manifest.json" not in archive.namelist():
        raise RuntimeError("Invalid extension archive")
print(f"Standard 4 extension {manifest['version']} packaged: {len(files)} files, {target.stat().st_size} bytes")
