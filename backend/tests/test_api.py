import json
from datetime import datetime, timezone
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.core.config import settings
from app.core.security import decrypt_secret
from app.db.database import Base, get_db
from app.db.seed import seed_database
from app.main import create_app
from app.models.admin import (
    BrandBlocklistEntry,
    BrandSubscriber,
    EmailSendJob,
    SmtpServer,
    SubscriberToken,
    TrackedLink,
)
from app.services.delivery import process_pending_deliveries


@pytest.fixture()
def test_app_env(tmp_path: Path):
    original_worker_flag = settings.smtp_delivery_enabled
    settings.smtp_delivery_enabled = False
    db_file = tmp_path / "test_admin.db"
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
            yield test_client, TestingSessionLocal
    finally:
        settings.smtp_delivery_enabled = original_worker_flag


@pytest.fixture()
def anon_client(test_app_env):
    test_client, _ = test_app_env
    return test_client


@pytest.fixture()
def client(test_app_env):
    test_client, _ = test_app_env
    login_resp = test_client.post(
        "/api/v1/auth/login",
        json={"email": "maya.lin@inboxy.dev", "password": "AdminPortal#2026"},
    )
    assert login_resp.status_code == 200
    return test_client


def test_health(client: TestClient) -> None:
    response = client.get("/api/v1/health")
    assert response.status_code == 200
    payload = response.json()
    assert payload["status"] == "ok"
    assert payload["version"] == "1.2.0"


def test_dashboard_overview(client: TestClient) -> None:
    response = client.get("/api/v1/dashboard/overview")
    assert response.status_code == 200
    payload = response.json()
    assert len(payload["metrics"]) == 4
    assert len(payload["traffic"]) == 14
    assert len(payload["recent_activity"]) >= 1
    assert payload["role_breakdown"]["admin"] >= 1


def test_users_crud_and_filtering(client: TestClient) -> None:
    list_resp = client.get("/api/v1/users")
    assert list_resp.status_code == 200
    initial_total = list_resp.json()["total"]
    assert initial_total >= 5

    create_resp = client.post(
        "/api/v1/users",
        json={
            "name": "Elena Rostova",
            "email": "elena.rostova@inboxy.dev",
            "role": "editor",
            "status": "active",
            "department": "Engineering",
        },
    )
    assert create_resp.status_code == 201
    created = create_resp.json()
    user_id = created["id"]

    duplicate_resp = client.post(
        "/api/v1/users",
        json={
            "name": "Elena Duplicate",
            "email": "elena.rostova@inboxy.dev",
            "role": "viewer",
            "status": "invited",
            "department": "Engineering",
        },
    )
    assert duplicate_resp.status_code == 409

    filtered = client.get("/api/v1/users", params={"search": "Elena", "role": "editor"})
    assert filtered.status_code == 200
    assert filtered.json()["total"] == 1

    patch_resp = client.patch(
        f"/api/v1/users/{user_id}",
        json={"role": "admin", "status": "suspended"},
    )
    assert patch_resp.status_code == 200
    assert patch_resp.json()["role"] == "admin"
    assert patch_resp.json()["status"] == "suspended"

    delete_resp = client.delete(f"/api/v1/users/{user_id}")
    assert delete_resp.status_code == 204

    after_resp = client.get("/api/v1/users")
    assert after_resp.json()["total"] == initial_total


def test_activity_and_settings(client: TestClient) -> None:
    activity_resp = client.get("/api/v1/activity", params={"status": "warning"})
    assert activity_resp.status_code == 200
    assert activity_resp.json()["total"] >= 1

    settings_resp = client.get("/api/v1/settings")
    assert settings_resp.status_code == 200
    assert settings_resp.json()["workspace_name"] == "Inboxy Cloud"

    update_resp = client.put(
        "/api/v1/settings",
        json={
            "workspace_name": "Inboxy Enterprise",
            "support_email": "security@inboxy.dev",
            "maintenance_mode": True,
            "require_mfa": True,
            "audit_retention_days": 180,
        },
    )
    assert update_resp.status_code == 200
    updated = update_resp.json()
    assert updated["workspace_name"] == "Inboxy Enterprise"
    assert updated["maintenance_mode"] is True
    assert updated["audit_retention_days"] == 180


def test_system_settings_and_api_key_rotation(client: TestClient) -> None:
    get_resp = client.get("/api/v1/system-settings")
    assert get_resp.status_code == 200
    initial = get_resp.json()
    assert initial["company"] == "Inboxy Inc."
    assert initial["name"] == "Maya Lin"
    assert initial["email"] == "maya.lin@inboxy.dev"
    assert initial["has_password"] is True
    assert "password_hash" not in initial
    assert initial["timezone"] == "America/New_York"
    assert initial["api_key"].startswith("inbx_live_")

    invalid_tz_resp = client.put(
        "/api/v1/system-settings",
        json={
            "company": "Acme Corp",
            "name": "Alex Rivera",
            "email": "alex@acme.example",
            "password": "NewStrongPassword!1",
            "timezone": "Mars/Olympus_Mons",
            "api_key": initial["api_key"],
        },
    )
    assert invalid_tz_resp.status_code == 422

    short_pw_resp = client.put(
        "/api/v1/system-settings",
        json={
            "company": "Acme Corp",
            "name": "Alex Rivera",
            "email": "alex@acme.example",
            "password": "short",
            "timezone": "Asia/Kolkata",
            "api_key": initial["api_key"],
        },
    )
    assert short_pw_resp.status_code == 422

    update_resp = client.put(
        "/api/v1/system-settings",
        json={
            "company": "Acme Corp",
            "name": "Alex Rivera",
            "email": "alex@acme.example",
            "password": "NewStrongPassword!1",
            "timezone": "Asia/Kolkata",
            "api_key": "inbx_live_custom_key_123456",
        },
    )
    assert update_resp.status_code == 200
    updated = update_resp.json()
    assert updated["company"] == "Acme Corp"
    assert updated["name"] == "Alex Rivera"
    assert updated["email"] == "alex@acme.example"
    assert updated["has_password"] is True
    assert "password" not in updated
    assert updated["timezone"] == "Asia/Kolkata"
    assert updated["api_key"] == "inbx_live_custom_key_123456"

    rotate_resp = client.post("/api/v1/system-settings/rotate-api-key")
    assert rotate_resp.status_code == 200
    rotated = rotate_resp.json()
    assert rotated["api_key"].startswith("inbx_live_")
    assert rotated["api_key"] != "inbx_live_custom_key_123456"


