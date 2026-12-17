from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime, timezone
import hashlib
import hmac
import json
from typing import Any
from urllib.parse import quote, urlparse

import httpx
from sqlalchemy.orm import Session

from app.core.security import decrypt_secret
from app.models.admin import AiProviderConfig, Brand


@dataclass
class AiToolCall:
    id: str
    name: str
    arguments: dict[str, Any]


@dataclass
class AiCompletionResult:
    content: str
    tool_calls: list[AiToolCall] = field(default_factory=list)
    provider: str = ""
    model_id: str = ""


AI_PROVIDER_PRESETS: dict[str, dict[str, Any]] = {
    "openai": {
        "label": "OpenAI",
        "default_model": "gpt-4o-mini",
        "base_url": "https://api.openai.com/v1",
        "region": "",
        "api_version": "",
        "models": ["gpt-4o-mini", "gpt-4o", "gpt-4.1", "o4-mini"],
    },
    "anthropic": {
        "label": "Anthropic Claude",
        "default_model": "claude-3-5-sonnet-latest",
        "base_url": "https://api.anthropic.com",
        "region": "",
        "api_version": "",
        "models": ["claude-3-5-sonnet-latest", "claude-3-7-sonnet-latest", "claude-3-5-haiku-latest"],
    },
    "aws_bedrock": {
        "label": "AWS Bedrock",
        "default_model": "anthropic.claude-3-5-sonnet-20241022-v2:0",
        "base_url": "",
        "region": "us-east-1",
        "api_version": "",
        "models": [
            "anthropic.claude-3-5-sonnet-20241022-v2:0",
            "anthropic.claude-3-5-haiku-20241022-v1:0",
            "amazon.nova-pro-v1:0",
        ],
    },
    "azure_foundry": {
        "label": "Azure AI Foundry / OpenAI",
        "default_model": "gpt-4o-mini",
        "base_url": "",
        "region": "",
        "api_version": "2024-10-21",
        "models": ["gpt-4o-mini", "gpt-4o", "DeepSeek-R1"],
    },
    "gemini": {
        "label": "Google Gemini",
        "default_model": "gemini-2.0-flash",
        "base_url": "https://generativelanguage.googleapis.com",
        "region": "",
        "api_version": "",
        "models": ["gemini-2.0-flash", "gemini-2.5-pro", "gemini-1.5-pro"],
    },
    "custom": {
        "label": "Custom OpenAI-Compatible (Ollama / OpenRouter / vLLM)",
        "default_model": "llama3.1",
        "base_url": "http://localhost:11434/v1",
        "region": "",
        "api_version": "",
        "models": ["llama3.1", "qwen2.5", "mistral-small"],
    },
}


def select_active_ai_provider(db: Session, brand_id: int | None = None) -> AiProviderConfig | None:
    """Return the brand-mapped AI provider if active, else the default or first active AI provider."""
    if brand_id is not None:
        brand = db.query(Brand).filter(Brand.id == brand_id).first()
        if brand and brand.ai_provider_id:
            mapped = (
                db.query(AiProviderConfig)
                .filter(AiProviderConfig.id == brand.ai_provider_id, AiProviderConfig.is_active.is_(True))
                .first()
            )
            if mapped:
                return mapped

    default_cfg = (
        db.query(AiProviderConfig)
        .filter(AiProviderConfig.is_active.is_(True), AiProviderConfig.is_default.is_(True))
        .first()
    )
    if default_cfg:
        return default_cfg

    return (
        db.query(AiProviderConfig)
        .filter(AiProviderConfig.is_active.is_(True))
        .order_by(AiProviderConfig.id.asc())
        .first()
    )


def _aws_sign(key: bytes, msg: str) -> bytes:
    return hmac.new(key, msg.encode("utf-8"), hashlib.sha256).digest()


