import hashlib
import secrets


def hash_password(password: str) -> str:
    """Hash a password with a per-secret random salt using PBKDF2-HMAC-SHA256."""
    salt = secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), 120_000).hex()
    return f"pbkdf2_sha256${salt}${digest}"


def generate_api_key() -> str:
    """Generate a prefixed random API key."""
    return f"inbx_live_{secrets.token_urlsafe(24)}"
