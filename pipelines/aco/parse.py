"""Turn one CMS cell into a value, or None plus the reason it is missing.

Units are declared per period in schemas.py and never guessed from the value.
"""

import math
import re
from datetime import date, datetime

# Meanings: CMS PUF data dictionaries, linked in docs/data/aco-sources.md.
MISSING = {
    "": "blank",
    "*": "suppressed",  # cell size 1-10, or one that would reveal it
    "-": "not_available",  # not applicable or not reported; CMS uses one token for both
    "N/A": "not_applicable",
    "P4R": "pay_for_reporting",
    "^": "covid_not_reported",
    "~": "covid_pay_for_reporting",
}
PERCENT_SIGN_OK = {"percent", "score_100"}
SCALE = {"number": 1, "fraction": 1, "percent": 0.01, "score_100": 1, "score_fraction": 100}
NUMBER = re.compile(r"-?(\d+(,\d{3})*|\d*)(\.\d+)?(E[-+]\d{1,2})?")

Value = float | bool | date | str


class ParseError(ValueError):
    pass


def parse_value(raw: str, kind: str) -> tuple[Value | None, str | None]:
    text = raw.strip()
    if text in MISSING:
        return None, MISSING[text]
    if kind == "text":
        return text, None
    if kind == "flag":
        if text not in {"0", "1"}:
            raise ParseError(f"{text!r} is not a 0/1 flag")
        return text == "1", None
    if kind == "date":
        try:
            return datetime.strptime(text.removesuffix(" 0:00"), "%m/%d/%Y").date(), None
        except ValueError as error:
            raise ParseError(f"{text!r} is not a date") from error

    body = text.replace("$", "", 1)
    if body.endswith("%"):
        if kind not in PERCENT_SIGN_OK:
            raise ParseError(f"{text!r} has a percent sign but its unit is {kind}")
        body = body[:-1]
    if not NUMBER.fullmatch(body) or not any(c.isdigit() for c in body):
        raise ParseError(f"{text!r} is not a number")
    value = float(body.replace(",", ""))
    if not math.isfinite(value):
        raise ParseError(f"{text!r} is not finite")
    return round(value * SCALE[kind], 10), None
