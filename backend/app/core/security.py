import base64
import hashlib
import hmac
import json
import secrets
import time
from typing import Any

from app.core.config import settings


def hash_password(password: str) -> str:
    """Hash a password with a per-secret random salt using PBKDF2-HMAC-SHA256."""
    salt = secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), 120_000).hex()
    return f"pbkdf2_sha256${salt}${digest}"


def verify_password(password: str, stored_hash: str) -> bool:
    """Verify a plaintext password against a stored PBKDF2-HMAC-SHA256 hash."""
    if not stored_hash or "$" not in stored_hash:
        return False
    parts = stored_hash.split("$", 2)
    if len(parts) != 3 or parts[0] != "pbkdf2_sha256":
        return False
    _, salt, expected_hex = parts
    computed = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), 120_000).hex()
    return hmac.compare_digest(computed, expected_hex)


def generate_api_key() -> str:
    """Generate a prefixed random API key."""
    return f"inbx_live_{secrets.token_urlsafe(24)}"


def _b64url_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _b64url_decode(data: str) -> bytes:
    padding = "=" * (-len(data) % 4)
    return base64.urlsafe_b64decode(f"{data}{padding}".encode("ascii"))


def create_access_token(claims: dict[str, Any], expires_minutes: int | None = None) -> str:
    """Create a signed HS256 JWT access token."""
    ttl = expires_minutes or settings.access_token_ttl_minutes
    now_ts = int(time.time())
    payload = {
        **claims,
        "iat": now_ts,
        "exp": now_ts + (ttl * 60),
    }
    header_b64 = _b64url_encode(json.dumps({"alg": "HS256", "typ": "JWT"}, separators=(",", ":")).encode("utf-8"))
    payload_b64 = _b64url_encode(json.dumps(payload, separators=(",", ":")).encode("utf-8"))
    signing_input = f"{header_b64}.{payload_b64}".encode("ascii")
    sig = hmac.new(settings.secret_key.encode("utf-8"), signing_input, hashlib.sha256).digest()
    return f"{header_b64}.{payload_b64}.{_b64url_encode(sig)}"


def decode_access_token(token: str) -> dict[str, Any] | None:
    """Validate signature and expiration of an HS256 JWT token."""
    try:
        header_b64, payload_b64, sig_b64 = token.split(".", 2)
        signing_input = f"{header_b64}.{payload_b64}".encode("ascii")
        expected_sig = hmac.new(settings.secret_key.encode("utf-8"), signing_input, hashlib.sha256).digest()
        provided_sig = _b64url_decode(sig_b64)
        if not hmac.compare_digest(expected_sig, provided_sig):
            return None
        payload = json.loads(_b64url_decode(payload_b64).decode("utf-8"))
        if not isinstance(payload, dict):
            return None
        exp = int(payload.get("exp", 0))
        if exp and exp < int(time.time()):
            return None
        return payload
    except Exception:
        return None


def _derive_stream(enc_key: bytes, nonce: bytes, length: int) -> bytes:
    out = bytearray()
    counter = 0
    while len(out) < length:
        block = hmac.new(enc_key, nonce + counter.to_bytes(4, "big"), hashlib.sha256).digest()
        out.extend(block)
        counter += 1
    return bytes(out[:length])


def encrypt_secret(plaintext: str) -> str:
    """Encrypt sensitive credentials (e.g. SMTP secrets) at rest using authenticated HMAC-CTR."""
    if not plaintext:
        return ""
    if plaintext.startswith("enc_v1$"):
        return plaintext
    master = settings.secret_key.encode("utf-8")
    enc_key = hmac.new(master, b"inboxy-secret-enc-v1", hashlib.sha256).digest()
    mac_key = hmac.new(master, b"inboxy-secret-mac-v1", hashlib.sha256).digest()

    nonce = secrets.token_bytes(16)
    raw = plaintext.encode("utf-8")
    keystream = _derive_stream(enc_key, nonce, len(raw))
    cipher = bytes(a ^ b for a, b in zip(raw, keystream))
    tag = hmac.new(mac_key, nonce + cipher, hashlib.sha256).digest()
    return f"enc_v1${_b64url_encode(nonce)}${_b64url_encode(cipher)}${_b64url_encode(tag)}"


def decrypt_secret(ciphertext: str) -> str:
    """Decrypt an `enc_v1$` credential; falls back to returning plaintext for legacy rows."""
    if not ciphertext:
        return ""
    if not ciphertext.startswith("enc_v1$"):
        return ciphertext
    try:
        _, nonce_b64, cipher_b64, tag_b64 = ciphertext.split("$", 3)
        nonce = _b64url_decode(nonce_b64)
        cipher = _b64url_decode(cipher_b64)
        tag = _b64url_decode(tag_b64)
    except Exception:
        return ""

    master = settings.secret_key.encode("utf-8")
    enc_key = hmac.new(master, b"inboxy-secret-enc-v1", hashlib.sha256).digest()
    mac_key = hmac.new(master, b"inboxy-secret-mac-v1", hashlib.sha256).digest()
    expected_tag = hmac.new(mac_key, nonce + cipher, hashlib.sha256).digest()
    if not hmac.compare_digest(expected_tag, tag):
        return ""

    keystream = _derive_stream(enc_key, nonce, len(cipher))
    return bytes(a ^ b for a, b in zip(cipher, keystream)).decode("utf-8", errors="ignore")


def mask_secret(plaintext_or_encrypted: str, visible_suffix: int = 4) -> str:
    """Return a masked display string preserving only a short trailing suffix."""
    raw = decrypt_secret(plaintext_or_encrypted) if plaintext_or_encrypted else ""
    if not raw:
        return ""
    if len(raw) <= visible_suffix + 2:
        return "*" * len(raw)
    return f"***{raw[-visible_suffix:]}"
