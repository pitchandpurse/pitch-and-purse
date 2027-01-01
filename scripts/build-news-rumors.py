#!/usr/bin/env python3
"""Build the public news and rumors feed from approved batch files.

Drop a new approved JSON file into data/news-rumors/ and rerun:

    python3 scripts/build-news-rumors.py

Each batch file must contain an `items` array. The script writes
data/news-rumors/current.json so the site can load every batch.

Internal `note` fields are stripped from the published copies.
Dates come from each item id (YYYY-MM-DD-…) or from the filename.
The site keeps the newest item per player and merges same-day
duplicates so one current card can carry every source.
"""
from __future__ import annotations

import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
FEED_DIR = ROOT / "data" / "news-rumors"
DATE_RE = re.compile(r"(20\d{2}-\d{2}-\d{2})")
SKIP = {"current.json"}


def batch_date(path: Path, payload: dict) -> str | None:
    for key in ("approved_on", "queued_on", "date"):
        value = payload.get(key)
        if isinstance(value, str) and DATE_RE.fullmatch(value[:10]):
            return value[:10]
    match = DATE_RE.search(path.name)
    return match.group(1) if match else None


def item_date(item: dict, fallback: str | None) -> str | None:
    match = DATE_RE.match(str(item.get("id") or ""))
    if match:
        return match.group(1)
    return fallback


def public_item(item: dict, fallback_date: str | None) -> dict:
    cleaned = {k: v for k, v in item.items() if k != "note"}
    date = item_date(cleaned, fallback_date)
    if date:
        cleaned["date"] = date
    kind = str(cleaned.get("type") or "").lower()
    label = str(cleaned.get("label") or "").upper()
    if kind in {"news", "official"} or label == "NEWS":
        cleaned["type"] = "news"
        cleaned["label"] = "NEWS"
    else:
        cleaned["type"] = "rumor"
        cleaned["label"] = "RUMOR"
    return cleaned


def main() -> None:
    FEED_DIR.mkdir(parents=True, exist_ok=True)
    files = []
    item_count = 0
    for path in sorted(FEED_DIR.glob("*.json")):
        if path.name in SKIP:
            continue
        payload = json.loads(path.read_text())
        items = payload.get("items")
        if not isinstance(items, list):
            raise SystemExit(f"{path.name} is missing an items array")
        fallback = batch_date(path, payload)
        public_items = [public_item(item, fallback) for item in items]
        published = {k: v for k, v in payload.items() if k != "items"}
        published["items"] = public_items
        path.write_text(json.dumps(published, indent=2, ensure_ascii=False) + "\n")
        files.append(
            {
                "file": f"/data/news-rumors/{path.name}",
                "date": fallback,
                "itemCount": len(public_items),
            }
        )
        item_count += len(public_items)

    manifest = {
        "updated": max((row["date"] or "" for row in files), default=""),
        "itemCount": item_count,
        "files": files,
    }
    (FEED_DIR / "current.json").write_text(json.dumps(manifest, indent=2) + "\n")
    print(f"Wrote {FEED_DIR / 'current.json'} with {item_count} items from {len(files)} files")


if __name__ == "__main__":
    main()