def test_brands_listing_creation_and_admin_user_provisioning(client: TestClient) -> None:
    list_resp = client.get("/api/v1/brands")
    assert list_resp.status_code == 200
    initial_brands = list_resp.json()["total"]
    assert initial_brands >= 2

    # Missing limit for monthly should fail validation
    bad_monthly = client.post(
        "/api/v1/brands",
        json={
            "brand_name": "Northstar Mail",
            "from_name": "Northstar",
            "from_email": "hello@northstar.example",
            "reply_to_email": "support@northstar.example",
            "brand_logo": "",
            "sending_limit_type": "monthly",
            "sending_limit": 50000,
            "reset_day_of_month": None,
            "admin_email": "admin@northstar.example",
            "admin_password": "StrongPassword!99",
        },
    )
    assert bad_monthly.status_code == 422

    # Create brand with Monthly Limit + brand admin account
    create_resp = client.post(
        "/api/v1/brands",
        json={
            "brand_name": "Northstar Mail",
            "from_name": "Northstar Updates",
            "from_email": "updates@northstar.example",
            "reply_to_email": "reply@northstar.example",
            "brand_logo": "https://cdn.northstar.example/logo.png",
            "sending_limit_type": "monthly",
            "sending_limit": 50000,
            "reset_day_of_month": 15,
            "admin_email": "brand.admin@northstar.example",
            "admin_password": "StrongPassword!99",
        },
    )
    assert create_resp.status_code == 201
    created_brand = create_resp.json()
    assert created_brand["brand_name"] == "Northstar Mail"
    assert created_brand["sending_limit_type"] == "monthly"
    assert created_brand["sending_limit"] == 50000
    assert created_brand["reset_day_of_month"] == 15
    assert created_brand["admin_email"] == "brand.admin@northstar.example"
    assert created_brand["admin_user_id"] > 0

    # Verify brand admin user account was created in Users
    users_resp = client.get("/api/v1/users", params={"search": "brand.admin@northstar.example"})
    assert users_resp.status_code == 200
    matched_users = users_resp.json()["items"]
    assert len(matched_users) == 1
    assert matched_users[0]["id"] == created_brand["admin_user_id"]
    assert matched_users[0]["role"] == "admin"
    assert matched_users[0]["status"] == "active"
    assert matched_users[0]["department"] == "Northstar Mail"

    # Duplicate admin email should return 409
    dup_admin = client.post(
        "/api/v1/brands",
        json={
            "brand_name": "Another Brand",
            "from_name": "Another",
            "from_email": "hi@another.example",
            "reply_to_email": "reply@another.example",
            "brand_logo": "",
            "sending_limit_type": "no_limit",
            "admin_email": "brand.admin@northstar.example",
            "admin_password": "StrongPassword!99",
        },
    )
    assert dup_admin.status_code == 409

    # Search filter and brand workspace endpoints
    search_resp = client.get("/api/v1/brands", params={"search": "Northstar"})
    assert search_resp.status_code == 200
    assert search_resp.json()["total"] == 1

    dash_resp = client.get(f"/api/v1/brands/{created_brand['id']}/dashboard")
    assert dash_resp.status_code == 200
    dash = dash_resp.json()
    assert dash["brand"]["brand_name"] == "Northstar Mail"
    assert len(dash["metrics"]) == 4
    assert len(dash["traffic"]) == 14

    get_brand_resp = client.get(f"/api/v1/brands/{created_brand['id']}")
    assert get_brand_resp.status_code == 200
    assert get_brand_resp.json()["id"] == created_brand["id"]

    campaign_resp = client.post(
        f"/api/v1/brands/{created_brand['id']}/campaigns",
        json={
            "subject": "Welcome Launch",
            "query_string": "utm_source=inboxy&utm_medium=email",
            "attachments": [{"name": "brochure.pdf", "size": 42000, "type": "application/pdf"}],
            "track_opens": True,
            "track_clicks": False,
            "save_as_template": True,
            "check_broken_links": True,
            "body_html": "<p>Hi [Name,fallback=friend], view [webversion] or [unsubscribe]</p>",
            "status": "sent",
            "recipients_count": 350,
        },
    )
    assert campaign_resp.status_code == 201
    camp = campaign_resp.json()
    assert camp["subject"] == "Welcome Launch"
    assert camp["from_name"] == "Northstar Updates"
    assert camp["from_email"] == "updates@northstar.example"
    assert camp["reply_to_email"] == "reply@northstar.example"
    assert camp["query_string"] == "utm_source=inboxy&utm_medium=email"
    assert camp["attachments"][0]["name"] == "brochure.pdf"
    assert camp["track_opens"] is True
    assert camp["track_clicks"] is False
    assert camp["save_as_template"] is True
    assert camp["check_broken_links"] is True

    # Draft campaign update + test newsletter send
    draft_resp = client.post(
        f"/api/v1/brands/{created_brand['id']}/campaigns",
        json={
            "subject": "Step 1 Draft Campaign",
            "body_html": "<p>Hello [Name,fallback=there]</p>",
            "status": "draft",
            "recipients_count": 0,
        },
    )
    assert draft_resp.status_code == 201
    draft_camp = draft_resp.json()
    assert draft_camp["status"] == "draft"

    test_send_resp = client.post(
        f"/api/v1/brands/{created_brand['id']}/campaigns/{draft_camp['id']}/test-send",
        json={"test_emails": ["qa1@northstar.example", "qa2@northstar.example"]},
    )
    assert test_send_resp.status_code == 200
    assert test_send_resp.json()["sent_to"] == [
        "qa1@northstar.example",
        "qa2@northstar.example",
    ]

    patch_resp = client.patch(
        f"/api/v1/brands/{created_brand['id']}/campaigns/{draft_camp['id']}",
        json={
            "subject": "Step 1 Draft Campaign - Scheduled",
            "body_html": "<p>Updated [Name,fallback=there]</p>",
            "status": "scheduled",
            "scheduled_at": "2027-01-15T09:30",
            "recipients_count": 120,
        },
    )
    assert patch_resp.status_code == 200
    assert patch_resp.json()["status"] == "scheduled"
    assert patch_resp.json()["scheduled_at"] == "2027-01-15T09:30"
    assert patch_resp.json()["recipients_count"] == 120

    sub_resp = client.post(
        f"/api/v1/brands/{created_brand['id']}/subscribers",
        json={
            "name": "Jordan Lee",
            "email": "jordan@northstar.example",
            "mobile": "+1-555-0102",
            "list_name": "Launch",
            "status": "active",
        },
    )
    assert sub_resp.status_code == 201
    assert sub_resp.json()["email"] == "jordan@northstar.example"
    assert sub_resp.json()["mobile"] == "+1-555-0102"
    assert sub_resp.json()["status"] == "active"

    # Lists CRUD under brand
    create_list_resp = client.post(
        f"/api/v1/brands/{created_brand['id']}/lists",
        json={"list_name": "Launch", "opt_in_type": "double"},
    )
    assert create_list_resp.status_code == 201
    created_list = create_list_resp.json()
    assert created_list["list_name"] == "Launch"
    assert created_list["opt_in_type"] == "double"

    dup_list_resp = client.post(
        f"/api/v1/brands/{created_brand['id']}/lists",
        json={"list_name": "launch", "opt_in_type": "single"},
    )
    assert dup_list_resp.status_code == 409

    lists_resp = client.get(f"/api/v1/brands/{created_brand['id']}/lists")
    assert lists_resp.status_code == 200
    assert lists_resp.json()["total"] == 1
    assert lists_resp.json()["items"][0]["subscribers_count"] == 1

    # List detail, custom fields, bulk import, mass unsubscribe, export, autoresponders, segments, settings
    list_id = created_list["id"]
    cf_resp = client.post(
        f"/api/v1/brands/{created_brand['id']}/lists/{list_id}/custom-fields",
        json={"field_name": "Company", "field_type": "text", "required": False},
    )
    assert cf_resp.status_code == 201
    assert cf_resp.json()["field_key"] == "company"

    brand_cfs_resp = client.get(f"/api/v1/brands/{created_brand['id']}/custom-fields")
    assert brand_cfs_resp.status_code == 200
    assert any(item["tag"] == "[Company,fallback=]" for item in brand_cfs_resp.json())

    add_sub_resp = client.post(
        f"/api/v1/brands/{created_brand['id']}/lists/{list_id}/subscribers",
        json={
            "name": "Priya Nair",
            "email": "priya@northstar.example",
            "mobile": "+91-9876543210",
            "status": "active",
            "custom_fields": {"company": "Acme"},
        },
    )
    assert add_sub_resp.status_code == 201
    priya_id = add_sub_resp.json()["id"]

    import_resp = client.post(
        f"/api/v1/brands/{created_brand['id']}/lists/{list_id}/subscribers/bulk-import",
        json={
            "csv_text": (
                "name,email,mobile,status,company\n"
                "Liam Ortiz,liam@northstar.example,+1-555-0190,bounced,Orbit\n"
                "Ava Cho,ava@northstar.example,+1-555-0191,spam,Nova\n"
            )
        },
    )
    assert import_resp.status_code == 200
    assert import_resp.json()["imported"] == 2

    # Subscribe form under double opt-in creates unconfirmed
    form_sub_resp = client.post(
        f"/api/v1/brands/{created_brand['id']}/lists/{list_id}/subscribe",
        json={"name": "Form User", "email": "form@northstar.example", "mobile": "+1-555-0199"},
    )
    assert form_sub_resp.status_code == 201
    assert form_sub_resp.json()["status"] == "unconfirmed"

    # Autoresponder + Segment + Detail analytics
    ar_resp = client.post(
        f"/api/v1/brands/{created_brand['id']}/lists/{list_id}/autoresponders",
        json={
            "name": "Day 1 Followup",
            "trigger_type": "drip_delay",
            "delay_hours": 24,
            "subject": "Checking in",
            "body": "Hello!",
        },
    )
    assert ar_resp.status_code == 201

    seg_resp = client.post(
        f"/api/v1/brands/{created_brand['id']}/lists/{list_id}/segments",
        json={
            "name": "Acme Active",
            "match_type": "all",
            "conditions": [{"field": "company", "operator": "equals", "value": "Acme"}],
        },
    )
    assert seg_resp.status_code == 201
    assert seg_resp.json()["matching_count"] == 1

    detail_resp = client.get(
        f"/api/v1/brands/{created_brand['id']}/lists/{list_id}",
        params={"status": "bounced"},
    )
    assert detail_resp.status_code == 200
    detail = detail_resp.json()
    assert len(detail["subscribers"]) == 1
    assert detail["status_breakdown"]["active"] >= 1
    assert detail["status_breakdown"]["bounced"] == 1
    assert detail["status_breakdown"]["spam"] == 1
    assert detail["status_breakdown"]["unconfirmed"] == 1
    assert len(detail["daily_growth"]) == 14

    # Mass unsubscribe & export & bulk delete
    unsub_resp = client.post(
        f"/api/v1/brands/{created_brand['id']}/lists/{list_id}/subscribers/mass-unsubscribe",
        json={"subscriber_ids": [priya_id]},
    )
    assert unsub_resp.status_code == 200
    assert unsub_resp.json()["updated_count"] == 1

    export_resp = client.get(
        f"/api/v1/brands/{created_brand['id']}/lists/{list_id}/subscribers/export"
    )
    assert export_resp.status_code == 200
    assert "priya@northstar.example" in export_resp.text
    assert "Company" in export_resp.text

    filtered_export_resp = client.get(
        f"/api/v1/brands/{created_brand['id']}/lists/{list_id}/subscribers/export",
        params={"status": "bounced"},
    )
    assert filtered_export_resp.status_code == 200
    assert "liam@northstar.example" in filtered_export_resp.text
    assert "priya@northstar.example" not in filtered_export_resp.text
    assert "ava@northstar.example" not in filtered_export_resp.text

    del_sub_resp = client.post(
        f"/api/v1/brands/{created_brand['id']}/lists/{list_id}/subscribers/bulk-delete",
        json={"subscriber_ids": [priya_id]},
    )
    assert del_sub_resp.status_code == 200
    assert del_sub_resp.json()["deleted_count"] == 1

    patch_list_resp = client.patch(
        f"/api/v1/brands/{created_brand['id']}/lists/{list_id}",
        json={
            "list_name": "Launch VIP",
            "opt_in_type": "single",
            "subscribe_form_title": "Join Launch VIP",
            "subscribe_form_description": "Early access.",
            "confirmation_redirect_url": "https://northstar.example/welcome",
            "unsubscribe_redirect_url": "",
            "send_thank_you_email": True,
            "thank_you_subject": "Welcome [Name] to [ListName]",
            "thank_you_message": "<p>Thanks [Name]!</p>",
            "double_opt_in_subject": "Confirm [ListName]",
            "double_opt_in_message": "<p>Click [ConfirmationLink]</p>",
            "send_unsubscribe_email": False,
            "goodbye_subject": "Goodbye [Name]",
            "goodbye_message": "<p>Sorry to see you go.</p>",
        },
    )
    assert patch_list_resp.status_code == 200
    patched_list = patch_list_resp.json()
    assert patched_list["list_name"] == "Launch VIP"
    assert patched_list["send_thank_you_email"] is True
    assert patched_list["thank_you_subject"] == "Welcome [Name] to [ListName]"
    assert patched_list["double_opt_in_message"] == "<p>Click [ConfirmationLink]</p>"
    assert patched_list["send_unsubscribe_email"] is False
    assert patched_list["goodbye_subject"] == "Goodbye [Name]"

    del_list_resp = client.delete(
        f"/api/v1/brands/{created_brand['id']}/lists/{list_id}"
    )
    assert del_list_resp.status_code == 204

    patch_brand_resp = client.patch(
        f"/api/v1/brands/{created_brand['id']}",
        json={
            "brand_name": "Northstar Mail Pro",
            "from_name": "Northstar Pro",
            "from_email": "pro@northstar.example",
            "reply_to_email": "help@northstar.example",
            "brand_logo": "",
            "sending_limit_type": "daily",
            "sending_limit": 2500,
        },
    )
    assert patch_brand_resp.status_code == 200
    assert patch_brand_resp.json()["brand_name"] == "Northstar Mail Pro"
    assert patch_brand_resp.json()["sending_limit_type"] == "daily"

    delete_resp = client.delete(f"/api/v1/brands/{created_brand['id']}")
    assert delete_resp.status_code == 204


