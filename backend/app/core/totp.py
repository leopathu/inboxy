from __future__ import annotations

import base64
import hashlib
import hmac
import secrets
import struct
import time
from urllib.parse import quote


def generate_totp_secret(num_bytes: int = 20) -> str:
    """Generate a base32-encoded TOTP shared secret (RFC 6238)."""
    raw = secrets.token_bytes(num_bytes)
    return base64.b32encode(raw).decode("ascii").rstrip("=")


def _normalize_b32(secret: str) -> bytes:
    cleaned = secret.strip().replace(" ", "").upper()
    pad = "=" * (-len(cleaned) % 8)
    return base64.b32decode(f"{cleaned}{pad}", casefold=True)


def compute_totp_code(secret: str, for_time: int | None = None, step_seconds: int = 30, digits: int = 6) -> str:
    """Compute the 6-digit RFC 6238 TOTP code for a given timestamp."""
    ts = int(time.time()) if for_time is None else int(for_time)
    counter = ts // step_seconds
    key = _normalize_b32(secret)
    msg = struct.pack(">Q", counter)
    digest = hmac.new(key, msg, hashlib.sha1).digest()
    offset = digest[-1] & 0x0F
    code_int = struct.unpack(">I", digest[offset : offset + 4])[0] & 0x7FFFFFFF
    return str(code_int % (10**digits)).zfill(digits)


def verify_totp_code(secret: str, code: str, window: int = 1, step_seconds: int = 30) -> bool:
    """Validate a 6-digit TOTP code allowing +/- window steps for clock drift."""
    cleaned = code.strip().replace(" ", "")
    if not cleaned.isdigit() or len(cleaned) != 6 or not secret.strip():
        return False
    now_ts = int(time.time())
    try:
        for delta in range(-window, window + 1):
            candidate = compute_totp_code(secret, for_time=now_ts + (delta * step_seconds), step_seconds=step_seconds)
            if hmac.compare_digest(candidate, cleaned):
                return True
    except Exception:
        return False
    return False


def build_otpauth_uri(secret: str, account_email: str, issuer: str = "Inboxy") -> str:
    """Build an authenticator app otpauth:// provisioning URI."""
    safe_issuer = quote(issuer.strip() or "Inboxy")
    safe_account = quote(account_email.strip())
    return f"otpauth://totp/{safe_issuer}:{safe_account}?secret={secret}&issuer={safe_issuer}&algorithm=SHA1&digits=6&period=30"
