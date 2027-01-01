#!/usr/bin/env python3
"""Build match-calendar JSON from a public-data window folder.

Drop a new two-week folder into data/match-calendar/{window}/ with the same
three files (fixtures.csv, matches-to-watch.md, how-to-watch.md) and rerun:

    python3 scripts/build-match-calendar.py data/match-calendar/2027-01-01_to_01-14

The script writes data/match-calendar/{window}.json and updates
data/match-calendar/current.json so the site reads every built window.

Optional:
    python3 scripts/build-match-calendar.py --all
    python3 scripts/build-match-calendar.py WINDOW_FOLDER
"""
from __future__ import annotations

import argparse
import csv
import json
import re
import unicodedata
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[1]
CAL_DIR = ROOT / "data" / "match-calendar"
UK = ZoneInfo("Europe/London")
UTC = ZoneInfo("UTC")

COMPETITION_NAMES = {
    "Taca da Liga": "Taça da Liga",
    "Taca de Portugal": "Taça de Portugal",
}

REGION_COLUMNS = {
    "United States": "US",
    "Canada": "CA",
    "United Kingdom": "UK",
    "Spain": "ES",
    "Germany": "DE",
    "Italy": "IT",
    "France": "FR",
    "Portugal": "PT",
}

NAME_ALIASES = {
    "bayern munchen": "bayern munich",
    "bayern muenchen": "bayern munich",
    "tottenham": "tottenham hotspur",
    "milan": "ac milan",
    "inter milan": "inter",
    "roma": "as roma",
    "as roma": "as roma",
    "athletic club": "athletic bilbao",
    "newcastle": "newcastle united",
    "hoffenheim": "tsg 1899 hoffenheim",
    "freiburg": "sc freiburg",
    "stuttgart": "vfb stuttgart",
    "mainz": "mainz 05",
    "koln": "1 fc koln",
    "fc koln": "1 fc koln",
    "leverkusen": "bayer leverkusen",
    "dortmund": "borussia dortmund",
    "gladbach": "borussia monchengladbach",
    "porto": "porto",
    "fc porto": "porto",
    "sporting": "sporting cp",
    "sporting braga": "braga",
    "psg": "paris saint germain",
}

LINK_RE = re.compile(r"\[([^\]]+)\]\(([^)]+)\)")
HEADING_RE = re.compile(r"^##\s+(\d+)\.\s+(.+?)\s+vs\s+(.+?)(?::\s*(.+))?$", re.I)
KICK_RE = re.compile(
    r"\*\*[^*]*?(\d{1,2})\s+Jan,\s+(\d{1,2}:\d{2})\s+UK\s*/\s*(\d{1,2}:\d{2})\s+ET[^*]*\.\s*(.+?)\*\*",
    re.I,
)
WINDOW_RE = re.compile(r"^(\d{4}-\d{2}-\d{2})_to_(\d{2}-\d{2})$")


def slugify(name: str) -> str:
    text = unicodedata.normalize("NFD", str(name or ""))
    text = "".join(ch for ch in text if unicodedata.category(ch) != "Mn")
    text = text.lower()
    text = re.sub(r"[^a-z0-9]+", "-", text).strip("-")
    return text


def name_key(name: str) -> str:
    key = slugify(name).replace("-", " ")
    return NAME_ALIASES.get(key, key)


def names_match(a: str, b: str) -> bool:
    ka, kb = name_key(a), name_key(b)
    return ka == kb or ka in kb or kb in ka


def plain(text: str) -> str:
    text = LINK_RE.sub(r"\1", text or "")
    text = text.replace("**", "").replace("__", "")
    return re.sub(r"\s+", " ", text).strip()


def sources_in(text: str) -> list[dict]:
    return [{"label": m.group(1), "url": m.group(2)} for m in LINK_RE.finditer(text or "")]


def competition_name(raw: str) -> str:
    return COMPETITION_NAMES.get(raw, raw)


def fixture_id(row: dict) -> str:
    home = slugify(row["home"]) or "home"
    away = slugify(row["away"]) or "away"
    if home.startswith("tbc"):
        home = "tbc-home"
    if away.startswith("tbc"):
        away = "tbc-away"
    return f"{row['date'].replace('-', '')}-{home}-{away}"


def kickoff_known(kickoff_uk: str) -> bool:
    return bool(re.fullmatch(r"\d{1,2}:\d{2}", (kickoff_uk or "").strip()))