def test_brand_blocklist_email_domain_and_bulk_import(client: TestClient) -> None:
    brands_resp = client.get("/api/v1/brands")
    assert brands_resp.status_code == 200
    brand_id = brands_resp.json()["items"][0]["id"]

    # Create a mailing list for subscriber suppression enforcement checks
    list_resp = client.post(
        f"/api/v1/brands/{brand_id}/lists",
        json={"list_name": "Blocklist QA List", "opt_in_type": "single"},
    )
    assert list_resp.status_code == 201
    list_id = list_resp.json()["id"]

    # Single email block + duplicate rejection
    add_email = client.post(
        f"/api/v1/brands/{brand_id}/blocklist",
        json={
            "entry_type": "email",
            "value": "Spammer@BlockedUser.Example",
            "reason": "Manual complaint",
        },
    )
    assert add_email.status_code == 201
    email_entry = add_email.json()
    assert email_entry["value"] == "spammer@blockeduser.example"
    assert email_entry["entry_type"] == "email"

    dup_email = client.post(
        f"/api/v1/brands/{brand_id}/blocklist",
        json={
            "entry_type": "email",
            "value": "spammer@blockeduser.example",
            "reason": "Duplicate",
        },
    )
    assert dup_email.status_code == 409

    # Single domain block with @/URL cleanup
    add_domain = client.post(
        f"/api/v1/brands/{brand_id}/blocklist",
        json={
            "entry_type": "domain",
            "value": "https://@EvilDomain.Example/signup",
            "reason": "Disposable domain",
        },
    )
    assert add_domain.status_code == 201
    assert add_domain.json()["value"] == "evildomain.example"

    # Bulk import email blocks (CSV with duplicates and invalid entry)
    bulk_email_resp = client.post(
        f"/api/v1/brands/{brand_id}/blocklist/bulk-import",
        json={
            "entry_type": "email",
            "csv_text": (
                "email,reason\n"
                "spammer@blockeduser.example,Already exists\n"
                "trap1@sink.example,Spam trap\n"
                "trap2@sink.example,Spam trap\n"
                "not-an-email,Bad row\n"
            ),
            "default_reason": "Bulk email import",
        },
    )
    assert bulk_email_resp.status_code == 200
    bulk_email_data = bulk_email_resp.json()
    assert bulk_email_data["imported"] == 2
    assert bulk_email_data["duplicates"] == 1
    assert bulk_email_data["invalid"] == 1

    # Bulk import domain blocks (plain lines & comma list)
    bulk_domain_resp = client.post(
        f"/api/v1/brands/{brand_id}/blocklist/bulk-import",
        json={
            "entry_type": "domain",
            "csv_text": "@JunkHost.Example, *.BadSender.Example\n@EvilDomain.Example\ninvalid_domain\n",
            "default_reason": "Disposable network",
        },
    )
    assert bulk_domain_resp.status_code == 200
    bulk_domain_data = bulk_domain_resp.json()
    assert bulk_domain_data["imported"] == 2
    assert bulk_domain_data["duplicates"] == 1
    assert bulk_domain_data["invalid"] == 1

    # List blocklist entries with type filter & counts
    all_resp = client.get(f"/api/v1/brands/{brand_id}/blocklist")
    assert all_resp.status_code == 200
    all_data = all_resp.json()
    assert all_data["email_count"] == 3
    assert all_data["domain_count"] == 3
    assert all_data["total"] == 6

    domain_only = client.get(
        f"/api/v1/brands/{brand_id}/blocklist",
        params={"entry_type": "domain", "search": "junkhost"},
    )
    assert domain_only.status_code == 200
    assert domain_only.json()["total"] == 1
    assert domain_only.json()["items"][0]["value"] == "junkhost.example"

    # Enforce blocklist on single subscriber creation and CSV bulk import
    blocked_sub = client.post(
        f"/api/v1/brands/{brand_id}/lists/{list_id}/subscribers",
        json={
            "name": "Blocked User",
            "email": "anyone@evildomain.example",
            "mobile": "",
            "status": "active",
        },
    )
    assert blocked_sub.status_code == 403

    sub_import = client.post(
        f"/api/v1/brands/{brand_id}/lists/{list_id}/subscribers/bulk-import",
        json={
            "csv_text": (
                "name,email,status\n"
                "Trap,trap1@sink.example,active\n"
                "Evil,user@junkhost.example,active\n"
                "Allowed,valid.person@cleanhost.example,active\n"
            )
        },
    )
    assert sub_import.status_code == 200
    assert sub_import.json()["imported"] == 1
    assert sub_import.json()["skipped"] == 2

    # Export CSV respects filter
    export_csv = client.get(
        f"/api/v1/brands/{brand_id}/blocklist/export",
        params={"entry_type": "domain"},
    )
    assert export_csv.status_code == 200
    assert "evildomain.example" in export_csv.text
    assert "trap1@sink.example" not in export_csv.text

    # Single delete + bulk delete
    del_single = client.delete(
        f"/api/v1/brands/{brand_id}/blocklist/{email_entry['id']}"
    )
    assert del_single.status_code == 204

    remaining_ids = [item["id"] for item in domain_only.json()["items"]]
    bulk_del = client.post(
        f"/api/v1/brands/{brand_id}/blocklist/bulk-delete",
        json={"entry_ids": remaining_ids},
    )
    assert bulk_del.status_code == 200
    assert bulk_del.json()["deleted_count"] == len(remaining_ids)


