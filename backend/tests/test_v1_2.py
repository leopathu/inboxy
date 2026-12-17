from __future__ import annotations

import email
import hashlib
import hmac
import json
from datetime import timedelta
from pathlib import Path

import httpx
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.core.config import settings
from app.core.rate_limit import login_rate_limiter, subscribe_rate_limiter
from app.core.totp import compute_totp_code
from app.db.database import Base, get_db
from app.db.seed import seed_database
from app.main import create_app
from app.models.admin import (
    AutomationEnrollment,
    BrandAutomation,
    BrandCampaign,
    BrandList,
    BrandSendingDomain,
    BrandSubscriber,
    BrandWebhookEndpoint,
    EmailSendJob,
    User,
    WebhookDeliveryLog,
    utc_now,
)
from app.services.ai_gateway import AiCompletionResult, complete_chat, sign_aws_bedrock_headers
from app.services.delivery import build_outbound_email_message, process_pending_deliveries
from app.services.webhooks_outbound import dispatch_brand_webhook_event


@pytest.fixture()
def v12_app_env(tmp_path: Path):
    original_worker_flag = settings.smtp_delivery_enabled
    settings.smtp_delivery_enabled = False
    login_rate_limiter.reset()
    subscribe_rate_limiter.reset()

    db_file = tmp_path / "test_v1_2.db"
    engine = create_engine(f"sqlite:///{db_file}", connect_args={"check_same_thread": False})
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    Base.metadata.create_all(bind=engine)

    with TestingSessionLocal() as db:
        seed_database(db)

    def override_get_db():
        db = TestingSessionLocal()
        try:
            yield db
        finally:
            db.close()

    app = create_app()
    app.dependency_overrides[get_db] = override_get_db

    try:
        with TestClient(app) as test_client:
            login_resp = test_client.post(
                "/api/v1/auth/login",
                json={"email": "maya.lin@inboxy.dev", "password": "AdminPortal#2026"},
            )
            assert login_resp.status_code == 200
            yield test_client, TestingSessionLocal
    finally:
        settings.smtp_delivery_enabled = original_worker_flag
        login_rate_limiter.reset()
        subscribe_rate_limiter.reset()


