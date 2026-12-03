"""One vocabulary for IDs, years, tracks, states and labels across every period."""

import csv
import re
from datetime import date
from pathlib import Path

import openpyxl

from aco import schemas


class NormalizeError(ValueError):
    pass


_TRACK_FLAGS = {
    "track_1": "TRACK_1",
    "track_2": "TRACK_2",
    "track_3": "TRACK_3",
    "track_1_plus": "TRACK_1_PLUS",
    **{f"basic_{x.lower()}": f"BASIC_{x}" for x in "ABCDE"},
    "enhanced": "ENHANCED",
}
_TRACK_CODES = {**{x: f"BASIC_{x}" for x in "ABCDE"}, "EN": "ENHANCED"}
# PY2013 length by start date (CMS 2013-2020 dictionary).
_MONTHS_2013 = {date(2012, 4, 1): 21, date(2012, 7, 1): 18, date(2013, 1, 1): 12}

# Keys are lower case with everything but letters removed.
_LABELS = {
    "agreement_type": {
        "initial": "initial",
        "renewal": "renewal",
        "reentering": "re_entering",
    },
    "risk_model": {"onesided": "one_sided", "twosided": "two_sided"},
    "assignment": {"prospective": "prospective", "retrospective": "retrospective"},
    "revenue_category": {"highrevenue": "high", "lowrevenue": "low"},
    "adjustment_category": {
        "regionaladjustment": "regional",
        "priorsavingsadjustment": "prior_savings",
        "populationadjustment": "population",
        "noadjustment": "none",
    },
}

_STATES = """Alabama AL|Alaska AK|Arizona AZ|Arkansas AR|California CA|Colorado CO|Connecticut CT|
Delaware DE|District of Columbia DC|Florida FL|Georgia GA|Guam GU|Hawaii HI|Idaho ID|Illinois IL|
Indiana IN|Iowa IA|Kansas KS|Kentucky KY|Louisiana LA|Maine ME|Maryland MD|Massachusetts MA|
Michigan MI|Minnesota MN|Mississippi MS|Missouri MO|Montana MT|Nebraska NE|Nevada NV|
New Hampshire NH|New Jersey NJ|New Mexico NM|New York NY|North Carolina NC|North Dakota ND|
Northern Mariana Islands MP|Ohio OH|Oklahoma OK|Oregon OR|Pennsylvania PA|Puerto Rico PR|
Rhode Island RI|South Carolina SC|South Dakota SD|Tennessee TN|Texas TX|Utah UT|Vermont VT|
Virgin Islands VI|Virginia VA|Washington WA|West Virginia WV|Wisconsin WI|Wyoming WY"""
STATE_CODES = {}
for _entry in _STATES.replace("\n", "").split("|"):
    _name, _code = _entry.rsplit(" ", 1)
    STATE_CODES |= {_name.lower(): _code, _code.lower(): _code}

_DROPPED = {*_TRACK_FLAGS, "current_track", "earned_savings_2013", "owed_losses_2013"}
_DROPPED |= {"six_month_participation", "raw_aco_id", "aco_name"}
_LEADING = ["aco_id", "raw_aco_id", "aco_name", "performance_year", "period", "months"]
_LEADING += ["quality_regime", "track", "beneficiary_states", "service_area_states"]


def _output_fields() -> list[str]:
    fields = list(_LEADING)
    for period in schemas.PERIODS:
        for name in schemas.columns(period):
            if name not in _DROPPED and name not in fields:
                fields.append(name)
    return [*fields, "source_file"]


# The only columns that reach clean data.
OUTPUT_FIELDS = _output_fields()


def read_crosswalk(path: Path) -> dict[str, str]:
    """Legacy ACO_NUM -> current ACO_ID."""
    book = openpyxl.load_workbook(path, read_only=True)
    out: dict[str, str] = {}
    for sheet in book.worksheets:
        rows = sheet.iter_rows(values_only=True)
        if next(rows, (None,))[0] != "ACO_ID":
            continue
        for new, _start, old, *_ in rows:
            if new is None and old is None:
                continue
            new, old = str(new).strip(), str(old).strip()
            if not (re.fullmatch(r"A\d{4}", new) and re.fullmatch(r"A\d{5}", old)):
                raise NormalizeError(f"crosswalk: bad pair {new!r}, {old!r}")
            if old in out or new in out.values():
                raise NormalizeError(f"crosswalk: {new} / {old} appears twice")
            out[old] = new
    book.close()
    if not out:
        raise NormalizeError("crosswalk: no rows found")
    return out


def read_roster(path: Path) -> dict[str, str]:
    """ACO_ID -> service area. Contact columns are never read into the result."""
    with path.open(encoding="utf-8-sig", newline="") as f:
        return {r["aco_id"].strip(): r["aco_service_area"].strip() for r in csv.DictReader(f)}


def _states(text: str | None) -> list[str] | None:
    if not text:
        return None
    codes = []
    for part in filter(None, (p.strip() for p in text.split(","))):
        if part.lower() not in STATE_CODES:
            raise NormalizeError(f"unknown state {part!r}")
        codes.append(STATE_CODES[part.lower()])
    return codes


def _track(row: dict) -> str:
    if row["period"] == "2013":  # only a Track 2 flag exists
        return "TRACK_2" if row["track_2"] else "TRACK_1"
    if row.get("current_track") is not None:
        if row["current_track"] not in _TRACK_CODES:
            raise NormalizeError(f"{row['raw_aco_id']}: unknown track {row['current_track']!r}")
        return _TRACK_CODES[row["current_track"]]
    on = [name for flag, name in _TRACK_FLAGS.items() if row.get(flag)]
    if len(on) != 1:
        raise NormalizeError(f"{row['raw_aco_id']} {row['period']}: expected one track, got {on}")
    return on[0]


def _months(row: dict) -> int:
    if row["period"] == "2013":
        start = row["initial_start_date"]
        if start not in _MONTHS_2013:
            raise NormalizeError(f"{row['raw_aco_id']}: unexpected PY2013 start {start}")
        return _MONTHS_2013[start]
    if row["period"] == "2019A":
        return 6
    return 6 if row.get("six_month_participation") else 12


def _regime(year: int) -> str:
    return "2013-2020" if year <= 2020 else "2021-2023" if year <= 2023 else "2024+"


def normalize_row(
    row: dict, crosswalk: dict[str, str], service_areas: dict[tuple[str, str], str]
) -> dict:
    period, raw_id = row["period"], row["raw_aco_id"]
    aco_id = raw_id
    if period <= "2017":
        if raw_id not in crosswalk:
            raise NormalizeError(f"{raw_id} ({period}) is not in the crosswalk")
        aco_id = crosswalk[raw_id]

    out = {name: row.get(name) for name in OUTPUT_FIELDS}
    year = int(period[:4])
    out |= {
        "aco_id": aco_id,
        "performance_year": year,
        "months": _months(row),
        "quality_regime": _regime(year),
        "track": _track(row),
        "beneficiary_states": _states(row.get("beneficiary_states")),
        "service_area_states": _states(service_areas.get((period, aco_id))),
    }
    if period == "2013":
        saved, owed = row.get("earned_savings_2013"), row.get("owed_losses_2013")
        out["earned_savings_loss"] = None if saved is None else saved + (owed or 0)
    for name, labels in _LABELS.items():
        if out[name] is not None:
            key = re.sub("[^a-z]", "", out[name].lower())
            if key not in labels:
                raise NormalizeError(f"{raw_id} ({period}): unknown {name} {out[name]!r}")
            out[name] = labels[key]
    return out