def test_brand_email_automation_visual_flow_crud_and_simulation(client: TestClient) -> None:
    brands_resp = client.get("/api/v1/brands")
    assert brands_resp.status_code == 200
    brand_id = brands_resp.json()["items"][0]["id"]

    # Create target mailing list for automation trigger
    list_resp = client.post(
        f"/api/v1/brands/{brand_id}/lists",
        json={"list_name": "Onboarding Flows List", "opt_in_type": "single"},
    )
    assert list_resp.status_code == 201
    list_id = list_resp.json()["id"]

    # Create a default automation draft
    create_resp = client.post(
        f"/api/v1/brands/{brand_id}/automations",
        json={
            "name": "Welcome Visual Journey",
            "description": "Triggers on list signup with branch follow-up",
            "status": "draft",
            "trigger_type": "list_subscribe",
            "trigger_list_id": list_id,
        },
    )
    assert create_resp.status_code == 201
    automation = create_resp.json()
    auto_id = automation["id"]
    assert automation["status"] == "draft"
    assert len(automation["flow"]["nodes"]) == 2

    # Build a branching Yes/No visual workflow graph and activate it
    branching_flow = {
        "nodes": [
            {
                "id": "trigger-1",
                "type": "trigger",
                "label": "Joins Onboarding List",
                "config": {"trigger_type": "list_subscribe", "list_id": list_id},
            },
            {
                "id": "email-1",
                "type": "send_email",
                "label": "Welcome Email",
                "config": {
                    "subject": "Welcome aboard!",
                    "body_html": "<p>Hello [Name,fallback=there]</p>",
                    "track_opens": True,
                    "track_clicks": True,
                },
            },
            {
                "id": "delay-1",
                "type": "delay",
                "label": "Wait 2 days",
                "config": {"amount": 2, "unit": "days"},
            },
            {
                "id": "cond-1",
                "type": "condition",
                "label": "Opened Welcome Email?",
                "config": {"rule": "opened_email", "value": "Welcome Email"},
            },
            {
                "id": "action-yes",
                "type": "list_action",
                "label": "Tag Engaged",
                "config": {"action": "add_tag", "value": "engaged"},
            },
            {
                "id": "email-no",
                "type": "send_email",
                "label": "Follow-up Nudge",
                "config": {
                    "subject": "Quick check-in",
                    "body_html": "<p>Need help getting started?</p>",
                },
            },
        ],
        "edges": [
            {"id": "e1", "source": "trigger-1", "target": "email-1", "branch": "default"},
            {"id": "e2", "source": "email-1", "target": "delay-1", "branch": "default"},
            {"id": "e3", "source": "delay-1", "target": "cond-1", "branch": "default"},
            {"id": "e4", "source": "cond-1", "target": "action-yes", "branch": "yes"},
            {"id": "e5", "source": "cond-1", "target": "email-no", "branch": "no"},
        ],
    }

    update_resp = client.patch(
        f"/api/v1/brands/{brand_id}/automations/{auto_id}",
        json={
            "name": "Welcome Visual Journey v2",
            "description": "Updated multi-branch journey",
            "status": "active",
            "trigger_type": "list_subscribe",
            "trigger_list_id": list_id,
            "flow": branching_flow,
        },
    )
    assert update_resp.status_code == 200
    assert update_resp.json()["status"] == "active"
    assert len(update_resp.json()["flow"]["nodes"]) == 6

    # Simulate BOTH Yes and No branch executions
    sim_yes = client.post(
        f"/api/v1/brands/{brand_id}/automations/{auto_id}/simulate",
        json={"contact_email": "alice@example.com", "branch_choices": {"cond-1": "yes"}},
    )
    assert sim_yes.status_code == 200
    sim_yes_data = sim_yes.json()
    assert sim_yes_data["valid"] is True
    assert sim_yes_data["total_delay_hours"] == 48.0
    assert sim_yes_data["visited_node_ids"][-1] == "action-yes"

    sim_no = client.post(
        f"/api/v1/brands/{brand_id}/automations/{auto_id}/simulate",
        json={"contact_email": "bob@example.com", "branch_choices": {"cond-1": "no"}},
    )
    assert sim_no.status_code == 200
    assert sim_no.json()["visited_node_ids"][-1] == "email-no"

    # Duplicate & list & delete
    dup_resp = client.post(f"/api/v1/brands/{brand_id}/automations/{auto_id}/duplicate")
    assert dup_resp.status_code == 201
    clone_id = dup_resp.json()["id"]
    assert dup_resp.json()["status"] == "draft"
    assert "(Copy)" in dup_resp.json()["name"]

    list_autos = client.get(
        f"/api/v1/brands/{brand_id}/automations",
        params={"status": "active"},
    )
    assert list_autos.status_code == 200
    assert list_autos.json()["active_count"] >= 1

    assert client.delete(f"/api/v1/brands/{brand_id}/automations/{clone_id}").status_code == 204
    assert client.delete(f"/api/v1/brands/{brand_id}/automations/{auto_id}").status_code == 204


def test_segment_backed_list_creation_and_automatic_opt_in(client: TestClient) -> None:
    brands_resp = client.get("/api/v1/brands")
    assert brands_resp.status_code == 200
    brand_id = brands_resp.json()["items"][0]["id"]

    # Create two source lists
    src_a_resp = client.post(
        f"/api/v1/brands/{brand_id}/lists",
        json={"list_name": "Source Campaign A", "opt_in_type": "single"},
    )
    src_b_resp = client.post(
        f"/api/v1/brands/{brand_id}/lists",
        json={"list_name": "Source Campaign B", "opt_in_type": "double"},
    )
    assert src_a_resp.status_code == 201
    assert src_b_resp.status_code == 201
    list_a = src_a_resp.json()["id"]
    list_b = src_b_resp.json()["id"]

    # Populate contacts with mixed statuses and tracking events across both source lists
    assert (
        client.post(
            f"/api/v1/brands/{brand_id}/lists/{list_a}/subscribers",
            json={
                "name": "Opener Alice",
                "email": "alice.open@segtest.example",
                "mobile": "",
                "status": "active",
                "custom_fields": {"last_event": "opened"},
            },
        ).status_code
        == 201
    )
    assert (
        client.post(
            f"/api/v1/brands/{brand_id}/lists/{list_a}/subscribers",
            json={
                "name": "Bounced Bob",
                "email": "bob.bounce@segtest.example",
                "mobile": "",
                "status": "bounced",
            },
        ).status_code
        == 201
    )
    assert (
        client.post(
            f"/api/v1/brands/{brand_id}/lists/{list_a}/subscribers",
            json={
                "name": "Spam Sam",
                "email": "sam.spam@segtest.example",
                "mobile": "",
                "status": "spam",
            },
        ).status_code
        == 201
    )
    assert (
        client.post(
            f"/api/v1/brands/{brand_id}/lists/{list_b}/subscribers",
            json={
                "name": "Unsubscribed Una",
                "email": "una.unsub@segtest.example",
                "mobile": "",
                "status": "unsubscribed",
            },
        ).status_code
        == 201
    )
    # Duplicate email across List A & List B should deduplicate in Segment
    assert (
        client.post(
            f"/api/v1/brands/{brand_id}/lists/{list_b}/subscribers",
            json={
                "name": "Opener Alice Dup",
                "email": "alice.open@segtest.example",
                "mobile": "",
                "status": "active",
            },
        ).status_code
        == 201
    )

    # Reject segment without source lists or events
    bad_seg = client.post(
        f"/api/v1/brands/{brand_id}/lists",
        json={
            "list_name": "Invalid Segment",
            "opt_in_type": "single",
            "is_segment": True,
            "segment_source_list_ids": [],
            "segment_events": ["opened"],
        },
    )
    assert bad_seg.status_code == 422

    # Create Segment selecting both source lists and events [opened, unsubscribed, bounced]
    seg_resp = client.post(
        f"/api/v1/brands/{brand_id}/lists",
        json={
            "list_name": "Auto Engaged & Reached Segment",
            "opt_in_type": "single",
            "is_segment": True,
            "segment_source_list_ids": [list_a, list_b],
            "segment_events": ["opened", "unsubscribed", "bounced"],
        },
    )
    assert seg_resp.status_code == 201
    seg_list = seg_resp.json()
    seg_id = seg_list["id"]
    assert seg_list["is_segment"] is True
    assert seg_list["segment_source_list_ids"] == [list_a, list_b]
    assert seg_list["segment_events"] == ["opened", "unsubscribed", "bounced"]
    # Expected matches: alice.open, bob.bounce, una.unsub (3 unique; sam.spam excluded!)
    assert seg_list["subscribers_count"] == 3

    seg_detail = client.get(f"/api/v1/brands/{brand_id}/lists/{seg_id}")
    assert seg_detail.status_code == 200
    seg_emails = {s["email"] for s in seg_detail.json()["subscribers"]}
    assert seg_emails == {
        "alice.open@segtest.example",
        "bob.bounce@segtest.example",
        "una.unsub@segtest.example",
    }
    assert all(s["status"] == "active" for s in seg_detail.json()["subscribers"])

    # Adding a new matching subscriber to List B automatically opts them into the Segment list
    later_sub = client.post(
        f"/api/v1/brands/{brand_id}/lists/{list_b}/subscribers",
        json={
            "name": "Late Bounced Lee",
            "email": "lee.bounce@segtest.example",
            "mobile": "",
            "status": "bounced",
        },
    )
    assert later_sub.status_code == 201

    sync_resp = client.post(f"/api/v1/brands/{brand_id}/lists/{seg_id}/sync-segment")
    assert sync_resp.status_code == 200
    assert sync_resp.json()["subscribers_count"] == 4

    # Clean up test lists
    assert client.delete(f"/api/v1/brands/{brand_id}/lists/{seg_id}").status_code == 204
    assert client.delete(f"/api/v1/brands/{brand_id}/lists/{list_a}").status_code == 204
    assert client.delete(f"/api/v1/brands/{brand_id}/lists/{list_b}").status_code == 204


