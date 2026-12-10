"""Local review API key gate; replace with user identity before shared deployment."""

import os
from secrets import compare_digest
from typing import Annotated

from fastapi import Depends, HTTPException
from fastapi.security import APIKeyHeader


_review_key_header = APIKeyHeader(name="X-Review-Key", auto_error=False)


def require_review_access(key: Annotated[str | None, Depends(_review_key_header)]) -> None:
    expected = os.getenv("REVIEW_API_KEY", "")
    if len(expected) < 16:
        raise HTTPException(503, "Review access is not configured.")
    if key is None or not compare_digest(key.encode("utf-8"), expected.encode("utf-8")):
        raise HTTPException(401, "Invalid review key.")
