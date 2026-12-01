"""Log redaction.

Redaction happens when each LogRecord is *created* (via a record factory), so
every handler (stdout, Cloud Logging, pytest's caplog) only ever sees the
redacted message. A handler-level filter would miss handlers added later.

Two layers:
1. Pattern: anything shaped like an Anthropic key (sk-ant-...).
2. Exact: secrets registered for the current request via `register_secret`,
   held in a ContextVar so they vanish when the request's task ends.
"""

import contextvars
import logging
import re
import traceback
from collections.abc import Iterator
from contextlib import contextmanager

REDACTED = "[REDACTED]"
_KEY_PATTERN = re.compile(r"sk-ant-[A-Za-z0-9_\-]+")
_request_secrets: contextvars.ContextVar[tuple[str, ...]] = contextvars.ContextVar(
    "request_secrets", default=()
)
_installed = False


def redact(text: str) -> str:
    for secret in _request_secrets.get():
        if secret:
            text = text.replace(secret, REDACTED)
    return _KEY_PATTERN.sub(REDACTED, text)


@contextmanager
def register_secret(secret: str) -> Iterator[None]:
    """Redact `secret` from any log emitted inside this block (same task/context)."""
    token = _request_secrets.set((*_request_secrets.get(), secret))
    try:
        yield
    finally:
        _request_secrets.reset(token)


def install_redaction() -> None:
    """Wrap the global LogRecord factory. Idempotent."""
    global _installed
    if _installed:
        return
    base_factory = logging.getLogRecordFactory()

    def factory(*args: object, **kwargs: object) -> logging.LogRecord:
        record = base_factory(*args, **kwargs)
        try:
            message = record.getMessage()
        except Exception:  # malformed format args: fall back to the raw template
            message = str(record.msg)
        record.msg, record.args = redact(message), ()
        if record.exc_info:
            record.exc_text = redact("".join(traceback.format_exception(*record.exc_info)))
            record.exc_info = None
        if record.stack_info:
            record.stack_info = redact(record.stack_info)
        return record

    logging.setLogRecordFactory(factory)
    _installed = True


def configure_logging(level: int = logging.INFO) -> None:
    install_redaction()
    logging.basicConfig(level=level, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