def kickoff_utc(date: str, kickoff_uk: str) -> str:
    if not kickoff_known(kickoff_uk):
        return date
    local = datetime.strptime(f"{date} {kickoff_uk}", "%Y-%m-%d %H:%M").replace(tzinfo=UK)
    return local.astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")


def is_saturday(date: str) -> bool:
    return datetime.strptime(date, "%Y-%m-%d").weekday() == 5


UNCONFIRMED_VENUE_RE = re.compile(
    r"not confirmed|to be confirmed|subject to requirements|unconfirmed",
    re.I,
)


def venue_unconfirmed(venue: str) -> bool:
    return bool(UNCONFIRMED_VENUE_RE.search(venue or ""))


def display_watch_text(text: str) -> str:
    value = plain(text)
    if not value or value.lower().startswith("unconfirmed"):
        return "TBC"
    lowered = value.lower()
    if "still shows" in lowered and "bein" in lowered and "canal+" in lowered:
        return "TBC"
    if "disputed" in lowered:
        return "TBC"
    if "unconfirmed" in lowered:
        value = re.sub(r"(?i)\s*;?\s*which one carries this game is unconfirmed\.?", " · pick TBC. ", value)
        value = re.sub(r"(?i)\s*;?\s*which one is unconfirmed\.?", " · pick TBC. ", value)
        value = re.sub(r"(?i)individual ties unconfirmed", "individual ties TBC", value)
        value = re.sub(r"(?i)\s*;?\s*CBS channel pick unconfirmed\.?", " · CBS pick TBC", value)
        value = re.sub(r"(?i)\s*;?\s*Sky pick unconfirmed\.?", " · Sky pick TBC", value)
        value = re.sub(r"(?i)\s*;?\s*pick unconfirmed\.?", " · pick TBC", value)
        value = re.sub(r"(?i)whether this tie is selected is unconfirmed", "selection TBC", value)
        value = re.sub(r"(?i)the pick is unconfirmed", "pick TBC", value)
        value = re.sub(r"(?i)\bunconfirmed\b", "TBC", value)
        value = re.sub(r"\s+", " ", value).strip(" ;")
    return value


def parse_fixtures(path: Path) -> list[dict]:
    fixtures = []
    with path.open(newline="", encoding="utf-8") as handle:
        for row in csv.DictReader(handle):
            home = (row.get("home") or "").strip()
            away = (row.get("away") or "").strip()
            notes = (row.get("notes") or "").strip()
            covered = (row.get("covered_clubs") or "").strip()
            venue_source = (row.get("venue") or "").strip()
            kickoff_uk = (row.get("kickoff_uk") or "").strip()
            kickoff_et = (row.get("kickoff_et") or "").strip()
            kickoff_tbc = (not kickoff_known(kickoff_uk)) or "kick-off tbc" in notes.lower() or "kickoff tbc" in notes.lower()
            tbc = home.upper().startswith("TBC") or away.upper().startswith("TBC")
            venue_tbc = venue_unconfirmed(venue_source)
            item = {
                "id": fixture_id(row),
                "date": row["date"].strip(),
                "kickoffUk": "TBC" if kickoff_tbc else kickoff_uk,
                "kickoffEt": "TBC" if kickoff_tbc or not kickoff_et else kickoff_et,
                "kickoffAt": kickoff_utc(row["date"].strip(), "" if kickoff_tbc else kickoff_uk),
                "kickoffUnconfirmed": kickoff_tbc,
                "competition": competition_name(row["competition"].strip()),
                "competitionSource": row["competition"].strip(),
                "home": "TBC" if home.upper().startswith("TBC") else home,
                "away": "TBC" if away.upper().startswith("TBC") else away,
                "homeSource": home,
                "awaySource": away,
                "venue": "TBC" if venue_tbc else venue_source,
                "venueSource": venue_source,
                "venueUnconfirmed": venue_tbc,
                "sourceUrl": (row.get("source_url") or "").strip(),
                "coveredClubs": [] if covered.lower() == "conditional" else [c.strip() for c in covered.split(";") if c.strip()],
                "coveredConditional": covered.lower() == "conditional",
                "notes": notes,
                "tbc": tbc,
                "ukSaturdayBlackout": (
                    competition_name(row["competition"].strip()) == "Premier League"
                    and kickoff_uk == "15:00"
                    and is_saturday(row["date"].strip())
                ),
            }
            fixtures.append(item)
    fixtures.sort(key=lambda f: (f["kickoffAt"], f["home"], f["away"]))
    return fixtures


