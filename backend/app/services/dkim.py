from __future__ import annotations

import base64
from email.parser import BytesParser
from email.policy import default as default_policy
import hashlib
import re
import subprocess
import tempfile
from pathlib import Path


def _extract_pub_b64_from_pem(public_pem: str) -> str:
    lines = [
        line.strip()
        for line in public_pem.splitlines()
        if line.strip() and not line.strip().startswith("-----")
    ]
    return "".join(lines)


def generate_dkim_keypair() -> tuple[str, str, str]:
    """Generate a 2048-bit RSA DKIM keypair and return (private_pem, public_pem, dns_txt_value)."""
    try:
        from cryptography.hazmat.primitives import serialization  # type: ignore[import-not-found]
        from cryptography.hazmat.primitives.asymmetric import rsa  # type: ignore[import-not-found]

        private_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
        private_pem = private_key.private_bytes(
            encoding=serialization.Encoding.PEM,
            format=serialization.PrivateFormat.PKCS8,
            encryption_algorithm=serialization.NoEncryption(),
        ).decode("ascii")
        public_pem = private_key.public_key().public_bytes(
            encoding=serialization.Encoding.PEM,
            format=serialization.PublicFormat.SubjectPublicKeyInfo,
        ).decode("ascii")
    except ImportError:
        with tempfile.TemporaryDirectory() as tmpdir:
            priv_path = Path(tmpdir) / "dkim_priv.pem"
            pub_path = Path(tmpdir) / "dkim_pub.pem"
            subprocess.run(
                ["openssl", "genrsa", "-out", str(priv_path), "2048"],
                check=True,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
            subprocess.run(
                ["openssl", "rsa", "-in", str(priv_path), "-pubout", "-out", str(pub_path)],
                check=True,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
            private_pem = priv_path.read_text(encoding="ascii")
            public_pem = pub_path.read_text(encoding="ascii")

    pub_b64 = _extract_pub_b64_from_pem(public_pem)
    dns_txt = f"v=DKIM1; k=rsa; p={pub_b64}"
    return private_pem, public_pem, dns_txt


def _rsa_sha256_sign(data: bytes, private_pem: str) -> bytes:
    try:
        from cryptography.hazmat.primitives import hashes, serialization  # type: ignore[import-not-found]
        from cryptography.hazmat.primitives.asymmetric import padding  # type: ignore[import-not-found]

        key = serialization.load_pem_private_key(private_pem.encode("ascii"), password=None)
        return key.sign(data, padding.PKCS1v15(), hashes.SHA256())  # type: ignore[union-attr]
    except ImportError:
        with tempfile.TemporaryDirectory() as tmpdir:
            priv_path = Path(tmpdir) / "key.pem"
            priv_path.write_text(private_pem, encoding="ascii")
            proc = subprocess.run(
                ["openssl", "dgst", "-sha256", "-sign", str(priv_path)],
                input=data,
                capture_output=True,
                check=True,
            )
            return proc.stdout


def _canonicalize_relaxed_body(body_bytes: bytes) -> bytes:
    text = body_bytes.decode("utf-8", errors="replace").replace("\r\n", "\n").replace("\r", "\n")
    lines = []
    for line in text.split("\n"):
        collapsed = re.sub(r"[ \t]+", " ", line.rstrip(" \t"))
        lines.append(collapsed)
    while lines and lines[-1] == "":
        lines.pop()
    if not lines:
        return b"\r\n"
    return ("\r\n".join(lines) + "\r\n").encode("utf-8")


def _canonicalize_relaxed_header(name: str, value: str) -> str:
    unfolded = re.sub(r"\r?\n[ \t]+", " ", value)
    collapsed = re.sub(r"[ \t]+", " ", unfolded).strip()
    return f"{name.lower()}:{collapsed}"


def build_dkim_signature_header(
    raw_message_bytes: bytes,
    domain: str,
    selector: str,
    private_pem: str,
) -> str:
    """Compute an RFC 6376 DKIM-Signature header value (relaxed/relaxed rsa-sha256)."""
    if b"\r\n\r\n" in raw_message_bytes:
        _, body_raw = raw_message_bytes.split(b"\r\n\r\n", 1)
    elif b"\n\n" in raw_message_bytes:
        _, body_raw = raw_message_bytes.split(b"\n\n", 1)
    else:
        body_raw = b""

    canon_body = _canonicalize_relaxed_body(body_raw)
    bh_b64 = base64.b64encode(hashlib.sha256(canon_body).digest()).decode("ascii")

    parsed = BytesParser(policy=default_policy).parsebytes(raw_message_bytes)
    target_headers = ["from", "to", "subject", "reply-to"]
    present_names: list[str] = []
    canon_header_lines: list[str] = []
    for hname in target_headers:
        val = parsed.get(hname)
        if val:
            present_names.append(hname)
            canon_header_lines.append(_canonicalize_relaxed_header(hname, str(val)))

    if not present_names:
        present_names = ["from"]

    h_list = ":".join(present_names)
    dkim_unsigned = (
        f"v=1; a=rsa-sha256; c=relaxed/relaxed; d={domain.strip().lower()}; "
        f"s={selector.strip()}; h={h_list}; bh={bh_b64}; b="
    )
    signing_input = (
        "\r\n".join(canon_header_lines + [_canonicalize_relaxed_header("dkim-signature", dkim_unsigned)])
    ).encode("utf-8")

    sig_b64 = base64.b64encode(_rsa_sha256_sign(signing_input, private_pem)).decode("ascii")
    return f"{dkim_unsigned}{sig_b64}"