def test_ai_providers_crud_presets_sigv4_and_mocked_chat(v12_app_env) -> None:
    client, SessionLocal = v12_app_env

    # 1. Presets list includes OpenAI, Anthropic, AWS Bedrock, Azure Foundry, Gemini, Custom
    presets_resp = client.get("/api/v1/system-settings/ai-providers/presets")
    assert presets_resp.status_code == 200
    presets = presets_resp.json()
    for provider in ("openai", "anthropic", "aws_bedrock", "azure_foundry", "gemini", "custom"):
        assert provider in presets

    # 2. Create OpenAI provider & verify secret masking
    create_resp = client.post(
        "/api/v1/system-settings/ai-providers",
        json={
            "name": "Primary OpenAI",
            "provider": "openai",
            "model_id": "gpt-4o-mini",
            "api_key": "sk-test-1234567890abcd",
            "is_default": True,
            "is_active": True,
        },
    )
    assert create_resp.status_code == 201
    openai_cfg = create_resp.json()
    assert openai_cfg["has_api_key"] is True
    assert openai_cfg["api_key_masked"] == "***abcd"
    assert "sk-test" not in json.dumps(openai_cfg)

    # 3. Create AWS Bedrock provider & verify SigV4 signing headers
    bedrock_resp = client.post(
        "/api/v1/system-settings/ai-providers",
        json={
            "name": "Bedrock Claude",
            "provider": "aws_bedrock",
            "model_id": "anthropic.claude-3-5-sonnet-20241022-v2:0",
            "region": "us-east-1",
            "access_key_id": "AKIAEXAMPLEKEY123",
            "api_key": "secret-access-key-xyz",
            "is_default": False,
        },
    )
    assert bedrock_resp.status_code == 201
    bedrock_id = bedrock_resp.json()["id"]

    sigv4_headers = sign_aws_bedrock_headers(
        url="https://bedrock-runtime.us-east-1.amazonaws.com/model/anthropic.claude-3-5-sonnet-20241022-v2:0/converse",
        body_bytes=b'{"messages":[]}',
        region="us-east-1",
        access_key_id="AKIAEXAMPLEKEY123",
        secret_access_key="secret-access-key-xyz",
    )
    assert "AWS4-HMAC-SHA256" in sigv4_headers["Authorization"]
    assert "X-Amz-Date" in sigv4_headers

    # 4. Verify complete_chat across Anthropic, Gemini, Azure Foundry via httpx.MockTransport
    def _mock_handler(request: httpx.Request) -> httpx.Response:
        if "anthropic.com" in str(request.url):
            assert request.headers["x-api-key"] == "anth-secret"
            return httpx.Response(200, json={"content": [{"type": "text", "text": "Claude OK"}]})
        if "generativelanguage.googleapis.com" in str(request.url):
            return httpx.Response(
                200, json={"candidates": [{"content": {"parts": [{"text": "Gemini OK"}]}}]}
            )
        if "bedrock-runtime" in str(request.url):
            assert "AWS4-HMAC-SHA256" in request.headers["Authorization"]
            return httpx.Response(
                200, json={"output": {"message": {"content": [{"text": "Bedrock OK"}]}}}
            )
        return httpx.Response(
            200, json={"choices": [{"message": {"content": "OpenAI OK"}}]}
        )

    transport = httpx.MockTransport(_mock_handler)
    with SessionLocal() as db:
        from app.models.admin import AiProviderConfig
        from app.core.security import encrypt_secret

        with httpx.Client(transport=transport) as http_client:
            anth_cfg = AiProviderConfig(
                name="Anthropic",
                provider="anthropic",
                model_id="claude-3-5-sonnet-latest",
                api_key_secret=encrypt_secret("anth-secret"),
            )
            res = complete_chat(anth_cfg, [{"role": "user", "content": "hi"}], http_client=http_client)
            assert res.content == "Claude OK"

            gem_cfg = AiProviderConfig(
                name="Gemini",
                provider="gemini",
                model_id="gemini-2.0-flash",
                api_key_secret=encrypt_secret("gem-secret"),
            )
            res2 = complete_chat(gem_cfg, [{"role": "user", "content": "hi"}], http_client=http_client)
            assert res2.content == "Gemini OK"

            bed_row = db.query(AiProviderConfig).filter(AiProviderConfig.id == bedrock_id).first()
            assert bed_row is not None
            res3 = complete_chat(bed_row, [{"role": "user", "content": "hi"}], http_client=http_client)
            assert res3.content == "Bedrock OK"

    # 5. Assign OpenAI provider to a brand, verify & delete
    brands = client.get("/api/v1/brands").json()["items"]
    b0 = brands[0]
    brand_id = b0["id"]
    upd_brand = client.patch(
        f"/api/v1/brands/{brand_id}",
        json={
            "brand_name": b0["brand_name"],
            "from_name": b0["from_name"],
            "from_email": b0["from_email"],
            "reply_to_email": b0["reply_to_email"],
            "brand_logo": b0["brand_logo"],
            "sending_limit_type": b0["sending_limit_type"],
            "sending_limit": b0["sending_limit"],
            "reset_day_of_month": b0["reset_day_of_month"],
            "smtp_server_id": b0["smtp_server_id"],
            "ai_provider_id": openai_cfg["id"],
        },
    )
    assert upd_brand.status_code == 200
    assert upd_brand.json()["ai_provider_id"] == openai_cfg["id"]

    # Clean up provider
    assert client.post(f"/api/v1/system-settings/ai-providers/{bedrock_id}/set-default").status_code == 200
    assert client.delete(f"/api/v1/system-settings/ai-providers/{openai_cfg['id']}").status_code == 204


