#!/usr/bin/env python3
"""Build data/academy/{slug}.json from Academy Scout markdown reports.

Drop a new {slug}-YYYY-MM-DD.md report into data/academy/reports/ and rerun:

    python3 scripts/build-academy.py

Optional:
    python3 scripts/build-academy.py --reports path/to/reports --out data/academy
"""
from __future__ import annotations

import argparse
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SLUG_MAP = {
    "fc-porto": "porto",
    "sc-braga": "braga",
    "hoffenheim": "tsg-1899-hoffenheim",
}
SKIP_PREFIXES = ("method-", "pilot-summary", "batch-", "bundesliga-batch", "la-liga-batch", "ligue-1-batch", "serie-a-batch", "primeira-liga-batch")
REPORT_RE = re.compile(r"^(.+)-(\d{4}-\d{2}-\d{2})\.md$")
LINK_RE = re.compile(r"\[([^\]]+)\]\(([^)]+)\)")
NOT_ASSESSED = "not assessed"


def name_key(text: str) -> str:
    text = plain(text)
    # Drop only trailing role notes, and keep nicknames such as José (Joselillo) Gaitán.
    while True:
        stripped = re.sub(r"\s*\([^)]*\)\s*$", "", text).strip()
        if stripped == text:
            break
        text = stripped
    return re.sub(r"\s+", " ", text).strip().lower()


def plain(text: str) -> str:
    text = LINK_RE.sub(r"\1", text or "")
    text = text.replace("**", "").replace("__", "")
    text = re.sub(r"\s+", " ", text).strip()
    return text


def season_label_variants(label: str) -> list[str]:
    variants = [label]
    swapped = label.replace("2026-27", "2026/27") if "2026-27" in label else label.replace("2026/27", "2026-27")
    if swapped != label:
        variants.append(swapped)
    return variants


def header_value(text: str, label: str) -> str | None:
    for candidate in season_label_variants(label):
        match = re.search(rf"\|\s*\*\*{re.escape(candidate)}\*\*\s*\|\s*(.*?)\s*\|", text)
        if not match:
            continue
        value = plain(match.group(1))
        if value:
            return value
    return None


def rating(value: str | None, allowed: set[str]) -> str:
    raw = plain(value or "")
    if raw in allowed:
        return raw
    return NOT_ASSESSED


def split_row(line: str) -> list[str]:
    return [cell.strip() for cell in line.strip().strip("|").split("|")]


def parse_summary(text: str, issues: list[str]) -> list[dict]:
    match = re.search(r"### Summary table\n(.*?)(?:\n### |\n## |\Z)", text, re.S)
    if not match:
        issues.append("summary table missing")
        return []
    rows = []
    for line in match.group(1).splitlines():
        if not line.startswith("|"):
            continue
        cols = split_row(line)
        if not cols or cols[0] in {"#", "---"} or cols[0].startswith("---"):
            continue
        if len(cols) < 9:
            issues.append(f"summary row has {len(cols)} columns: {plain(line)[:80]}")
            continue
        name = plain(cols[1])
        if not name or name.lower() == "player":
            continue
        rows.append({
            "name": name,
            "position": plain(cols[2]) or NOT_ASSESSED,
            "age": plain(cols[3]) or NOT_ASSESSED,
            "currentLevelText": plain(cols[4]) or NOT_ASSESSED,
            "contract": plain(cols[5]) or NOT_ASSESSED,
            "currentLevel": rating(cols[6], {"1", "2", "3", "4", "5"}),
            "ceiling": rating(cols[7], {"1", "2", "3", "4", "5"}),
            "readiness": rating(cols[8], {"A", "B", "C", "D"}),
        })
        for field in ("currentLevel", "ceiling", "readiness"):
            if rows[-1][field] == NOT_ASSESSED:
                issues.append(f"{name}: {field} not assessed")
    if not rows:
        issues.append("summary table has no prospect rows")
    return rows


def prospect_blocks(text: str) -> dict[str, dict]:
    section = re.search(r"## 2\. Top prospects by position\n(.*?)(?:\n## 3\. |\Z)", text, re.S)
    if not section:
        return {}
    body = section.group(1)
    blocks = {}
    parts = re.split(r"\n#### ", body)
    for part in parts[1:]:
        heading, _, rest = part.partition("\n")
        name = plain(heading)
        estimate = None
        timeline_bits = []
        in_estimate = False
        for line in rest.splitlines():
            if line.startswith("#### ") or line.startswith("### "):
                break
            if "Pitch & Purse estimate" in line:
                in_estimate = True
                estimate = plain(line)
                # Timeline can sit on the same line after the rating.
                tail = re.sub(r"^.*?Tier\s+[A-D]\.?\s*", "", estimate)
                if tail and tail != estimate:
                    timeline_bits.append(tail)
                continue
            if in_estimate and line.startswith("- "):
                timeline_bits.append(plain(line[2:]))
            elif in_estimate and line.startswith("**") and "Pitch & Purse" not in line:
                break
        blocks[name] = {
            "estimate": estimate,
            "timeline": " ".join(bit for bit in timeline_bits if bit) or None,
        }
    return blocks


def position_groups(text: str, prospects: list[dict]) -> list[dict]:
    section = re.search(r"## 2\. Top prospects by position\n(.*?)(?:\n## 3\. |\Z)", text, re.S)
    if not section:
        return []
    body = section.group(1)
    groups = []
    chunks = re.split(r"\n### ", body)
    by_name = {p["name"]: p for p in prospects}
    used = set()
    for chunk in chunks:
        title = plain(chunk.splitlines()[0]) if chunk.strip() else ""
        if not title or title == "Summary table" or title.startswith("Summary"):
            continue
        names = []
        for heading in re.findall(r"^#### (.+)$", chunk, re.M):
            heading_key = name_key(heading)
            for prospect in prospects:
                key = name_key(prospect["name"])
                if key and key in heading_key and prospect["name"] not in used:
                    names.append(prospect["name"])
                    used.add(prospect["name"])
        note = None
        for line in chunk.splitlines():
            if "no strong prospect" in line.lower():
                note = plain(line.strip("* "))
                break
        if names or note:
            groups.append({"position": title, "prospects": names, "note": note})
    leftovers = [p["name"] for p in prospects if p["name"] not in used]
    if leftovers:
        groups.append({"position": "Other prospects", "prospects": leftovers, "note": None})
    return groups