def test_system_settings_smtp_servers_crud_and_providers(client: TestClient) -> None:
    # Create Amazon SES server (becomes default automatically as first server)
    ses_resp = client.post(
        "/api/v1/system-settings/smtp-servers",
        json={
            "name": "Amazon SES Production",
            "provider": "amazon_ses",
            "host": "email-smtp.us-east-1.amazonaws.com",
            "port": 587,
            "encryption": "tls",
            "region": "us-east-1",
            "username": "AKIATESTUSER123",
            "password": "ses-secret-password-9876",
            "from_email": "noreply@inboxy.example",
            "rate_limit_per_hour": 50000,
            "is_default": False,
            "is_active": True,
        },
    )
    assert ses_resp.status_code == 201
    ses = ses_resp.json()
    assert ses["provider"] == "amazon_ses"
    assert ses["is_default"] is True
    assert ses["has_password"] is True
    assert "9876" in ses["password_masked"]
    assert "ses-secret-password" not in ses["password_masked"]

    # Create SendGrid secondary server
    sg_resp = client.post(
        "/api/v1/system-settings/smtp-servers",
        json={
            "name": "SendGrid Fallback",
            "provider": "sendgrid",
            "host": "smtp.sendgrid.net",
            "port": 587,
            "encryption": "tls",
            "region": "global",
            "username": "apikey",
            "password": "SG.test.apikey.xyz123",
            "from_email": "fallback@inboxy.example",
            "rate_limit_per_hour": 25000,
            "is_default": False,
            "is_active": True,
        },
    )
    assert sg_resp.status_code == 201
    sg = sg_resp.json()
    assert sg["provider"] == "sendgrid"
    assert sg["is_default"] is False

    # Edit Amazon SES without providing password preserves stored secret
    edit_ses = client.patch(
        f"/api/v1/system-settings/smtp-servers/{ses['id']}",
        json={
            "name": "Amazon SES EU West",
            "provider": "amazon_ses",
            "host": "email-smtp.eu-west-1.amazonaws.com",
            "port": 465,
            "encryption": "ssl",
            "region": "eu-west-1",
            "username": "AKIATESTUSER123",
            "from_email": "eu@inboxy.example",
            "rate_limit_per_hour": 75000,
            "is_default": True,
            "is_active": True,
        },
    )
    assert edit_ses.status_code == 200
    assert edit_ses.json()["host"] == "email-smtp.eu-west-1.amazonaws.com"
    assert edit_ses.json()["port"] == 465
    assert edit_ses.json()["has_password"] is True
    assert "9876" in edit_ses.json()["password_masked"]

    # Set SendGrid as default and verify configuration
    set_def = client.post(f"/api/v1/system-settings/smtp-servers/{sg['id']}/set-default")
    assert set_def.status_code == 200
    assert set_def.json()["is_default"] is True

    test_conn = client.post(f"/api/v1/system-settings/smtp-servers/{ses['id']}/test")
    assert test_conn.status_code == 200
    assert test_conn.json()["ok"] is True

    list_resp = client.get("/api/v1/system-settings/smtp-servers")
    assert list_resp.status_code == 200
    assert list_resp.json()["total"] == 2
    assert list_resp.json()["default_server_id"] == sg["id"]

    # Delete both test servers cleanly
    assert client.delete(f"/api/v1/system-settings/smtp-servers/{sg['id']}").status_code == 204
    assert client.delete(f"/api/v1/system-settings/smtp-servers/{ses['id']}").status_code == 204


def test_auth_rbac_api_key_and_brand_tenant_isolation(test_app_env) -> None:
    anon_client, _ = test_app_env

    # Health check stays public; protected admin routes require auth
    assert anon_client.get("/api/v1/health").status_code == 200
    assert anon_client.get("/api/v1/brands").status_code == 401
    assert anon_client.get("/api/v1/system-settings").status_code == 401

    # Invalid password & suspended user rejected
    assert (
        anon_client.post(
            "/api/v1/auth/login",
            json={"email": "maya.lin@inboxy.dev", "password": "wrong-password"},
        ).status_code
        == 401
    )
    assert (
        anon_client.post(
            "/api/v1/auth/login",
            json={"email": "chloe.dubois@inboxy.dev", "password": "AdminPortal#2026"},
        ).status_code
        == 403
    )

    # Viewer login: read allowed, write forbidden
    viewer_login = anon_client.post(
        "/api/v1/auth/login",
        json={"email": "noah.berg@inboxy.dev", "password": "AdminPortal#2026"},
    )
    assert viewer_login.status_code == 200
    viewer_token = viewer_login.json()["access_token"]
    viewer_headers = {"Authorization": f"Bearer {viewer_token}"}

    assert anon_client.get("/api/v1/brands", headers=viewer_headers).status_code == 200
    assert anon_client.get("/api/v1/system-settings", headers=viewer_headers).status_code == 403
    assert (
        anon_client.post(
            "/api/v1/brands/1/lists",
            json={"list_name": "Unauthorized List", "opt_in_type": "single"},
            headers=viewer_headers,
        ).status_code
        == 403
    )

    # Global admin login + API key authentication + Brand Admin tenant isolation
    admin_login = anon_client.post(
        "/api/v1/auth/login",
        json={"email": "maya.lin@inboxy.dev", "password": "AdminPortal#2026"},
    )
    assert admin_login.status_code == 200
    admin_headers = {"Authorization": f"Bearer {admin_login.json()['access_token']}"}
    sys_settings = anon_client.get("/api/v1/system-settings", headers=admin_headers).json()
    api_key = sys_settings["api_key"]

    # X-API-Key & Bearer API key access works cleanly
    assert anon_client.get("/api/v1/brands", headers={"X-API-Key": api_key}).status_code == 200
    assert anon_client.get("/api/v1/brands", headers={"Authorization": f"Bearer {api_key}"}).status_code == 200
    assert anon_client.get("/api/v1/brands", headers={"X-API-Key": "inbx_invalid"}).status_code == 401

    # Provision an isolated Brand + Brand Admin user
    brand_resp = anon_client.post(
        "/api/v1/brands",
        headers=admin_headers,
        json={
            "brand_name": "Tenant Isolated Brand",
            "from_name": "Isolated Sender",
            "from_email": "hello@isolated.example",
            "reply_to_email": "reply@isolated.example",
            "brand_logo": "",
            "sending_limit_type": "no_limit",
            "admin_email": "tenant.admin@isolated.example",
            "admin_password": "TenantPassword#2026",
        },
    )
    assert brand_resp.status_code == 201
    tenant_brand_id = brand_resp.json()["id"]

    tenant_login = anon_client.post(
        "/api/v1/auth/login",
        json={"email": "tenant.admin@isolated.example", "password": "TenantPassword#2026"},
    )
    assert tenant_login.status_code == 200
    assert tenant_login.json()["user"]["assigned_brand_id"] == tenant_brand_id
    tenant_headers = {"Authorization": f"Bearer {tenant_login.json()['access_token']}"}

    # Tenant admin sees only their brand, can access it, and is blocked from other brands & global system settings
    visible_brands = anon_client.get("/api/v1/brands", headers=tenant_headers).json()
    assert visible_brands["total"] == 1
    assert visible_brands["items"][0]["id"] == tenant_brand_id
    assert (
        anon_client.get(f"/api/v1/brands/{tenant_brand_id}/dashboard", headers=tenant_headers).status_code
        == 200
    )
    assert anon_client.get("/api/v1/brands/1/dashboard", headers=tenant_headers).status_code == 403
    assert anon_client.get("/api/v1/system-settings", headers=tenant_headers).status_code == 403
    assert anon_client.get("/api/v1/users", headers=tenant_headers).status_code == 403


