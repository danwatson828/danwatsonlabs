"""Read one PY Financial and Quality Results file into typed rows."""

import csv
import re
from dataclasses import dataclass, field
from pathlib import Path

from aco import schemas
from aco.parse import ParseError, Value, parse_value


class SchemaError(ValueError):
    pass


@dataclass
class Results:
    rows: list[dict[str, Value | None]] = field(default_factory=list)
    # (raw ACO id, field) -> why the value is missing
    missing: dict[tuple[str, str], str] = field(default_factory=dict)
    # in the file but not in the recorded header
    new_columns: list[str] = field(default_factory=list)


def read_results(path: Path, period: str) -> Results:
    with path.open(encoding="utf-8-sig", newline="") as f:
        reader = csv.reader(f)
        try:
            header = [c.strip() for c in next(reader)]
        except StopIteration:
            raise SchemaError(f"{path.name}: no rows") from None
        lowered = [c.lower() for c in header]
        if len(set(lowered)) != len(lowered):
            raise SchemaError(f"{path.name}: duplicate column names")
        expected = schemas.HEADERS[period]
        gone = [c for c in expected if c.lower() not in lowered]
        if gone:
            raise SchemaError(f"{path.name}: missing columns {gone}")
        known = {c.lower() for c in expected}
        result = Results(new_columns=[c for c in header if c.lower() not in known])
        cols = {
            name: (lowered.index(column.lower()), column, kind)
            for name, (column, kind) in schemas.columns(period).items()
        }
        pattern = re.compile(schemas.aco_id_pattern(period))
        seen: set[str] = set()

        for cells in reader:
            if not any(c.strip() for c in cells):
                continue
            if len(cells) != len(header):
                raise SchemaError(f"{path.name} line {reader.line_num}: wrong number of cells")
            raw_id = cells[cols["raw_aco_id"][0]].strip()
            if not pattern.fullmatch(raw_id):
                raise SchemaError(f"{path.name} line {reader.line_num}: bad ACO id {raw_id!r}")
            if raw_id in seen:
                raise SchemaError(f"{path.name}: duplicate ACO {raw_id}")
            seen.add(raw_id)

            row: dict[str, Value | None] = {"period": period, "source_file": path.name}
            for name, (index, column, kind) in cols.items():
                try:
                    row[name], reason = parse_value(cells[index], kind)
                except ParseError as error:
                    raise SchemaError(f"{path.name} {raw_id} {column}: {error}") from error
                if reason:
                    result.missing[(raw_id, name)] = reason
                    if name in schemas.REQUIRED:
                        raise SchemaError(f"{path.name} {raw_id}: {name} is {reason}")
            result.rows.append(row)
    if not result.rows:
        raise SchemaError(f"{path.name}: no rows")
    return result