def sign_aws_bedrock_headers(
    url: str,
    body_bytes: bytes,
    region: str,
    access_key_id: str,
    secret_access_key: str,
    session_token: str = "",
) -> dict[str, str]:
    """Generate AWS Signature Version 4 headers for Bedrock Runtime Converse API."""
    parsed = urlparse(url)
    host = parsed.netloc
    canonical_uri = quote(parsed.path or "/", safe="/-_.~")
    now = datetime.now(timezone.utc)
    amz_date = now.strftime("%Y%m%dT%H%M%SZ")
    date_stamp = now.strftime("%Y%m%d")
    payload_hash = hashlib.sha256(body_bytes).hexdigest()

    headers_to_sign = {
        "content-type": "application/json",
        "host": host,
        "x-amz-date": amz_date,
    }
    if session_token:
        headers_to_sign["x-amz-security-token"] = session_token

    sorted_keys = sorted(headers_to_sign.keys())
    canonical_headers = "".join(f"{k}:{headers_to_sign[k]}\n" for k in sorted_keys)
    signed_headers = ";".join(sorted_keys)

    canonical_request = "\n".join(
        [
            "POST",
            canonical_uri,
            parsed.query,
            canonical_headers,
            signed_headers,
            payload_hash,
        ]
    )
    credential_scope = f"{date_stamp}/{region}/bedrock/aws4_request"
    string_to_sign = "\n".join(
        [
            "AWS4-HMAC-SHA256",
            amz_date,
            credential_scope,
            hashlib.sha256(canonical_request.encode("utf-8")).hexdigest(),
        ]
    )

    k_date = _aws_sign(f"AWS4{secret_access_key}".encode("utf-8"), date_stamp)
    k_region = _aws_sign(k_date, region)
    k_service = _aws_sign(k_region, "bedrock")
    k_signing = _aws_sign(k_service, "aws4_request")
    signature = hmac.new(k_signing, string_to_sign.encode("utf-8"), hashlib.sha256).hexdigest()

    out = {
        "Content-Type": "application/json",
        "X-Amz-Date": amz_date,
        "Authorization": (
            f"AWS4-HMAC-SHA256 Credential={access_key_id}/{credential_scope}, "
            f"SignedHeaders={signed_headers}, Signature={signature}"
        ),
    }
    if session_token:
        out["X-Amz-Security-Token"] = session_token
    return out


def _complete_openai_compatible(
    cfg: AiProviderConfig,
    messages: list[dict[str, Any]],
    tools: list[dict[str, Any]] | None,
    client: httpx.Client,
) -> AiCompletionResult:
    api_key = decrypt_secret(cfg.api_key_secret)
    temp = cfg.temperature if cfg.temperature is not None else 0.4
    max_tok = cfg.max_tokens if cfg.max_tokens is not None else 1200
    raw_base = (cfg.base_url or "").strip()
    raw_dep = (cfg.deployment_name or "").strip()
    if cfg.provider == "azure_foundry":
        base = raw_base.rstrip("/")
        api_ver = (cfg.api_version or "").strip() or "2024-10-21"
        if "/models" in base and not raw_dep:
            url = f"{base}/chat/completions?api-version={api_ver}"
        elif raw_dep:
            url = f"{base}/openai/deployments/{raw_dep}/chat/completions?api-version={api_ver}"
        else:
            url = f"{base}/models/chat/completions?api-version={api_ver}"
        headers = {"Content-Type": "application/json", "api-key": api_key}
        if api_key.startswith("Bearer "):
            headers["Authorization"] = api_key
    else:
        base = (raw_base or "https://api.openai.com/v1").rstrip("/")
        url = base if base.endswith("/chat/completions") else f"{base}/chat/completions"
        headers = {"Content-Type": "application/json"}
        if api_key:
            headers["Authorization"] = f"Bearer {api_key}"

    payload: dict[str, Any] = {
        "model": cfg.model_id,
        "messages": messages,
        "temperature": temp,
        "max_tokens": max_tok,
    }
    if tools:
        payload["tools"] = tools

    resp = client.post(url, json=payload, headers=headers)
    resp.raise_for_status()
    data = resp.json()
    choice = (data.get("choices") or [{}])[0]
    msg = choice.get("message", {})
    parsed_calls: list[AiToolCall] = []
    for tc in msg.get("tool_calls") or []:
        fn = tc.get("function") or {}
        raw_args = fn.get("arguments", "{}")
        try:
            args = json.loads(raw_args) if isinstance(raw_args, str) else dict(raw_args)
        except json.JSONDecodeError:
            args = {}
        parsed_calls.append(
            AiToolCall(id=str(tc.get("id", "tc_1")), name=str(fn.get("name", "")), arguments=args)
        )
    return AiCompletionResult(
        content=str(msg.get("content") or ""),
        tool_calls=parsed_calls,
        provider=cfg.provider,
        model_id=cfg.model_id,
    )