def pathway_sections(text: str) -> list[dict]:
    section = re.search(r"## 1\. Academy pathway profile\n(.*?)(?:\n## 2\. |\Z)", text, re.S)
    if not section:
        return []
    body = section.group(1)
    chunks = re.split(r"\n### ", body)
    out = []
    for chunk in chunks:
        lines = chunk.splitlines()
        if not lines or not lines[0].strip():
            continue
        title = plain(lines[0])
        if title.startswith("##"):
            continue
        items = []
        for line in lines[1:]:
            stripped = line.strip()
            if stripped.startswith("- "):
                items.append(plain(stripped[2:]))
            elif stripped.startswith("**Pathway verdict"):
                items.append(plain(stripped))
        if items:
            out.append({"title": title, "items": items})
    return out


def parse_report(path: Path, issues: list[str]) -> dict:
    text = path.read_text()
    prospects = parse_summary(text, issues)
    blocks = prospect_blocks(text)
    for prospect in prospects:
        key = name_key(prospect["name"])
        block = next((value for heading, value in blocks.items() if key and key in name_key(heading)), None)
        if block and block.get("timeline"):
            prospect["timeline"] = block["timeline"]
        else:
            prospect["timeline"] = NOT_ASSESSED
            issues.append(f"{prospect['name']}: timeline not assessed")
        if block and block.get("estimate"):
            prospect["estimate"] = block["estimate"]
        else:
            prospect["estimate"] = None
    groups = position_groups(text, prospects)
    pathway = pathway_sections(text)
    if not pathway:
        issues.append("pathway history not parsed")
    return {
        "club": header_value(text, "Club"),
        "academy": header_value(text, "Academy"),
        "reportDate": header_value(text, "Report date"),
        "competitions": header_value(text, "2026-27 competitions") or header_value(text, "2026/27 competitions"),
        "prospects": prospects,
        "groups": groups,
        "pathway": pathway,
    }


def method_html(markdown: str) -> str:
    parts = []
    for line in markdown.splitlines():
        if line.startswith("# "):
            parts.append(f"<h1>{plain(line[2:])}</h1>")
        elif line.startswith("## "):
            parts.append(f"<h2>{plain(line[3:])}</h2>")
        elif line.startswith("### "):
            parts.append(f"<h3>{plain(line[4:])}</h3>")
        elif line.startswith("|"):
            continue
        elif line.strip() == "---" or not line.strip():
            continue
        elif line.startswith("- "):
            parts.append(f"<p>{plain(line[2:])}</p>")
        elif re.match(r"^\*\*Status:\*\*", line.strip()) or line.strip().startswith("Status:"):
            continue
        else:
            parts.append(f"<p>{plain(line)}</p>")
    body = "\n".join(parts)
    return f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Academy method · Pitch &amp; Purse</title>
<link href="https://fonts.googleapis.com/css2?family=Bebas+Neue&family=DM+Sans:ital,wght@0,300;0,400;0,500;0,600;1,400&family=DM+Mono:wght@400;500&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/css/club-page.css">
<link rel="stylesheet" href="/css/site.css">
</head>
<body>
<header class="topbar">
  <a class="logo" href="/">Pitch <span>&amp;</span> Purse</a>
  <a class="back" href="/clubs">← Clubs</a>
</header>
<main class="wrap academy-method">
{body}
</main>
</body>
</html>
"""


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--reports", default=str(ROOT / "data/academy/reports"))
    parser.add_argument("--out", default=str(ROOT / "data/academy"))
    args = parser.parse_args()
    reports = Path(args.reports)
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)

    written = []
    all_issues = []
    for path in sorted(reports.glob("*.md")):
        if path.name.startswith(SKIP_PREFIXES) or path.name.startswith("method-"):
            continue
        match = REPORT_RE.match(path.name)
        if not match:
            continue
        raw_slug, file_date = match.group(1), match.group(2)
        slug = SLUG_MAP.get(raw_slug, raw_slug)
        issues: list[str] = []
        parsed = parse_report(path, issues)
        if not parsed.get("reportDate"):
            issues.append("report date missing")
        payload = {
            "slug": slug,
            "sourceFile": path.name,
            "sourceDate": file_date,
            "club": parsed["club"] or NOT_ASSESSED,
            "academy": parsed["academy"] or NOT_ASSESSED,
            "reportDate": parsed["reportDate"] or NOT_ASSESSED,
            "competitions": parsed.get("competitions") or NOT_ASSESSED,
            "methodHref": "/academy-method.html",
            "prospects": parsed["prospects"],
            "groups": parsed["groups"],
            "pathway": parsed["pathway"],
            "parseIssues": issues,
        }
        (out / f"{slug}.json").write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n")
        written.append(slug)
        for issue in issues:
            all_issues.append(f"{slug}: {issue}")

    method = next(iter(sorted(reports.glob("method-*.md"))), None)
    if method:
        (ROOT / "academy-method.html").write_text(method_html(method.read_text()))

    print(f"wrote {len(written)} academy files")
    print(f"parse issues {len(all_issues)}")
    for issue in all_issues:
        print(issue)


if __name__ == "__main__":
    main()