def parse_featured(path: Path) -> tuple[list[dict], list[dict], str]:
    text = path.read_text(encoding="utf-8")
    intro = text.split("---", 1)[0].strip()
    featured: list[dict] = []
    also: list[dict] = []
    current: dict | None = None
    in_also = False
    for raw in text.splitlines():
        line = raw.rstrip()
        if re.match(r"^#{2,3} Also worth a look\b", line):
            if current:
                featured.append(current)
                current = None
            in_also = True
            continue
        heading = HEADING_RE.match(line)
        if heading:
            if current:
                featured.append(current)
            current = {
                "rank": int(heading.group(1)),
                "home": heading.group(2).strip(),
                "away": heading.group(3).strip(),
                "heading": heading.group(4).strip() if heading.group(4) else "",
                "title": f"{heading.group(2).strip()} vs {heading.group(3).strip()}",
                "kickoffUk": "",
                "kickoffEt": "",
                "venue": "",
                "stakes": "",
                "dateLabel": "",
                "bullets": [],
            }
            in_also = False
            continue
        if current and line.startswith("**") and "UK" in line:
            kick = KICK_RE.search(line)
            if kick:
                current["dateLabel"] = f"{kick.group(1)} Jan"
                current["kickoffUk"] = kick.group(2)
                current["kickoffEt"] = kick.group(3)
                current["venue"] = kick.group(4).rstrip(".")
            stakes = re.search(r"Stakes:\s*(.+)$", line)
            if stakes:
                current["stakes"] = stakes.group(1).strip()
            continue
        if current and line.startswith("- "):
            body = line[2:].strip()
            label = ""
            labelled = re.match(r"\*\*(.+?):\*\*\s*(.*)$", body)
            if labelled:
                label = labelled.group(1).strip()
                body = labelled.group(2).strip()
            current["bullets"].append({
                "label": label,
                "text": plain(body),
                "sources": sources_in(body),
            })
            continue
        if in_also and line.startswith("- "):
            also.append({"text": plain(line[2:]), "sources": sources_in(line)})
    if current:
        featured.append(current)
    featured.sort(key=lambda m: m["rank"])
    return featured, also, plain(intro.splitlines()[0] if intro else "")


def split_md_row(line: str) -> list[str]:
    line = line.strip()
    if line.startswith("|"):
        line = line[1:]
    if line.endswith("|"):
        line = line[:-1]
    return [cell.strip() for cell in line.split("|")]


def is_separator(cells: list[str]) -> bool:
    return all(re.fullmatch(r":?-{3,}:?", c.replace(" ", "")) for c in cells if c)


def parse_how_to_watch(path: Path) -> dict:
    text = path.read_text(encoding="utf-8")
    competitions: list[dict] = []
    standout: list[dict] = []
    dropped: list[dict] = []
    notes: list[str] = []
    section = ""
    headers: list[str] = []
    for raw in text.splitlines():
        line = raw.strip()
        if line.startswith("## ") or line.startswith("### "):
            section = line.lstrip("#").strip().lower()
            headers = []
            continue
        if line.startswith("|"):
            cells = split_md_row(line)
            if not headers:
                headers = cells
                continue
            if is_separator(cells):
                continue
            row = {headers[i]: cells[i] if i < len(cells) else "" for i in range(len(headers))}
            if section.startswith("by league"):
                competitions.append(parse_competition_row(row))
            elif section.startswith("standout"):
                standout.append(parse_standout_row(row))
            elif section.startswith("dropped"):
                dropped.append(parse_standout_row(row))
            continue
        if section.startswith("notes") and line.startswith("- "):
            notes.append(plain(line[2:]))
    return {
        "fallbackRegion": "UK",
        "localeMap": {
            "en-GB": "UK",
            "en-IE": "UK",
            "en-US": "US",
            "es-US": "US",
            "en-CA": "CA",
            "fr-CA": "CA",
            "es-ES": "ES",
            "ca-ES": "ES",
            "de-DE": "DE",
            "de-AT": "DE",
            "it-IT": "IT",
            "fr-FR": "FR",
            "pt-PT": "PT",
            "pt-BR": "PT",
        },
        "languageMap": {"en": "UK", "es": "ES", "de": "DE", "it": "IT", "fr": "FR", "pt": "PT"},
        "regions": {
            "UK": "United Kingdom",
            "US": "United States",
            "CA": "Canada",
            "ES": "Spain",
            "DE": "Germany",
            "IT": "Italy",
            "FR": "France",
            "PT": "Portugal",
        },
        "competitions": competitions,
        "standout": standout,
        "dropped": dropped,
        "notes": notes,
        "checked": "31 Dec 2026",
    }


