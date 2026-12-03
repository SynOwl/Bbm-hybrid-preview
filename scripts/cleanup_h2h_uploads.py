#!/usr/bin/env python3
"""Remove aged, timestamp-named photo/video uploads from assets/h2h only.

Curated numbered gallery assets and the logo are intentionally preserved.
Age is measured from the file's first Git commit, not the latest repository
commit, so unrelated edits do not reset the retention period.
"""
from datetime import datetime, timezone
from pathlib import Path
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
H2H_DIR = ROOT / "assets" / "h2h"
RETENTION_DAYS = 31
UPLOAD_PREFIXES = ("hearts2hearts_", "weverse_")
MEDIA_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp", ".avif", ".gif", ".mp4", ".mov", ".webm"}


def first_added_timestamp(path: Path):
    relative = path.relative_to(ROOT).as_posix()
    result = subprocess.run(
        ["git", "log", "--follow", "--diff-filter=A", "--format=%ct", "--", relative],
        cwd=ROOT, text=True, capture_output=True, check=False,
    )
    if result.returncode != 0 or not result.stdout.strip():
        return None
    try:
        return int(result.stdout.strip().splitlines()[-1])
    except (ValueError, IndexError):
        return None


def main():
    if not H2H_DIR.is_dir():
        print("assets/h2h tidak ditemukan; tidak ada yang dihapus.")
        return 0

    now = datetime.now(timezone.utc).timestamp()
    cutoff_seconds = RETENTION_DAYS * 24 * 60 * 60
    deleted = []

    for path in sorted(H2H_DIR.rglob("*")):
        if not path.is_file() or path.name == ".gitkeep":
            continue
        if not path.name.lower().startswith(UPLOAD_PREFIXES):
            continue
        if path.suffix.lower() not in MEDIA_EXTENSIONS:
            continue

        added_at = first_added_timestamp(path)
        if added_at is None:
            print(f"SKIP (tanggal Git tidak diketahui): {path.relative_to(ROOT)}")
            continue

        age_seconds = now - added_at
        if age_seconds >= cutoff_seconds:
            relative = path.relative_to(ROOT).as_posix()
            path.unlink()
            deleted.append((relative, age_seconds / 86400))

    for name, age in deleted:
        print(f"DIHAPUS {name} (umur {age:.1f} hari)")
    print(f"Selesai. Total dihapus: {len(deleted)}; batas retensi: {RETENTION_DAYS} hari.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