def test_smtp_secret_encryption_delivery_worker_quotas_and_retry(test_app_env) -> None:
    test_client, SessionLocal = test_app_env
    login_resp = test_client.post(
        "/api/v1/auth/login",
        json={"email": "maya.lin@inboxy.dev", "password": "AdminPortal#2026"},
    )
    assert login_resp.status_code == 200

    # Add SMTP server and verify secret encryption at rest in SQLite
    smtp_resp = test_client.post(
        "/api/v1/system-settings/smtp-servers",
        json={
            "name": "Encrypted SES Relay",
            "provider": "amazon_ses",
            "host": "email-smtp.us-east-1.amazonaws.com",
            "port": 587,
            "encryption": "tls",
            "region": "us-east-1",
            "username": "AKIAENCRYPTED",
            "password": "super-secret-smtp-password",
            "is_default": True,
            "is_active": True,
        },
    )
    assert smtp_resp.status_code == 201
    smtp_id = smtp_resp.json()["id"]

    with SessionLocal() as db:
        srv_row = db.query(SmtpServer).filter(SmtpServer.id == smtp_id).first()
        assert srv_row is not None
        assert srv_row.password_secret.startswith("enc_v1$")
        assert "super-secret-smtp-password" not in srv_row.password_secret
        assert decrypt_secret(srv_row.password_secret) == "super-secret-smtp-password"

    # Create Brand with strict daily quota = 2 and a list with 3 subscribers
    brand_resp = test_client.post(
        "/api/v1/brands",
        json={
            "brand_name": "Quota Dispatch Brand",
            "from_name": "Quota Sender",
            "from_email": "quota@dispatch.example",
            "reply_to_email": "reply@dispatch.example",
            "brand_logo": "",
            "sending_limit_type": "daily",
            "sending_limit": 2,
            "admin_email": "quota.admin@dispatch.example",
            "admin_password": "StrongPassword!123",
        },
    )
    assert brand_resp.status_code == 201
    brand_id = brand_resp.json()["id"]

    list_resp = test_client.post(
        f"/api/v1/brands/{brand_id}/lists",
        json={"list_name": "Dispatch Audience", "opt_in_type": "single"},
    )
    list_id = list_resp.json()["id"]

    for idx in range(3):
        assert (
            test_client.post(
                f"/api/v1/brands/{brand_id}/lists/{list_id}/subscribers",
                json={
                    "name": f"User {idx}",
                    "email": f"user{idx}@dispatch.example",
                    "mobile": "",
                    "status": "active",
                },
            ).status_code
            == 201
        )

    camp_resp = test_client.post(
        f"/api/v1/brands/{brand_id}/campaigns",
        json={
            "subject": "Quota Campaign",
            "query_string": "utm_source=inboxy",
            "track_opens": True,
            "track_clicks": True,
            "body_html": '<p>Hi [Name], <a href="https://promo.example/deal">Deal</a> · [webversion] · [unsubscribe]</p>',
            "list_ids": [list_id],
            "status": "sent",
            "recipients_count": 3,
        },
    )
    assert camp_resp.status_code == 201

    # 1. Transient failure triggers retry + backoff
    def failing_transport(_srv: SmtpServer, _job: EmailSendJob) -> None:
        raise RuntimeError("421 Temporary SMTP failure")

    with SessionLocal() as db:
        fail_stats = process_pending_deliveries(db, transport=failing_transport)
        assert fail_stats["jobs_attempted"] == 3
        assert fail_stats["jobs_requeued"] == 3

        queued_jobs = db.query(EmailSendJob).all()
        assert all(j.attempts == 1 and j.status == "queued" for j in queued_jobs)
        now = datetime.now(timezone.utc)
        for job in queued_jobs:
            job.next_retry_at = now
        db.commit()

    # 2. Successful dispatch honors Brand daily sending_limit = 2 (sends 2, requeues 3rd)
    dispatched: list[str] = []

    def ok_transport(_srv: SmtpServer, job: EmailSendJob) -> None:
        dispatched.append(job.recipient_email)

    with SessionLocal() as db:
        ok_stats = process_pending_deliveries(db, transport=ok_transport)
        assert ok_stats["jobs_sent"] == 2
        assert ok_stats["jobs_requeued"] == 1
        assert len(dispatched) == 2


def test_public_tracking_confirm_unsubscribe_webversion_and_webhooks(test_app_env) -> None:
    test_client, SessionLocal = test_app_env
    test_client.post(
        "/api/v1/auth/login",
        json={"email": "maya.lin@inboxy.dev", "password": "AdminPortal#2026"},
    )

    brands_resp = test_client.get("/api/v1/brands").json()
    brand_id = brands_resp["items"][0]["id"]

    # Create Double Opt-In list
    list_resp = test_client.post(
        f"/api/v1/brands/{brand_id}/lists",
        json={"list_name": "Double OptIn Track List", "opt_in_type": "double"},
    )
    assert list_resp.status_code == 201
    list_id = list_resp.json()["id"]

    # Public subscribe creates unconfirmed subscriber + confirmation token
    pub_sub = test_client.post(
        f"/api/v1/brands/{brand_id}/lists/{list_id}/subscribe",
        json={
            "name": "Track Tester",
            "email": "tracker@tracking.example",
            "mobile": "",
        },
    )
    assert pub_sub.status_code == 201
    assert pub_sub.json()["status"] == "unconfirmed"
    sub_id = pub_sub.json()["id"]

    with SessionLocal() as db:
        confirm_tok = (
            db.query(SubscriberToken)
            .filter(SubscriberToken.subscriber_id == sub_id, SubscriberToken.token_type == "confirm")
            .first()
        )
        assert confirm_tok is not None
        token_str = confirm_tok.token

    # Public GET /confirm/{token} confirms subscriber -> active
    confirm_res = test_client.get(f"/confirm/{token_str}", follow_redirects=False)
    assert confirm_res.status_code == 200
    assert "Subscription Confirmed" in confirm_res.text

    with SessionLocal() as db:
        sub_row = db.query(BrandSubscriber).filter(BrandSubscriber.id == sub_id).first()
        assert sub_row is not None and sub_row.status == "active"

    # Send a tracked campaign to this active subscriber
    camp_resp = test_client.post(
        f"/api/v1/brands/{brand_id}/campaigns",
        json={
            "subject": "Tracking Pixel & Links Campaign",
            "query_string": "utm_campaign=launch",
            "track_opens": True,
            "track_clicks": True,
            "body_html": '<p>Read <a href="https://docs.inboxy.example/guide">Guide</a> or [webversion] | [unsubscribe]</p>',
            "list_ids": [list_id],
            "status": "sent",
        },
    )
    assert camp_resp.status_code == 201
    camp_id = camp_resp.json()["id"]

    with SessionLocal() as db:
        job = db.query(EmailSendJob).filter(EmailSendJob.campaign_id == camp_id).first()
        assert job is not None
        send_uuid = job.send_uuid
        unsub_token = job.unsubscribe_token
        t_link = db.query(TrackedLink).filter(TrackedLink.send_job_id == job.id).first()
        assert t_link is not None
        link_token = t_link.link_token
        assert "/t/open/" in job.body_html
        assert "/t/click/" in job.body_html
        assert "/webversion/" in job.body_html
        assert "/unsubscribe/" in job.body_html

    # Open pixel tracking
    pixel_res = test_client.get(f"/t/open/{send_uuid}.png")
    assert pixel_res.status_code == 200
    assert pixel_res.headers["content-type"] == "image/png"

    # Click tracking redirect + query_string preservation
    click_res = test_client.get(f"/t/click/{link_token}", follow_redirects=False)
    assert click_res.status_code == 302
    assert click_res.headers["location"] == "https://docs.inboxy.example/guide?utm_campaign=launch"

    # Webversion view
    web_res = test_client.get(f"/webversion/{send_uuid}")
    assert web_res.status_code == 200
    assert "Tracking Pixel &amp; Links Campaign" in web_res.text

    # One-click POST /unsubscribe/{token} (RFC 8058)
    unsub_res = test_client.post(f"/unsubscribe/{unsub_token}")
    assert unsub_res.status_code == 200
    assert unsub_res.json()["status"] == "unsubscribed"

    # Webhooks: Amazon SES SNS Bounce + SendGrid SpamReport + Mailgun + Postmark
    ses_sns_payload = {
        "Type": "Notification",
        "Message": json.dumps(
            {
                "notificationType": "Bounce",
                "bounce": {
                    "bounceType": "Permanent",
                    "bounceSubType": "General",
                    "bouncedRecipients": [{"emailAddress": "tracker@tracking.example"}],
                },
            }
        ),
    }
    ses_wh = test_client.post("/api/v1/webhooks/ses", json=ses_sns_payload)
    assert ses_wh.status_code == 200
    assert ses_wh.json()["bounced"] == 1
    assert ses_wh.json()["blocklisted"] == 1

    with SessionLocal() as db:
        bl = (
            db.query(BrandBlocklistEntry)
            .filter(BrandBlocklistEntry.value == "tracker@tracking.example")
            .first()
        )
        assert bl is not None
        sub_after = db.query(BrandSubscriber).filter(BrandSubscriber.id == sub_id).first()
        assert sub_after is not None and sub_after.status == "bounced"

    sg_wh = test_client.post(
        "/api/v1/webhooks/sendgrid",
        json=[{"email": "tracker@tracking.example", "event": "spamreport"}],
    )
    assert sg_wh.status_code == 200
    assert sg_wh.json()["complained"] == 1

    mg_wh = test_client.post(
        "/api/v1/webhooks/mailgun",
        json={"event-data": {"event": "failed", "severity": "permanent", "recipient": "tracker@tracking.example"}},
    )
    assert mg_wh.status_code == 200
    assert mg_wh.json()["bounced"] == 1

    pm_wh = test_client.post(
        "/api/v1/webhooks/postmark",
        json={"RecordType": "SpamComplaint", "Email": "tracker@tracking.example", "Description": "Marked as spam"},
    )
    assert pm_wh.status_code == 200
    assert pm_wh.json()["complained"] == 1


