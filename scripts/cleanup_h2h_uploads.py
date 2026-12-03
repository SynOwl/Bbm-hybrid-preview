#!/usr/bin/env python3
"""Delete JPG/PNG images aged 31+ days and then renumber remaining H2H photos.

Age is measured from each file's first Git addition. After at least one image
is deleted, each non-logo folder is renumbered oldest-to-newest from 1.
Videos, other formats, and the entire logo folder are left untouched.
"""
from datetime import datetime, timezone
from pathlib import Path
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
H2H_DIR = ROOT / "assets" / "h2h"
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
    relative_parts = path.relative_to(H2H_DIR).parts
    return (
        path.is_file()
        and path.suffix.lower() in IMAGE_EXTENSIONS
        and "logo" not in relative_parts[:-1]
    )


def renumber_folder(folder: Path, timestamps: dict[Path, int]) -> bool:
    photos = sorted(
        (p for p in folder.iterdir() if is_managed_image(p)),
        key=lambda p: (timestamps[p], p.name.lower()),
    )
    if len(photos) < 2:
        return True

    # Never guess the order when Git cannot establish an image's upload date.
    if any(photo not in timestamps for photo in photos):
        print(f"SKIP PENOMORAN (tanggal Git tidak diketahui): {folder.relative_to(ROOT)}")
        return False

    staged = []
    for index, photo in enumerate(photos, start=1):
        temp = folder / f".__h2h_renumber_tmp_{index:06d}{photo.suffix.lower()}"
        if temp.exists():
            raise RuntimeError(f"Nama sementara sudah ada: {temp}")
        photo.rename(temp)
        staged.append((temp, index))

    for temp, index in staged:
        destination = folder / f"{index}{temp.suffix.lower()}"
        temp.rename(destination)

    print(f"DIURUTKAN {folder.relative_to(ROOT)}: {len(photos)} foto (paling lama = 1)")
    return True


def main():
    if not H2H_DIR.is_dir():
        print("assets/h2h tidak ditemukan; tidak ada yang dihapus.")
        return 0

    now = datetime.now(timezone.utc).timestamp()
    cutoff_seconds = RETENTION_DAYS * 24 * 60 * 60
    timestamps = {}
    deleted = []

    for path in sorted(H2H_DIR.rglob("*")):
        if not is_managed_image(path):
            continue

        added_at = first_added_timestamp(path)
        if added_at is None:
            print(f"SKIP (tanggal Git tidak diketahui): {path.relative_to(ROOT)}")
            continue

        timestamps[path] = added_at
        age_seconds = now - added_at
        if age_seconds >= cutoff_seconds:
            relative = path.relative_to(ROOT).as_posix()
            path.unlink()
            deleted.append((relative, age_seconds / 86400))
            timestamps.pop(path, None)

    for name, age in deleted:
        print(f"DIHAPUS {name} (umur {age:.1f} hari)")

    # Keep current filenames untouched until a retention deletion actually occurs.
    if deleted:
        folders = sorted({p.parent for p in timestamps}, key=lambda p: p.as_posix())
        for folder in folders:
            renumber_folder(folder, timestamps)

    print(
        f"Selesai. Total dihapus: {len(deleted)}; "
        f"batas retensi: {RETENTION_DAYS} hari."
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