def test_ai_copilot_confirmation_rbac_and_email_generation(v12_app_env, monkeypatch) -> None:
    client, _ = v12_app_env
    brands = client.get("/api/v1/brands").json()["items"]
    brand_id = brands[0]["id"]

    # 1. Deterministic Copilot action card (create_brand_list confirmation flow)
    chat_resp = client.post(
        "/api/v1/ai/chat",
        json={
            "brand_id": brand_id,
            "message": "Create a new list named VIP Launch Users",
            "auto_approve": False,
        },
    )
    assert chat_resp.status_code == 200
    payload = chat_resp.json()
    conv_id = payload["conversation"]["id"]
    msg = payload["assistant_message"]
    assert msg["action_status"] == "pending"
    assert msg["pending_action"]["tool"] == "create_list"

    # Confirm the pending action
    confirm_resp = client.post(f"/api/v1/ai/conversations/{conv_id}/messages/{msg['id']}/confirm")
    assert confirm_resp.status_code == 200
    confirmed_msg = confirm_resp.json()
    assert confirmed_msg["action_status"] == "executed"

    # Verify list actually exists in the brand
    lists_resp = client.get(f"/api/v1/brands/{brand_id}/lists")
    assert any("VIP Launch Users" in item["list_name"] for item in lists_resp.json()["items"])

    # 2. Cancel flow verification
    chat2 = client.post(
        "/api/v1/ai/chat",
        json={
            "conversation_id": conv_id,
            "brand_id": brand_id,
            "message": "Block domain spam-example.org",
            "auto_approve": False,
        },
    )
    msg2 = chat2.json()["assistant_message"]
    assert msg2["action_status"] == "pending"
    cancel_resp = client.post(f"/api/v1/ai/conversations/{conv_id}/messages/{msg2['id']}/cancel")
    assert cancel_resp.status_code == 200
    assert cancel_resp.json()["action_status"] == "cancelled"

    # 3. RBAC enforcement: Brand Admin cannot inspect other brands via AI assistant
    rbac_brand_resp = client.post(
        "/api/v1/brands",
        json={
            "brand_name": "RBAC Tenant Brand",
            "from_name": "RBAC Sender",
            "from_email": "rbac@tenant.example",
            "reply_to_email": "rbac@tenant.example",
            "sending_limit_type": "no_limit",
            "admin_email": "rbac.admin@tenant.example",
            "admin_password": "BrandUser#2026",
        },
    )
    assert rbac_brand_resp.status_code == 201
    rbac_brand_id = rbac_brand_resp.json()["id"]
    assert rbac_brand_id != brand_id

    brand_admin_login = client.post(
        "/api/v1/auth/login",
        json={"email": "rbac.admin@tenant.example", "password": "BrandUser#2026"},
    )
    assert brand_admin_login.status_code == 200
    forbidden_chat = client.post(
        "/api/v1/ai/chat",
        json={"brand_id": brand_id, "message": "List campaigns"},
    )
    assert forbidden_chat.status_code == 403

    # Re-login as global admin & test inline AI email generator (fallback & mocked LLM)
    client.post(
        "/api/v1/auth/login",
        json={"email": "maya.lin@inboxy.dev", "password": "AdminPortal#2026"},
    )
    gen_resp = client.post(
        "/api/v1/ai/generate-email",
        json={
            "brand_id": brand_id,
            "action": "draft_campaign",
            "prompt": "Announce v1.2.0 launch with 20% discount",
        },
    )
    assert gen_resp.status_code == 200
    gen_data = gen_resp.json()
    assert gen_data["subject"]
    assert gen_data["ab_variant_b_subject"]
    assert "<p>" in gen_data["body_html"]

    # Clean up conversation
    assert client.delete(f"/api/v1/ai/conversations/{conv_id}").status_code == 204


