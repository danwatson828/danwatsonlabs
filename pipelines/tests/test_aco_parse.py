"""Value parsing. Token meanings: CMS PUF data dictionaries, linked in docs/data/aco-sources.md."""

from datetime import date

import pytest

from aco.parse import ParseError, parse_value


@pytest.mark.parametrize(
    ("raw", "kind", "want"),
    [
        ("12345", "number", 12345.0),
        ("77,947", "number", 77947.0),
        ("-2,002,678", "number", -2002678.0),
        ("$1,200.50", "number", 1200.5),
        (" 0.0757 ", "fraction", 0.0757),
        ("-9.72E-05", "fraction", -9.72e-05),  # PY2018
        ("5.50%", "percent", 0.055),
        ("8.89", "percent", 0.0889),
        ("-13.39", "percent", -0.1339),
        ("0.9932", "score_fraction", 99.32),
        ("98.08", "score_100", 98.08),
        ("92.81%", "score_100", 92.81),
        ("1", "flag", True),
        ("0", "flag", False),
        ("07/01/2012", "date", date(2012, 7, 1)),
        ("07/01/2012 0:00", "date", date(2012, 7, 1)),
        ("7/1/2019", "date", date(2019, 7, 1)),
        ("Re-Entering", "text", "Re-Entering"),
    ],
)
def test_values(raw, kind, want):
    value, reason = parse_value(raw, kind)
    assert value == pytest.approx(want) if isinstance(want, float) else value == want
    assert reason is None


@pytest.mark.parametrize(
    ("raw", "reason"),
    [
        ("*", "suppressed"),  # cell size 1-10
        ("-", "not_available"),
        ("", "blank"),
        ("N/A", "not_applicable"),
        ("P4R", "pay_for_reporting"),
        ("^", "covid_not_reported"),  # PY2020
        ("~", "covid_pay_for_reporting"),  # PY2020
    ],
)
@pytest.mark.parametrize("kind", ["number", "percent", "score_100", "flag", "date", "text"])
def test_missing_tokens_keep_their_reason(raw, reason, kind):
    assert parse_value(raw, kind) == (None, reason)


def test_a_negative_number_is_not_a_dash():
    assert parse_value("-5", "number") == (-5.0, None)


@pytest.mark.parametrize(
    ("raw", "kind"),
    [
        ("abc", "number"),
        ("nan", "number"),
        ("inf", "number"),
        ("2", "flag"),
        ("13/45/2020", "date"),
        ("5.5%", "fraction"),  # a percent sign contradicts the declared unit
        ("5.5%", "number"),
        ("0.5%", "score_fraction"),
    ],
)
def test_unexpected_values_fail(raw, kind):
    with pytest.raises(ParseError):
        parse_value(raw, kind)
