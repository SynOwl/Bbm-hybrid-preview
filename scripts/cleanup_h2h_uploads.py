#!/usr/bin/env python3
"""Delete H2H JPG/PNG images aged 31+ days, then number every folder oldest-first."""
from datetime import datetime, timezone
from pathlib import Path
import json
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
H2H_DIR = ROOT / "assets" / "h2h"
CATALOG = ROOT / "data" / "h2h-profile.json"
RETENTION_DAYS = 31
IMAGE_EXTENSIONS = {".jpg", ".png"}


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


def is_managed_image(path: Path) -> bool:
    return (path.is_file() and path.suffix.lower() in IMAGE_EXTENSIONS
            and path.parent.name.lower() != "logo")


def renumber_folder(folder: Path, timestamps: dict[Path, int]):
    photos = sorted(
        (p for p in folder.iterdir() if is_managed_image(p)),
        key=lambda p: (timestamps[p], p.name.lower()),
    )
    if any(p not in timestamps for p in photos):
        print(f"SKIP PENOMORAN (tanggal Git tidak diketahui): {folder.relative_to(ROOT)}")
        return {}
    mapping = {}
    staged = []
    for index, photo in enumerate(photos, start=1):
        destination_name = f"{index}{photo.suffix.lower()}"
        if photo.name == destination_name:
            continue
        temp = folder / f".__h2h_tmp_{index:06d}{photo.suffix.lower()}"
        if temp.exists():
            raise RuntimeError(f"Nama sementara sudah ada: {temp}")
        photo.rename(temp)
        staged.append((photo, temp, destination_name))
    for old, temp, destination_name in staged:
        destination = folder / destination_name
        temp.rename(destination)
        mapping[old.relative_to(ROOT).as_posix()] = destination.relative_to(ROOT).as_posix()
    if photos:
        print(f"DIURUTKAN {folder.relative_to(ROOT)}: {len(photos)} foto")
    return mapping


def update_catalog(mapping):
    if not mapping or not CATALOG.exists():
        return
    raw = CATALOG.read_text(encoding="utf-8")
    updated = raw
    for old, new in mapping.items():
        old_suffix = old.replace("\\", "/")
        new_suffix = new.replace("\\", "/")
        updated = updated.replace(old_suffix, new_suffix)
    if updated != raw:
        CATALOG.write_text(updated, encoding="utf-8")
        print("Referensi foto di data/h2h-profile.json diperbarui.")


def main():
    if not H2H_DIR.is_dir():
        print("assets/h2h tidak ditemukan.")
        return 0

    now = datetime.now(timezone.utc).timestamp()
    cutoff = RETENTION_DAYS * 86400
    timestamps = {}
    deleted = []
    for path in sorted(H2H_DIR.rglob("*")):
        if not is_managed_image(path):
            continue
        added = first_added_timestamp(path)
        if added is None:
            print(f"SKIP (tanggal Git tidak diketahui): {path.relative_to(ROOT)}")
            continue
        timestamps[path] = added
        age = now - added
        if age >= cutoff:
            path.unlink()
            deleted.append((path.relative_to(ROOT).as_posix(), age / 86400))
            timestamps.pop(path, None)

    for name, age in deleted:
        print(f"DIHAPUS {name} (umur {age:.1f} hari)")

    mapping = {}
    folders = sorted({p.parent for p in timestamps}, key=lambda p: p.as_posix())
    for folder in folders:
        mapping.update(renumber_folder(folder, timestamps))
    update_catalog(mapping)

    print(f"Selesai. Total dihapus: {len(deleted)}; folder dinomori ulang: {len(folders)}.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