def _complete_anthropic(
    cfg: AiProviderConfig,
    messages: list[dict[str, Any]],
    tools: list[dict[str, Any]] | None,
    client: httpx.Client,
) -> AiCompletionResult:
    api_key = decrypt_secret(cfg.api_key_secret)
    temp = cfg.temperature if cfg.temperature is not None else 0.4
    max_tok = cfg.max_tokens if cfg.max_tokens is not None else 1200
    base = ((cfg.base_url or "").strip() or "https://api.anthropic.com").rstrip("/")
    url = f"{base}/v1/messages"

    system_parts = [str(m.get("content", "")) for m in messages if m.get("role") == "system"]
    chat_msgs = [
        {"role": "assistant" if m.get("role") == "assistant" else "user", "content": str(m.get("content", ""))}
        for m in messages
        if m.get("role") != "system"
    ]
    payload: dict[str, Any] = {
        "model": cfg.model_id,
        "max_tokens": max_tok,
        "temperature": temp,
        "messages": chat_msgs or [{"role": "user", "content": "Hello"}],
    }
    if system_parts:
        payload["system"] = "\n".join(system_parts)
    if tools:
        payload["tools"] = [
            {
                "name": t["function"]["name"],
                "description": t["function"].get("description", ""),
                "input_schema": t["function"].get("parameters", {"type": "object", "properties": {}}),
            }
            for t in tools
            if "function" in t
        ]

    headers = {
        "Content-Type": "application/json",
        "x-api-key": api_key,
        "anthropic-version": "2023-06-01",
    }
    resp = client.post(url, json=payload, headers=headers)
    resp.raise_for_status()
    data = resp.json()

    text_chunks: list[str] = []
    parsed_calls: list[AiToolCall] = []
    for block in data.get("content") or []:
        btype = block.get("type")
        if btype == "text":
            text_chunks.append(str(block.get("text", "")))
        elif btype == "tool_use":
            parsed_calls.append(
                AiToolCall(
                    id=str(block.get("id", "tc_1")),
                    name=str(block.get("name", "")),
                    arguments=dict(block.get("input") or {}),
                )
            )
    return AiCompletionResult(
        content="\n".join(text_chunks).strip(),
        tool_calls=parsed_calls,
        provider=cfg.provider,
        model_id=cfg.model_id,
    )


