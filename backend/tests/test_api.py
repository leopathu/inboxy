from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.db.database import Base, get_db
from app.db.seed import seed_database
from app.main import create_app


@pytest.fixture()
def client(tmp_path: Path):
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

    with TestClient(app) as test_client:
        yield test_client


def test_health(client: TestClient) -> None:
    response = client.get("/api/v1/health")
    assert response.status_code == 200
    payload = response.json()
    assert payload["status"] == "ok"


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