def test_transactional_api_dkim_signing_and_custom_tracking_domain(v12_app_env) -> None:
    client, SessionLocal = v12_app_env
    brands = client.get("/api/v1/brands").json()["items"]
    brand_id = brands[0]["id"]
    from_domain = brands[0]["from_email"].split("@")[-1]

    # 1. Create BrandSendingDomain (2048-bit RSA DKIM + custom CNAME tracking domain)
    dom_resp = client.post(
        f"/api/v1/brands/{brand_id}/domains",
        json={
            "domain": from_domain,
            "dkim_selector": "mail2026",
            "tracking_domain": f"trk.{from_domain}",
        },
    )
    assert dom_resp.status_code == 201
    dom_data = dom_resp.json()
    assert dom_data["dkim_selector"] == "mail2026"
    assert "v=DKIM1; k=rsa; p=" in dom_data["dkim_dns_txt"]
    assert dom_data["tracking_domain"] == f"trk.{from_domain}"

    old_dns_txt = dom_data["dkim_dns_txt"]
    rot_resp = client.post(f"/api/v1/brands/{brand_id}/domains/{dom_data['id']}/rotate-dkim")
    assert rot_resp.status_code == 200
    assert rot_resp.json()["dkim_dns_txt"] != old_dns_txt

    # 2. Create template with {{otp}} placeholder and send via Transactional API with idempotency_key
    tpl_resp = client.post(
        f"/api/v1/brands/{brand_id}/templates",
        json={
            "name": "OTP Login Code",
            "subject": "Your OTP: {{otp}}",
            "body_html": '<p>Hi {{name}}, code is <b>{{otp}}</b>. <a href="https://example.com/verify">Verify</a></p>',
        },
    )
    assert tpl_resp.status_code == 201
    tpl_id = tpl_resp.json()["id"]

    tx_resp = client.post(
        "/api/v1/transactional/send",
        json={
            "brand_id": brand_id,
            "to": "alice.tx@example.com",
            "template_id": tpl_id,
            "variables": {"name": "Alice", "otp": "482910"},
            "idempotency_key": "otp-alice-001",
        },
    )
    assert tx_resp.status_code == 201
    tx_data = tx_resp.json()
    assert tx_data["deduplicated"] is False

    # Same idempotency_key deduplicates!
    tx_dup = client.post(
        "/api/v1/transactional/send",
        json={
            "brand_id": brand_id,
            "to": "alice.tx@example.com",
            "template_id": tpl_id,
            "variables": {"name": "Alice", "otp": "999999"},
            "idempotency_key": "otp-alice-001",
        },
    )
    assert tx_dup.status_code == 201
    assert tx_dup.json()["deduplicated"] is True
    assert tx_dup.json()["job_id"] == tx_data["job_id"]

    # Check transactional logs + custom tracking domain rewrite + DKIM signature on MIME message
    logs_resp = client.get(f"/api/v1/transactional/{brand_id}/logs")
    assert logs_resp.status_code == 200
    assert any(item["id"] == tx_data["job_id"] for item in logs_resp.json())

    with SessionLocal() as db:
        job = db.query(EmailSendJob).filter(EmailSendJob.id == tx_data["job_id"]).first()
        assert job is not None
        assert "482910" in job.subject
        assert f"https://trk.{from_domain}/t/" in job.body_html

        mime_msg = build_outbound_email_message(job, db)
        raw_mime = mime_msg.as_string()
        assert "DKIM-Signature:" in raw_mime
        parsed = email.message_from_string(raw_mime)
        assert f"d={from_domain}" in parsed["DKIM-Signature"]
        assert "s=mail2026" in parsed["DKIM-Signature"]