def test_section3_templates_ab_testing_reports_smtp_dns_and_public_subscribe(
    test_app_env,
) -> None:
    from app.db.migrations import LATEST_REVISION, run_migrations
    from app.models.admin import EmailSendJob

    client, SessionLocal = test_app_env
    login_resp = client.post(
        "/api/v1/auth/login",
        json={"email": "maya.lin@inboxy.dev", "password": "AdminPortal#2026"},
    )
    assert login_resp.status_code == 200

    # Verify idempotent versioned migrations helper against test engine
    with SessionLocal() as db:
        test_engine = db.get_bind()
    assert run_migrations(test_engine) == [
        "0001_initial_schema",
        "0002_section3_enhancements",
        "0003_installer_app_branding",
        "0004_v1_2_features",
    ]
    assert run_migrations(test_engine) == []

    # 1. Create a dedicated brand SMTP server and assign it to the brand
    smtp_resp = client.post(
        "/api/v1/system-settings/smtp-servers",
        json={
            "name": "Brand Dedicated Postmark",
            "provider": "postmark",
            "host": "smtp.postmarkapp.com",
            "port": 587,
            "encryption": "tls",
            "region": "",
            "username": "pm-token",
            "password": "pm-password",
            "from_email": "hello@section3.example",
            "rate_limit_per_hour": 5000,
            "is_default": False,
            "is_active": True,
        },
    )
    assert smtp_resp.status_code == 201
    brand_smtp_id = smtp_resp.json()["id"]

    brands_resp = client.get("/api/v1/brands")
    assert brands_resp.status_code == 200
    brand = brands_resp.json()["items"][0]
    brand_id = brand["id"]

    patch_brand = client.patch(
        f"/api/v1/brands/{brand_id}",
        json={
            "brand_name": brand["brand_name"],
            "from_name": brand["from_name"],
            "from_email": brand["from_email"],
            "reply_to_email": brand["reply_to_email"],
            "brand_logo": brand["brand_logo"],
            "sending_limit_type": brand["sending_limit_type"],
            "sending_limit": brand["sending_limit"],
            "reset_day_of_month": brand["reset_day_of_month"],
            "smtp_server_id": brand_smtp_id,
        },
    )
    assert patch_brand.status_code == 200
    assert patch_brand.json()["smtp_server_id"] == brand_smtp_id

    # Domain DNS Check endpoint (works cleanly offline or online)
    dns_resp = client.get(f"/api/v1/brands/{brand_id}/domain-dns-check?dkim_selector=inboxy")
    assert dns_resp.status_code == 200
    dns_body = dns_resp.json()
    assert dns_body["domain"] == brand["from_email"].split("@")[-1].lower()
    assert {r["record_type"] for r in dns_body["records"]} == {"SPF", "DKIM", "DMARC"}

    # 2. Templates Library CRUD (create, list, update, duplicate, delete)
    tpl_create = client.post(
        f"/api/v1/brands/{brand_id}/templates",
        json={
            "name": "Product Launch Starter",
            "subject": "Introducing v3.0",
            "body_html": "<p>Hi [Name,fallback=there], check our update!</p>",
        },
    )
    assert tpl_create.status_code == 201
    tpl_id = tpl_create.json()["id"]

    tpl_list = client.get(f"/api/v1/brands/{brand_id}/templates", params={"search": "Launch"})
    assert tpl_list.status_code == 200
    assert tpl_list.json()["total"] >= 1

    tpl_patch = client.patch(
        f"/api/v1/brands/{brand_id}/templates/{tpl_id}",
        json={
            "name": "Product Launch v3",
            "subject": "v3.0 is Live",
            "body_html": "<p>Updated template body</p>",
        },
    )
    assert tpl_patch.status_code == 200
    assert tpl_patch.json()["name"] == "Product Launch v3"

    tpl_dup = client.post(f"/api/v1/brands/{brand_id}/templates/{tpl_id}/duplicate")
    assert tpl_dup.status_code == 201
    dup_id = tpl_dup.json()["id"]
    assert "(Copy)" in tpl_dup.json()["name"]

    assert client.delete(f"/api/v1/brands/{brand_id}/templates/{dup_id}").status_code == 204

    # 3. Public Hosted Subscribe Form & Honeypot / CAPTCHA protection (unauthenticated)
    list_resp = client.post(
        f"/api/v1/brands/{brand_id}/lists",
        json={"list_name": "Section 3 Audience", "opt_in_type": "single"},
    )
    assert list_resp.status_code == 201
    list_id = list_resp.json()["id"]

    # Unauthenticated client check
    anon_client = TestClient(client.app)
    pub_meta = anon_client.get(f"/api/v1/public/subscribe-form/{list_id}")
    assert pub_meta.status_code == 200
    assert pub_meta.json()["list_id"] == list_id
    assert pub_meta.json()["brand_id"] == brand_id

    # Honeypot bot rejection
    bot_resp = anon_client.post(
        f"/api/v1/brands/{brand_id}/lists/{list_id}/subscribe",
        json={
            "name": "Bot",
            "email": "bot@spam.example",
            "mobile": "",
            "custom_fields": {},
            "website_hp": "https://spam.example",
            "captcha_answer": "5",
            "captcha_expected": "5",
        },
    )
    assert bot_resp.status_code == 400

    # CAPTCHA mismatch rejection
    bad_captcha = anon_client.post(
        f"/api/v1/brands/{brand_id}/lists/{list_id}/subscribe",
        json={
            "name": "Human",
            "email": "human@section3.example",
            "mobile": "",
            "custom_fields": {},
            "website_hp": "",
            "captcha_answer": "99",
            "captcha_expected": "7",
        },
    )
    assert bad_captcha.status_code == 422

    # Valid public submissions (4 subscribers so we can test 50% A/B split + remaining)
    for idx in range(1, 5):
        ok_sub = anon_client.post(
            f"/api/v1/brands/{brand_id}/lists/{list_id}/subscribe",
            json={
                "name": f"Reader {idx}",
                "email": f"reader{idx}@section3.example",
                "mobile": "",
                "custom_fields": {},
                "website_hp": "",
                "captcha_answer": "7",
                "captcha_expected": "7",
            },
        )
        assert ok_sub.status_code == 201

    # 4. A/B Split Testing campaign creation, 50% sample split, report analytics, winner & resend-unopened
    ab_camp = client.post(
        f"/api/v1/brands/{brand_id}/campaigns",
        json={
            "subject": "Variant A Subject",
            "ab_variant_b_subject": "Variant B Subject",
            "ab_variant_b_body_html": '<p>Variant B <a href="https://example.com/b">Link</a></p>',
            "body_html": '<p>Variant A <a href="https://example.com/a">Link</a></p>',
            "is_ab_test": True,
            "ab_sample_percent": 50,
            "ab_winner_metric": "open_rate",
            "list_ids": [list_id],
            "status": "sent",
        },
    )
    assert ab_camp.status_code == 201
    camp_id = ab_camp.json()["id"]

    # 50% of 4 subscribers = 2 sample jobs (1 A, 1 B) using the brand's mapped SMTP server
    with SessionLocal() as db:
        sample_jobs = (
            db.query(EmailSendJob)
            .filter(EmailSendJob.campaign_id == camp_id)
            .order_by(EmailSendJob.id.asc())
            .all()
        )
        assert len(sample_jobs) == 2
        assert {j.variant for j in sample_jobs} == {"A", "B"}
        assert all(j.smtp_server_id == brand_smtp_id for j in sample_jobs)
        var_a_uuid = next(j.send_uuid for j in sample_jobs if j.variant == "A")
        for j in sample_jobs:
            j.status = "sent"
        db.commit()

    # Open Variant A so it has 100% open rate while B has 0%
    assert anon_client.get(f"/t/open/{var_a_uuid}.png").status_code == 200

    report_resp = client.get(f"/api/v1/brands/{brand_id}/campaigns/{camp_id}/report")
    assert report_resp.status_code == 200
    report = report_resp.json()
    assert report["total_jobs"] == 2
    assert report["unique_opens"] == 1
    assert report["unopened_count"] == 1
    assert len(report["ab_variants"]) == 2
    assert len(report["recent_logs"]) == 2

    # Select Variant A as winner -> queues the remaining 2 subscribers cleanly
    win_resp = client.post(
        f"/api/v1/brands/{brand_id}/campaigns/{camp_id}/ab-winner",
        json={"winner_variant": "A"},
    )
    assert win_resp.status_code == 200
    assert win_resp.json()["queued_remaining"] == 2

    # Resend to unopened subscribers -> queues 1 job (for the sent unopened Variant B job)
    resend_resp = client.post(f"/api/v1/brands/{brand_id}/campaigns/{camp_id}/resend-unopened")
    assert resend_resp.status_code == 200
    assert resend_resp.json()["queued_count"] == 1

    assert LATEST_REVISION == "0004_v1_2_features"