def parse_competition_row(row: dict) -> dict:
    competition = competition_name(row.get("Competition") or "")
    regions = {}
    for label, code in REGION_COLUMNS.items():
        cell = row.get(label) or ""
        outlet = plain(cell)
        shown = "TBC" if (not outlet) or outlet.lower().startswith("unconfirmed") else display_watch_text(outlet)
        unconfirmed = shown == "TBC"
        regions[code] = {
            "outlet": shown,
            "status": "unconfirmed" if unconfirmed else "verified",
            "detail": shown,
            "sources": sources_in(cell),
        }
    return {"competition": competition, "regions": regions}


def parse_standout_row(row: dict) -> dict:
    match = plain(row.get("Match") or "")
    return {
        "rank": int(row.get("#") or 0),
        "match": match,
        "US": display_watch_text(row.get("US") or ""),
        "CA": display_watch_text(row.get("Canada") or ""),
        "UK": display_watch_text(row.get("UK") or ""),
        "Europe": display_watch_text(row.get("Europe") or ""),
        "sources": sources_in(" ".join(row.values())),
    }


def attach_featured(fixtures: list[dict], featured: list[dict]) -> list[str]:
    unmatched = []
    for item in featured:
        hit = next(
            (
                f
                for f in fixtures
                if names_match(f["home"], item["home"]) and names_match(f["away"], item["away"])
            ),
            None,
        )
        if not hit and item.get("kickoffUk"):
            hit = next(
                (
                    f
                    for f in fixtures
                    if f["kickoffUk"] == item["kickoffUk"]
                    and names_match(f["home"], item["home"])
                ),
                None,
            )
        if hit:
            item["fixtureId"] = hit["id"]
            item["competition"] = hit["competition"]
            item["date"] = hit["date"]
            hit["featuredRank"] = item["rank"]
            hit["featuredStakes"] = item.get("stakes") or ""
        else:
            item["fixtureId"] = None
            unmatched.append(item["title"])
    return unmatched


def match_label_teams(label: str) -> tuple[str, str]:
    text = re.sub(r"\s*\(.*\)$", "", label or "").strip()
    parts = re.split(r"\s+v(?:s)?\s+", text, maxsplit=1, flags=re.I)
    if len(parts) != 2:
        return "", ""
    return parts[0].strip(), parts[1].strip()


def attach_standout_watch(fixtures: list[dict], standout: list[dict], dropped: list[dict] | None = None) -> None:
    by_rank = {f.get("featuredRank"): f for f in fixtures if f.get("featuredRank")}
    for row in list(standout) + list(dropped or []):
        fixture = by_rank.get(row["rank"]) if row.get("rank") else None
        if not fixture:
            home, away = match_label_teams(row.get("match") or "")
            fixture = next(
                (f for f in fixtures if names_match(f["home"], home) and names_match(f["away"], away)),
                None,
            )
        if fixture:
            fixture["standoutWatch"] = {
                "US": row["US"],
                "CA": row["CA"],
                "UK": row["UK"],
                "Europe": row["Europe"],
            }


def collect_unconfirmed(fixtures: list[dict], watch: dict) -> list[dict]:
    items = []
    for fixture in fixtures:
        if fixture.get("tbc"):
            items.append({
                "kind": "teams",
                "fixtureId": fixture["id"],
                "label": f"{fixture['competition']} final on {fixture['date']}: teams TBC",
            })
        if fixture.get("venueUnconfirmed"):
            items.append({
                "kind": "venue",
                "fixtureId": fixture["id"],
                "label": f"{fixture['home']} v {fixture['away']} ({fixture['date']}): venue TBC",
                "source": fixture.get("venueSource"),
            })
        if fixture.get("kickoffUnconfirmed"):
            items.append({
                "kind": "kickoff",
                "fixtureId": fixture["id"],
                "label": f"{fixture['home']} v {fixture['away']} ({fixture['date']}): kick-off TBC",
            })
    for row in watch.get("competitions") or []:
        for code, cell in (row.get("regions") or {}).items():
            if cell.get("status") == "unconfirmed":
                items.append({
                    "kind": "tv",
                    "label": f"{row['competition']} · {code}: TBC",
                })
            elif "TBC" in str(cell.get("outlet") or ""):
                items.append({
                    "kind": "tv-pick",
                    "label": f"{row['competition']} · {code}: {cell.get('outlet')}",
                })
    for row in (watch.get("standout") or []) + (watch.get("dropped") or []):
        for code in ("US", "CA", "UK", "Europe"):
            value = row.get(code) or ""
            if value == "TBC" or "TBC" in value:
                items.append({
                    "kind": "tv-pick",
                    "label": f"{row.get('match')} · {code}: {value}",
                })
    return items