def _complete_aws_bedrock(
    cfg: AiProviderConfig,
    messages: list[dict[str, Any]],
    tools: list[dict[str, Any]] | None,
    client: httpx.Client,
) -> AiCompletionResult:
    region = (cfg.region or "").strip() or "us-east-1"
    secret_key = decrypt_secret(cfg.extra_secret) or decrypt_secret(cfg.api_key_secret)
    access_key = (cfg.access_key_id or "").strip()
    temp = cfg.temperature if cfg.temperature is not None else 0.4
    max_tok = cfg.max_tokens if cfg.max_tokens is not None else 1200
    if not access_key or not secret_key:
        raise ValueError("AWS Bedrock requires Access Key ID and Secret Access Key.")

    url = f"https://bedrock-runtime.{region}.amazonaws.com/model/{quote(cfg.model_id, safe='')}/converse"
    system_blocks = [{"text": str(m.get("content", ""))} for m in messages if m.get("role") == "system"]
    converse_msgs = [
        {
            "role": "assistant" if m.get("role") == "assistant" else "user",
            "content": [{"text": str(m.get("content", ""))}],
        }
        for m in messages
        if m.get("role") != "system"
    ]
    payload: dict[str, Any] = {
        "messages": converse_msgs or [{"role": "user", "content": [{"text": "Hello"}]}],
        "inferenceConfig": {"maxTokens": max_tok, "temperature": temp},
    }
    if system_blocks:
        payload["system"] = system_blocks
    if tools:
        payload["toolConfig"] = {
            "tools": [
                {
                    "toolSpec": {
                        "name": t["function"]["name"],
                        "description": t["function"].get("description", ""),
                        "inputSchema": {"json": t["function"].get("parameters", {"type": "object"})},
                    }
                }
                for t in tools
                if "function" in t
            ]
        }

    body_bytes = json.dumps(payload, separators=(",", ":")).encode("utf-8")
    headers = sign_aws_bedrock_headers(url, body_bytes, region, access_key, secret_key)
    resp = client.post(url, content=body_bytes, headers=headers)
    resp.raise_for_status()
    data = resp.json()

    out_msg = (data.get("output") or {}).get("message") or {}
    text_chunks: list[str] = []
    parsed_calls: list[AiToolCall] = []
    for block in out_msg.get("content") or []:
        if "text" in block:
            text_chunks.append(str(block["text"]))
        elif "toolUse" in block:
            tu = block["toolUse"]
            parsed_calls.append(
                AiToolCall(
                    id=str(tu.get("toolUseId", "tc_1")),
                    name=str(tu.get("name", "")),
                    arguments=dict(tu.get("input") or {}),
                )
            )
    return AiCompletionResult(
        content="\n".join(text_chunks).strip(),
        tool_calls=parsed_calls,
        provider=cfg.provider,
        model_id=cfg.model_id,
    )


def _complete_gemini(
    cfg: AiProviderConfig,
    messages: list[dict[str, Any]],
    client: httpx.Client,
) -> AiCompletionResult:
    api_key = decrypt_secret(cfg.api_key_secret)
    temp = cfg.temperature if cfg.temperature is not None else 0.4
    max_tok = cfg.max_tokens if cfg.max_tokens is not None else 1200
    base = ((cfg.base_url or "").strip() or "https://generativelanguage.googleapis.com").rstrip("/")
    url = f"{base}/v1beta/models/{cfg.model_id}:generateContent?key={quote(api_key)}"
    system_parts = [str(m.get("content", "")) for m in messages if m.get("role") == "system"]
    contents = [
        {
            "role": "model" if m.get("role") == "assistant" else "user",
            "parts": [{"text": str(m.get("content", ""))}],
        }
        for m in messages
        if m.get("role") != "system"
    ]
    payload: dict[str, Any] = {
        "contents": contents or [{"role": "user", "parts": [{"text": "Hello"}]}],
        "generationConfig": {"temperature": temp, "maxOutputTokens": max_tok},
    }
    if system_parts:
        payload["systemInstruction"] = {"parts": [{"text": "\n".join(system_parts)}]}

    resp = client.post(url, json=payload, headers={"Content-Type": "application/json"})
    resp.raise_for_status()
    data = resp.json()
    cands = data.get("candidates") or [{}]
    parts = ((cands[0].get("content") or {}).get("parts")) or []
    text = "\n".join(str(p.get("text", "")) for p in parts if "text" in p).strip()
    return AiCompletionResult(content=text, provider=cfg.provider, model_id=cfg.model_id)


def complete_chat(
    cfg: AiProviderConfig,
    messages: list[dict[str, Any]],
    tools: list[dict[str, Any]] | None = None,
    http_client: httpx.Client | None = None,
) -> AiCompletionResult:
    """Execute a unified chat completion against the configured AI provider."""
    owns_client = http_client is None
    client = http_client or httpx.Client(timeout=20.0)
    try:
        if cfg.provider in {"openai", "azure_foundry", "custom"}:
            return _complete_openai_compatible(cfg, messages, tools, client)
        if cfg.provider == "anthropic":
            return _complete_anthropic(cfg, messages, tools, client)
        if cfg.provider == "aws_bedrock":
            return _complete_aws_bedrock(cfg, messages, tools, client)
        if cfg.provider == "gemini":
            return _complete_gemini(cfg, messages, client)
        raise ValueError(f"Unsupported AI provider: {cfg.provider}")
    finally:
        if owns_client:
            client.close()