def test_outbound_webhooks_api_events_and_ab_auto_winner(v12_app_env, monkeypatch) -> None:
    client, SessionLocal = v12_app_env
    brands = client.get("/api/v1/brands").json()["items"]
    brand_id = brands[0]["id"]

    # 1. Outbound Webhook CRUD + HMAC verification via MockTransport
    wh_resp = client.post(
        f"/api/v1/brands/{brand_id}/webhooks",
        json={
            "url": "https://hooks.example.test/inboxy",
            "description": "CRM Sync",
            "events": ["email.opened", "subscriber.created"],
            "is_active": True,
        },
    )
    assert wh_resp.status_code == 201
    wh_id = wh_resp.json()["id"]
    assert wh_resp.json()["signing_secret_masked"].startswith("***")

    captured_requests: list[tuple[str, bytes]] = []

    def _wh_transport(request: httpx.Request) -> httpx.Response:
        captured_requests.append((request.headers.get("X-Inboxy-Signature", ""), request.content))
        return httpx.Response(200, text="ok")

    with SessionLocal() as db:
        from app.core.security import decrypt_secret
        ep_row = db.query(BrandWebhookEndpoint).filter(BrandWebhookEndpoint.id == wh_id).first()
        assert ep_row is not None
        raw_secret = decrypt_secret(ep_row.signing_secret_encrypted)
        with httpx.Client(transport=httpx.MockTransport(_wh_transport)) as http_client:
            delivered = dispatch_brand_webhook_event(
                brand_id, "email.opened", {"email": "bob@example.com"}, db, http_client=http_client
            )
            db.commit()
        assert delivered == 1
        assert len(captured_requests) == 1
        sig, body = captured_requests[0]
        expected_sig = "sha256=" + hmac.new(raw_secret.encode("utf-8"), body, hashlib.sha256).hexdigest()
        assert sig == expected_sig
        log_row = db.query(WebhookDeliveryLog).filter(WebhookDeliveryLog.endpoint_id == wh_id).first()
        assert log_row is not None and log_row.status == "delivered"

    # 2. Custom API Event Automation Trigger (`POST /brands/{id}/events`)
    auto_resp = client.post(
        f"/api/v1/brands/{brand_id}/automations",
        json={
            "name": "Trial Expiring Drip",
            "description": "Triggered via API event",
            "status": "active",
            "trigger_type": "api_event",
            "flow": {
                "nodes": [
                    {
                        "id": "trigger_1",
                        "type": "trigger",
                        "label": "API Event",
                        "config": {"event_name": "trial_expiring"},
                    },
                    {
                        "id": "email_1",
                        "type": "send_email",
                        "label": "Send Upgrade Email",
                        "config": {"subject": "Upgrade today", "body_html": "<p>Upgrade!</p>"},
                    },
                ],
                "edges": [{"id": "e1", "source": "trigger_1", "target": "email_1"}],
            },
        },
    )
    assert auto_resp.status_code == 201
    auto_id = auto_resp.json()["id"]

    ev_resp = client.post(
        f"/api/v1/brands/{brand_id}/events",
        json={
            "event_name": "trial_expiring",
            "email": "founder@startup.io",
            "name": "Alex Founder",
            "properties": {"plan": "pro"},
        },
    )
    assert ev_resp.status_code == 200
    assert ev_resp.json()["enrolled_automations"] >= 1

    with SessionLocal() as db:
        enrolled = (
            db.query(AutomationEnrollment)
            .filter(
                AutomationEnrollment.automation_id == auto_id,
                AutomationEnrollment.subscriber_email == "founder@startup.io",
            )
            .first()
        )
        assert enrolled is not None

    # 3. Automated A/B Test Winner Evaluation in delivery worker
    lst_resp = client.post(
        f"/api/v1/brands/{brand_id}/lists",
        json={"list_name": "AB Auto Segment", "opt_in_type": "single"},
    )
    assert lst_resp.status_code == 201
    list_id = lst_resp.json()["id"]
    for idx in range(4):
        sub_r = client.post(
            f"/api/v1/brands/{brand_id}/lists/{list_id}/subscribers",
            json={"name": f"User {idx}", "email": f"abauto{idx}@example.com", "status": "active"},
        )
        assert sub_r.status_code == 201

    camp_resp = client.post(
        f"/api/v1/brands/{brand_id}/campaigns",
        json={
            "subject": "Variant A",
            "ab_variant_b_subject": "Variant B",
            "body_html": "<p>Hello A</p>",
            "ab_variant_b_body_html": "<p>Hello B</p>",
            "is_ab_test": True,
            "ab_sample_percent": 50,
            "ab_winner_metric": "open_rate",
            "ab_wait_hours": 2,
            "ab_auto_pick_winner": True,
            "list_ids": [list_id],
            "status": "sent",
        },
    )
    assert camp_resp.status_code == 201
    camp_id = camp_resp.json()["id"]

    # Simulate B getting more opens and evaluation window already elapsed
    smtp_r = client.post(
        "/api/v1/system-settings/smtp-servers",
        json={
            "name": "AB Mock SMTP",
            "provider": "custom",
            "host": "smtp.example.test",
            "port": 587,
            "encryption": "tls",
            "username": "u",
            "password": "p",
            "from_email": "noreply@example.test",
            "is_default": True,
            "is_active": True,
        },
    )
    assert smtp_r.status_code == 201

    sent_messages: list[str] = []

    def _capture_transport(srv, job) -> None:
        sent_messages.append(job.recipient_email)

    with SessionLocal() as db:
        process_pending_deliveries(db, transport=_capture_transport)
        # Rewind ab_eval_at into the past and give Variant B an open
        camp = db.query(BrandCampaign).filter(BrandCampaign.id == camp_id).first()
        assert camp is not None
        assert camp.ab_auto_pick_winner is True
        camp.ab_eval_at = utc_now() - timedelta(minutes=5)
        b_job = (
            db.query(EmailSendJob)
            .filter(EmailSendJob.campaign_id == camp_id, EmailSendJob.variant == "B")
            .first()
        )
        assert b_job is not None
        b_job.opened_at = utc_now()
        db.commit()

        # Worker tick automatically picks B and queues + dispatches remaining holdouts!
        process_pending_deliveries(db, transport=_capture_transport)
        db.refresh(camp)
        assert camp.ab_winner_variant == "B"
        assert all(f"abauto{i}@example.com" in sent_messages for i in range(4))