def window_bounds(window: str) -> tuple[str, str]:
    match = WINDOW_RE.match(window)
    if not match:
        return "", ""
    start = match.group(1)
    end = f"{start[:5]}{match.group(2)}"
    return start, end


def build_window(folder: Path) -> dict:
    fixtures_path = folder / "fixtures.csv"
    featured_path = folder / "matches-to-watch.md"
    watch_path = folder / "how-to-watch.md"
    missing = [p.name for p in (fixtures_path, featured_path, watch_path) if not p.exists()]
    if missing:
        raise SystemExit(f"{folder}: missing {', '.join(missing)}")
    fixtures = parse_fixtures(fixtures_path)
    featured, also, title = parse_featured(featured_path)
    watch = parse_how_to_watch(watch_path)
    unmatched = attach_featured(fixtures, featured)
    attach_standout_watch(fixtures, watch["standout"], watch.get("dropped"))
    start, end = window_bounds(folder.name)
    clubs = sorted({f["home"] for f in fixtures} | {f["away"] for f in fixtures} - {"TBC"})
    competitions = []
    for fixture in fixtures:
        if fixture["competition"] not in competitions:
            competitions.append(fixture["competition"])
    changelog = ""
    changelog_path = folder / "changelog.md"
    if changelog_path.exists():
        changelog = changelog_path.read_text(encoding="utf-8")
    return {
        "window": folder.name,
        "from": start,
        "to": end,
        "title": title or f"Match calendar {folder.name}",
        "source": "Pitch & Purse Matchday public-data window",
        "fixtureCount": len(fixtures),
        "competitions": competitions,
        "clubs": clubs,
        "fixtures": fixtures,
        "featured": featured,
        "alsoWorthALook": also,
        "howToWatch": watch,
        "unmatchedFeatured": unmatched,
        "unconfirmed": collect_unconfirmed(fixtures, watch),
        "changelog": changelog,
    }


def write_json(path: Path, payload: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def write_manifest() -> None:
    windows = []
    for path in sorted(CAL_DIR.glob("*.json")):
        if path.name == "current.json" or not WINDOW_RE.match(path.stem):
            continue
        payload = json.loads(path.read_text(encoding="utf-8"))
        windows.append({
            "window": path.stem,
            "file": f"/data/match-calendar/{path.stem}.json",
            "from": payload.get("from"),
            "to": payload.get("to"),
            "fixtureCount": payload.get("fixtureCount"),
        })
    write_json(
        CAL_DIR / "current.json",
        {
            "windows": windows,
            "fixtureCount": sum(int(item.get("fixtureCount") or 0) for item in windows),
            "from": windows[0]["from"] if windows else None,
            "to": windows[-1]["to"] if windows else None,
        },
    )


def window_folders() -> list[Path]:
    return sorted(p for p in CAL_DIR.iterdir() if p.is_dir() and WINDOW_RE.match(p.name))


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("window_folder", nargs="?", help="Path to a window folder")
    parser.add_argument("--all", action="store_true", help="Rebuild every window folder")
    parser.add_argument("--current", action="store_true", help="Rebuild current.json from every window JSON")
    args = parser.parse_args()

    folders: list[Path]
    if args.all or not args.window_folder:
        folders = window_folders()
        if not folders:
            raise SystemExit("No window folders found in data/match-calendar/")
    else:
        folders = [Path(args.window_folder).resolve()]

    built = []
    for folder in folders:
        payload = build_window(folder)
        out = CAL_DIR / f"{folder.name}.json"
        write_json(out, payload)
        built.append(folder.name)
        unmatched = payload.get("unmatchedFeatured") or []
        print(f"Wrote {out.relative_to(ROOT)} ({payload['fixtureCount']} fixtures)")
        if unmatched:
            print("  unmatched featured:", "; ".join(unmatched))

    write_manifest()
    print("Wrote data/match-calendar/current.json")


if __name__ == "__main__":
    main()
