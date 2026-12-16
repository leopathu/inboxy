from datetime import datetime, timedelta, timezone

from sqlalchemy.orm import Session

from app.core.security import generate_api_key, hash_password
from app.models.admin import (
    ActivityLog,
    Brand,
    BrandCampaign,
    BrandList,
    BrandSubscriber,
    ListAutoresponder,
    ListCustomField,
    ListSegment,
    SystemSetting,
    User,
    WorkspaceSetting,
)


def seed_database(db: Session) -> None:
    """Populate initial demo data if the database is empty."""
    now = datetime.now(timezone.utc)

    if db.query(WorkspaceSetting).count() == 0:
        db.add(
            WorkspaceSetting(
                id=1,
                workspace_name="Inboxy Cloud",
                app_logo="",
                support_email="ops@inboxy.dev",
                maintenance_mode=False,
                require_mfa=True,
                audit_retention_days=90,
                is_installed=True,
                updated_at=now,
            )
        )

    if db.query(SystemSetting).count() == 0:
        db.add(
            SystemSetting(
                id=1,
                company="Inboxy Inc.",
                name="Maya Lin",
                email="maya.lin@inboxy.dev",
                password_hash=hash_password("AdminPortal#2026"),
                timezone="America/New_York",
                api_key=generate_api_key(),
                updated_at=now,
            )
        )

    if db.query(User).count() == 0:
        default_pw_hash = hash_password("AdminPortal#2026")
        demo_users = [
            User(
                name="Maya Lin",
                email="maya.lin@inboxy.dev",
                role="admin",
                status="active",
                department="Platform",
                password_hash=default_pw_hash,
                last_active=now - timedelta(minutes=8),
                created_at=now - timedelta(days=120),
            ),
            User(
                name="Daniel Okafor",
                email="daniel.okafor@inboxy.dev",
                role="admin",
                status="active",
                department="Security",
                password_hash=default_pw_hash,
                last_active=now - timedelta(minutes=34),
                created_at=now - timedelta(days=95),
            ),
            User(
                name="Sofia Alvarez",
                email="sofia.alvarez@inboxy.dev",
                role="editor",
                status="active",
                department="Product",
                password_hash=default_pw_hash,
                last_active=now - timedelta(hours=2),
                created_at=now - timedelta(days=64),
            ),
            User(
                name="Liam Patel",
                email="liam.patel@inboxy.dev",
                role="editor",
                status="active",
                department="Operations",
                password_hash=default_pw_hash,
                last_active=now - timedelta(hours=5),
                created_at=now - timedelta(days=48),
            ),
            User(
                name="Hannah Kim",
                email="hannah.kim@inboxy.dev",
                role="viewer",
                status="invited",
                department="Finance",
                password_hash=default_pw_hash,
                last_active=now - timedelta(days=1),
                created_at=now - timedelta(days=3),
            ),
            User(
                name="Noah Berg",
                email="noah.berg@inboxy.dev",
                role="viewer",
                status="active",
                department="Support",
                password_hash=default_pw_hash,
                last_active=now - timedelta(hours=11),
                created_at=now - timedelta(days=27),
            ),
            User(
                name="Chloe Dubois",
                email="chloe.dubois@inboxy.dev",
                role="editor",
                status="suspended",
                department="Marketing",
                password_hash=default_pw_hash,
                last_active=now - timedelta(days=14),
                created_at=now - timedelta(days=82),
            ),
        ]
        db.add_all(demo_users)

    if db.query(ActivityLog).count() == 0:
        demo_logs = [
            ActivityLog(
                actor_name="Maya Lin",
                actor_email="maya.lin@inboxy.dev",
                action="Updated workspace MFA policy",
                target="Workspace Settings",
                status="success",
                details="Enabled mandatory MFA enforcement for all administrative accounts.",
                created_at=now - timedelta(minutes=18),
            ),
            ActivityLog(
                actor_name="Daniel Okafor",
                actor_email="daniel.okafor@inboxy.dev",
                action="Rotated API signing key",
                target="Auth Gateway",
                status="success",
                details="Key rotation completed with zero dropped sessions.",
                created_at=now - timedelta(hours=1, minutes=20),
            ),
            ActivityLog(
                actor_name="Sofia Alvarez",
                actor_email="sofia.alvarez@inboxy.dev",
                action="Invited new team member",
                target="hannah.kim@inboxy.dev",
                status="success",
                details="Assigned viewer role in Finance department.",
                created_at=now - timedelta(hours=4),
            ),
            ActivityLog(
                actor_name="System Monitor",
                actor_email="monitor@inboxy.dev",
                action="Rate limit threshold reached",
                target="Webhook Relay",
                status="warning",
                details="Burst traffic exceeded 85% of allocated quota in us-east-1.",
                created_at=now - timedelta(hours=7),
            ),
            ActivityLog(
                actor_name="Daniel Okafor",
                actor_email="daniel.okafor@inboxy.dev",
                action="Suspended inactive account",
                target="chloe.dubois@inboxy.dev",
                status="warning",
                details="Account suspended after 14 days of inactivity review.",
                created_at=now - timedelta(days=1),
            ),
            ActivityLog(
                actor_name="Webhook Worker",
                actor_email="worker@inboxy.dev",
                action="Failed webhook delivery",
                target="https://hooks.partner.example/events",
                status="failed",
                details="Remote endpoint returned HTTP 503 after 3 retries.",
                created_at=now - timedelta(days=2),
            ),
        ]
        db.add_all(demo_logs)

    db.flush()

    if db.query(Brand).count() == 0:
        maya = db.query(User).filter(User.email == "maya.lin@inboxy.dev").first()
        daniel = db.query(User).filter(User.email == "daniel.okafor@inboxy.dev").first()
        seeded_brands: list[Brand] = []
        if maya is not None:
            cloud_brand = Brand(
                brand_name="Inboxy Cloud",
                from_name="Inboxy Notifications",
                from_email="notifications@inboxy.dev",
                reply_to_email="support@inboxy.dev",
                brand_logo="",
                sending_limit_type="monthly",
                sending_limit=250000,
                reset_day_of_month=1,
                admin_user_id=maya.id,
                admin_email=maya.email,
                created_at=now - timedelta(days=45),
                updated_at=now - timedelta(days=2),
            )
            db.add(cloud_brand)
            seeded_brands.append(cloud_brand)
        if daniel is not None:
            sec_brand = Brand(
                brand_name="Inboxy Security",
                from_name="Inboxy Trust Center",
                from_email="security@inboxy.dev",
                reply_to_email="secops@inboxy.dev",
                brand_logo="",
                sending_limit_type="daily",
                sending_limit=10000,
                reset_day_of_month=None,
                admin_user_id=daniel.id,
                admin_email=daniel.email,
                created_at=now - timedelta(days=20),
                updated_at=now - timedelta(days=1),
            )
            db.add(sec_brand)
            seeded_brands.append(sec_brand)

        db.flush()
        for idx, brand in enumerate(seeded_brands):
            db.add_all(
                [
                    BrandCampaign(
                        brand_id=brand.id,
                        subject=f"{brand.brand_name} Monthly Release Digest",
                        status="sent",
                        recipients_count=1840 + (idx * 620),
                        open_rate="46.2%",
                        click_rate="9.8%",
                        created_at=now - timedelta(days=4),
                    ),
                    BrandCampaign(
                        brand_id=brand.id,
                        subject=f"{brand.brand_name} Onboarding Check-in",
                        status="scheduled",
                        recipients_count=420 + (idx * 110),
                        open_rate="0.0%",
                        click_rate="0.0%",
                        created_at=now - timedelta(hours=14),
                    ),
                ]
            )
            product_list = BrandList(
                brand_id=brand.id,
                list_name="Product Updates",
                opt_in_type="double",
                subscribe_form_title=f"Join {brand.brand_name} Product Updates",
                subscribe_form_description="Get release notes and changelog highlights.",
                created_at=now - timedelta(days=15),
                updated_at=now - timedelta(days=3),
            )
            newsletter_list = BrandList(
                brand_id=brand.id,
                list_name="Newsletter",
                opt_in_type="single",
                subscribe_form_title=f"Subscribe to {brand.brand_name} Newsletter",
                subscribe_form_description="Weekly product tips and operational insights.",
                created_at=now - timedelta(days=10),
                updated_at=now - timedelta(days=1),
            )
            db.add_all([product_list, newsletter_list])
            db.flush()

            slug = brand.brand_name.lower().replace(" ", "")
            db.add_all(
                [
                    BrandSubscriber(
                        brand_id=brand.id,
                        list_id=product_list.id,
                        name="Taylor Morgan",
                        email=f"taylor.morgan@{slug}.example",
                        mobile="+1-415-555-0101",
                        list_name=product_list.list_name,
                        status="active",
                        custom_fields_json='{"company": "Northstar", "plan": "Pro"}',
                        subscribed_at=now - timedelta(days=6),
                    ),
                    BrandSubscriber(
                        brand_id=brand.id,
                        list_id=product_list.id,
                        name="Jordan Avery",
                        email=f"jordan.avery@{slug}.example",
                        mobile="+1-415-555-0142",
                        list_name=product_list.list_name,
                        status="unconfirmed",
                        custom_fields_json='{"company": "Beacon Labs", "plan": "Starter"}',
                        subscribed_at=now - timedelta(days=3),
                    ),
                    BrandSubscriber(
                        brand_id=brand.id,
                        list_id=product_list.id,
                        name="Casey Brooks",
                        email=f"casey.brooks@{slug}.example",
                        mobile="+1-415-555-0188",
                        list_name=product_list.list_name,
                        status="unsubscribed",
                        custom_fields_json='{"company": "Vertex", "plan": "Enterprise"}',
                        subscribed_at=now - timedelta(days=2),
                    ),
                    BrandSubscriber(
                        brand_id=brand.id,
                        list_id=product_list.id,
                        name="Samira Khan",
                        email=f"samira.khan@{slug}.example",
                        mobile="+1-415-555-0199",
                        list_name=product_list.list_name,
                        status="active",
                        custom_fields_json='{"company": "Kiteworks", "plan": "Pro"}',
                        subscribed_at=now - timedelta(days=1),
                    ),
                    BrandSubscriber(
                        brand_id=brand.id,
                        list_id=newsletter_list.id,
                        name="Riley Chen",
                        email=f"riley.chen@{slug}.example",
                        mobile="+1-212-555-0177",
                        list_name=newsletter_list.list_name,
                        status="active",
                        custom_fields_json="{}",
                        subscribed_at=now - timedelta(days=4),
                    ),
                ]
            )

            db.add_all(
                [
                    ListCustomField(
                        list_id=product_list.id,
                        field_name="Company",
                        field_key="company",
                        field_type="text",
                        required=False,
                        created_at=now - timedelta(days=14),
                    ),
                    ListCustomField(
                        list_id=product_list.id,
                        field_name="Plan",
                        field_key="plan",
                        field_type="text",
                        required=False,
                        created_at=now - timedelta(days=14),
                    ),
                ]
            )
            db.add(
                ListAutoresponder(
                    list_id=product_list.id,
                    name="Welcome Sequence",
                    trigger_type="on_subscribe",
                    delay_hours=0,
                    subject=f"Welcome to {brand.brand_name} Product Updates",
                    body="Thanks for subscribing! Here is what to expect each month.",
                    is_active=True,
                    sent_count=128 + (idx * 30),
                    created_at=now - timedelta(days=12),
                )
            )
            db.add(
                ListSegment(
                    list_id=product_list.id,
                    name="Active Pro Subscribers",
                    match_type="all",
                    conditions_json='[{"field": "status", "operator": "equals", "value": "active"}, {"field": "plan", "operator": "equals", "value": "Pro"}]',
                    created_at=now - timedelta(days=8),
                )
            )

    db.commit()