def test_totp_2fa_rate_limits_gdpr_ready_and_metrics(v12_app_env) -> None:
    client, SessionLocal = v12_app_env
    brands = client.get("/api/v1/brands").json()["items"]
    brand_id = brands[0]["id"]

    # 1. Health readiness & Prometheus metrics
    ready_resp = client.get("/api/v1/health/ready")
    assert ready_resp.status_code == 200
    assert ready_resp.json()["status"] == "ready"
    assert ready_resp.json()["database"] == "sqlite"

    metrics_resp = client.get("/metrics")
    assert metrics_resp.status_code == 200
    assert "inboxy_jobs_queued" in metrics_resp.text
    assert "inboxy_brands_total" in metrics_resp.text

    # 2. GDPR Export & Erase
    lst = client.post(
        f"/api/v1/brands/{brand_id}/lists",
        json={"list_name": "GDPR List", "opt_in_type": "single"},
    ).json()
    sub = client.post(
        f"/api/v1/brands/{brand_id}/lists/{lst['id']}/subscribers",
        json={
            "name": "Jane Privacy",
            "email": "jane.privacy@example.com",
            "mobile": "+15550199",
            "status": "active",
        },
    ).json()
    gdpr_export = client.get(
        f"/api/v1/brands/{brand_id}/lists/{lst['id']}/subscribers/{sub['id']}/gdpr-export"
    )
    assert gdpr_export.status_code == 200
    assert gdpr_export.json()["subscriber"]["email"] == "jane.privacy@example.com"

    gdpr_erase = client.delete(
        f"/api/v1/brands/{brand_id}/lists/{lst['id']}/subscribers/{sub['id']}/gdpr-erase"
    )
    assert gdpr_erase.status_code == 200
    assert gdpr_erase.json()["status"] == "erased"

    # Confirm email no longer exists in list
    detail = client.get(f"/api/v1/brands/{brand_id}/lists/{lst['id']}").json()
    assert not any(s["email"] == "jane.privacy@example.com" for s in detail["subscribers"])

    # 3. TOTP 2FA setup -> verify -> login challenge -> disable
    setup_resp = client.post("/api/v1/auth/mfa/setup")
    assert setup_resp.status_code == 200
    secret = setup_resp.json()["secret"]
    assert setup_resp.json()["otpauth_uri"].startswith("otpauth://totp/")

    code = compute_totp_code(secret)
    verify_resp = client.post("/api/v1/auth/mfa/verify", json={"code": code})
    assert verify_resp.status_code == 200
    assert verify_resp.json()["enabled"] is True

    client.post("/api/v1/auth/logout")
    login_mfa = client.post(
        "/api/v1/auth/login",
        json={"email": "maya.lin@inboxy.dev", "password": "AdminPortal#2026"},
    )
    assert login_mfa.status_code == 200
    assert login_mfa.json()["mfa_required"] is True
    mfa_token = login_mfa.json()["mfa_token"]

    complete_resp = client.post(
        "/api/v1/auth/login/mfa",
        json={"mfa_token": mfa_token, "code": compute_totp_code(secret)},
    )
    assert complete_resp.status_code == 200
    assert complete_resp.json()["user"]["totp_enabled"] is True

    disable_resp = client.post(
        "/api/v1/auth/mfa/disable",
        json={"code": compute_totp_code(secret)},
    )
    assert disable_resp.status_code == 200
    assert disable_resp.json()["enabled"] is False

    # 4. Login sliding-window rate limiter (max_requests allowed, next -> 429)
    login_rate_limiter.reset()
    for _ in range(login_rate_limiter.max_requests):
        resp = client.post(
            "/api/v1/auth/login",
            json={"email": "wrong@inboxy.dev", "password": "bad"},
        )
        assert resp.status_code == 401
    blocked = client.post(
        "/api/v1/auth/login",
        json={"email": "wrong@inboxy.dev", "password": "bad"},
    )
    assert blocked.status_code == 429