def test_first_run_web_installer_branding_admin_and_database_config(
    tmp_path: Path, monkeypatch
) -> None:
    from app.db.database import extract_safe_db_defaults
    from app.models.admin import SystemSetting, User, WorkspaceSetting

    parsed_pg = extract_safe_db_defaults(
        "postgresql+psycopg://inboxy:secret@postgres:5432/inboxy"
    )
    assert parsed_pg["db_type"] == "postgresql"
    assert parsed_pg["pg_host"] == "postgres"
    assert parsed_pg["pg_port"] == 5432
    assert parsed_pg["pg_database"] == "inboxy"
    assert parsed_pg["pg_username"] == "inboxy"
    assert "secret" not in str(parsed_pg)

    monkeypatch.setenv("DATABASE_URL", f"sqlite:///{tmp_path / 'env_auto.db'}")
    orig_cfg_path = settings.runtime_config_path
    orig_app_name = settings.app_name
    orig_db_url = settings.database_url
    orig_secret = settings.secret_key
    orig_worker_flag = settings.smtp_delivery_enabled

    settings.runtime_config_path = str(tmp_path / "inboxy.config.json")
    settings.smtp_delivery_enabled = False

    db_file = tmp_path / "fresh_uninstalled.db"
    engine = create_engine(f"sqlite:///{db_file}", connect_args={"check_same_thread": False})
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    Base.metadata.create_all(bind=engine)

    def override_get_db():
        db = TestingSessionLocal()
        try:
            yield db
        finally:
            db.close()

    app = create_app()
    app.dependency_overrides[get_db] = override_get_db

    try:
        with TestClient(app) as tc:
            # 1. Fresh DB is initially uninstalled
            status_res = tc.get("/api/v1/install/status")
            assert status_res.status_code == 200
            status_body = status_res.json()
            assert status_body["installed"] is False
            assert status_body["env_database_configured"] is True

            env_probe = tc.post(
                "/api/v1/install/test-database",
                json={"db_type": "postgresql", "use_configured_env_db": True},
            )
            assert env_probe.status_code == 200
            assert env_probe.json()["ok"] is True

            # 2. Default database option is PostgreSQL; MySQL & SQLite are also supported cleanly
            from app.db.database import compose_database_url, mask_database_url
            from app.schemas.admin import DatabaseConfigPayload

            assert DatabaseConfigPayload().db_type == "postgresql"
            assert (
                mask_database_url(
                    compose_database_url(
                        "postgresql",
                        pg_host="pg.example",
                        pg_port=5432,
                        pg_database="inboxy",
                        pg_username="inboxy",
                        pg_password="secret",
                    )
                )
                == "postgresql+psycopg://inboxy:********@pg.example:5432/inboxy"
            )
            mysql_probe = tc.post(
                "/api/v1/install/test-database",
                json={
                    "db_type": "mysql",
                    "mysql_host": "db.acme.example",
                    "mysql_port": 3306,
                    "mysql_database": "inboxy",
                    "mysql_username": "adminuser",
                    "mysql_password": "secret",
                },
            )
            assert mysql_probe.status_code == 200
            assert (
                mysql_probe.json()["masked_url"]
                == "mysql+pymysql://adminuser:********@db.acme.example:3306/inboxy?charset=utf8mb4"
            )

            # Test SQLite database target path connectivity before finishing setup
            target_db_path = tmp_path / "custom_installed.db"
            test_db_res = tc.post(
                "/api/v1/install/test-database",
                json={
                    "db_type": "sqlite",
                    "sqlite_path": str(target_db_path),
                },
            )
            assert test_db_res.status_code == 200
            assert test_db_res.json()["ok"] is True
            assert test_db_res.json()["dialect"] == "sqlite"

            # 3. Complete installation with app branding, super admin, and DB config
            install_res = tc.post(
                "/api/v1/install/complete",
                json={
                    "app_name": "Acme Mail Studio",
                    "app_logo": "https://cdn.acme.example/logo.png",
                    "company": "Acme Corp",
                    "support_email": "ops@acme.example",
                    "timezone": "Europe/Berlin",
                    "require_mfa": False,
                    "seed_demo_data": False,
                    "admin_name": "Samira Vance",
                    "admin_email": "samira@acme.example",
                    "admin_password": "InstallPass#2026",
                    "database": {
                        "db_type": "sqlite",
                        "sqlite_path": str(target_db_path),
                    },
                },
            )
            assert install_res.status_code == 201
            installed_body = install_res.json()
            assert installed_body["installed"] is True
            assert installed_body["app_name"] == "Acme Mail Studio"
            assert installed_body["app_logo"] == "https://cdn.acme.example/logo.png"
            assert installed_body["access_token"]
            assert installed_body["user"]["email"] == "samira@acme.example"
            assert installed_body["user"]["role"] == "admin"

            # Verify runtime JSON config was persisted without hardcoding secrets
            cfg_file = Path(settings.runtime_config_path)
            assert cfg_file.is_file()
            cfg_data = json.loads(cfg_file.read_text(encoding="utf-8"))
            assert cfg_data["app_name"] == "Acme Mail Studio"
            assert str(target_db_path) in cfg_data["database_url"]

            # Verify target database holds workspace settings, system settings, and super admin user
            target_engine = create_engine(
                f"sqlite:///{target_db_path}", connect_args={"check_same_thread": False}
            )
            TargetSession = sessionmaker(autocommit=False, autoflush=False, bind=target_engine)
            try:
                with TargetSession() as tdb:
                    ws = tdb.query(WorkspaceSetting).filter(WorkspaceSetting.id == 1).first()
                    assert ws is not None and ws.is_installed is True
                    assert ws.workspace_name == "Acme Mail Studio"
                    assert ws.app_logo == "https://cdn.acme.example/logo.png"

                    sys_cfg = tdb.query(SystemSetting).filter(SystemSetting.id == 1).first()
                    assert sys_cfg is not None
                    assert sys_cfg.company == "Acme Corp"
                    assert sys_cfg.timezone == "Europe/Berlin"
                    assert sys_cfg.api_key

                    su = tdb.query(User).filter(User.email == "samira@acme.example").first()
                    assert su is not None and su.role == "admin"
            finally:
                target_engine.dispose()

            # 4. Subsequent install attempts are locked
            assert tc.get("/api/v1/install/status").json()["installed"] is True
            assert (
                tc.post(
                    "/api/v1/install/test-database",
                    json={"db_type": "sqlite", "sqlite_path": str(target_db_path)},
                ).status_code
                == 403
            )
            assert (
                tc.post(
                    "/api/v1/install/complete",
                    json={
                        "app_name": "Reinstall Attempt",
                        "app_logo": "",
                        "support_email": "ops@acme.example",
                        "admin_name": "Evil",
                        "admin_email": "evil@acme.example",
                        "admin_password": "Password123!",
                    },
                ).status_code
                == 409
            )
    finally:
        settings.runtime_config_path = orig_cfg_path
        settings.app_name = orig_app_name
        settings.database_url = orig_db_url
        settings.secret_key = orig_secret
        settings.smtp_delivery_enabled = orig_worker_flag
        engine.dispose()

