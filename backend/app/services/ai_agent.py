from __future__ import annotations

import json
import re
from typing import Any

import httpx
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.api.v1.endpoints.blocklist import find_blocklist_match
from app.core.auth import AuthPrincipal
from app.models.admin import (
    ActivityLog,
    Brand,
    BrandAutomation,
    BrandBlocklistEntry,
    BrandCampaign,
    BrandList,
    BrandSubscriber,
    BrandTemplate,
    EmailSendJob,
    SmtpServer,
    utc_now,
)
from app.services.ai_gateway import AiCompletionResult, complete_chat, select_active_ai_provider
from app.services.delivery import enqueue_campaign_jobs, enqueue_resend_unopened_jobs, process_pending_deliveries

MUTATING_TOOLS = {
    "create_list",
    "add_subscriber",
    "add_blocklist_entry",
    "create_campaign",
    "create_automation",
    "resend_unopened",
    "run_worker_tick",
}

AGENT_TOOLS: list[dict[str, Any]] = [
    {
        "type": "function",
        "function": {
            "name": "list_brands",
            "description": "List brands accessible to the current user.",
            "parameters": {"type": "object", "properties": {}},
        },
    },
    {
        "type": "function",
        "function": {
            "name": "list_campaigns",
            "description": "List campaigns for a brand with status, recipients, open rate, and click rate.",
            "parameters": {
                "type": "object",
                "properties": {"brand_id": {"type": "integer"}},
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_campaign_report",
            "description": "Get detailed delivery, open, click, bounce, and unsubscribe stats for a campaign.",
            "parameters": {
                "type": "object",
                "properties": {"brand_id": {"type": "integer"}, "campaign_id": {"type": "integer"}},
                "required": ["campaign_id"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "list_brand_lists",
            "description": "List mailing lists and segment lists under a brand.",
            "parameters": {
                "type": "object",
                "properties": {"brand_id": {"type": "integer"}},
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "list_automations",
            "description": "List visual email automation workflows for a brand.",
            "parameters": {
                "type": "object",
                "properties": {"brand_id": {"type": "integer"}},
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "list_smtp_servers",
            "description": "List configured SMTP relay servers (Global Admin only).",
            "parameters": {"type": "object", "properties": {}},
        },
    },
    {
        "type": "function",
        "function": {
            "name": "create_list",
            "description": "Create a new mailing list under a brand.",
            "parameters": {
                "type": "object",
                "properties": {
                    "brand_id": {"type": "integer"},
                    "list_name": {"type": "string"},
                    "opt_in_type": {"type": "string", "enum": ["single", "double"]},
                },
                "required": ["list_name"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "add_subscriber",
            "description": "Add an active subscriber to a brand mailing list.",
            "parameters": {
                "type": "object",
                "properties": {
                    "brand_id": {"type": "integer"},
                    "list_id": {"type": "integer"},
                    "name": {"type": "string"},
                    "email": {"type": "string"},
                },
                "required": ["name", "email"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "add_blocklist_entry",
            "description": "Suppress an email address or domain in the brand blocklist.",
            "parameters": {
                "type": "object",
                "properties": {
                    "brand_id": {"type": "integer"},
                    "entry_type": {"type": "string", "enum": ["email", "domain"]},
                    "value": {"type": "string"},
                    "reason": {"type": "string"},
                },
                "required": ["entry_type", "value"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "create_campaign",
            "description": "Create a draft or sent email campaign for a brand.",
            "parameters": {
                "type": "object",
                "properties": {
                    "brand_id": {"type": "integer"},
                    "subject": {"type": "string"},
                    "body_html": {"type": "string"},
                    "list_ids": {"type": "array", "items": {"type": "integer"}},
                    "status": {"type": "string", "enum": ["draft", "sent"]},
                },
                "required": ["subject", "body_html"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "create_automation",
            "description": "Create a visual email automation flow (trigger -> send_email -> delay -> exit).",
            "parameters": {
                "type": "object",
                "properties": {
                    "brand_id": {"type": "integer"},
                    "name": {"type": "string"},
                    "trigger_type": {"type": "string"},
                    "email_subject": {"type": "string"},
                    "delay_days": {"type": "integer"},
                },
                "required": ["name", "email_subject"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "resend_unopened",
            "description": "Queue follow-up send for unopened recipients of a sent campaign.",
            "parameters": {
                "type": "object",
                "properties": {"brand_id": {"type": "integer"}, "campaign_id": {"type": "integer"}},
                "required": ["campaign_id"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "run_worker_tick",
            "description": "Trigger a delivery worker dispatch pass (Global Admin only).",
            "parameters": {"type": "object", "properties": {}},
        },
    },
]


def _resolve_brand(principal: AuthPrincipal, brand_id: int | None, db: Session) -> Brand:
    if principal.assigned_brand_id is not None:
        if brand_id is not None and brand_id != principal.assigned_brand_id:
            raise PermissionError("Brand-scoped users can only access their assigned brand.")
        target_id = principal.assigned_brand_id
        brand = db.query(Brand).filter(Brand.id == target_id).first()
    elif brand_id is not None:
        brand = db.query(Brand).filter(Brand.id == brand_id).first()
    else:
        brand = db.query(Brand).order_by(Brand.id.asc()).first()

    if not brand:
        raise ValueError("No matching brand found.")
    return brand


def _require_editor_role(principal: AuthPrincipal) -> None:
    if principal.role not in {"admin", "editor"}:
        raise PermissionError("Viewer accounts cannot execute write actions via the assistant.")


def execute_agent_tool(
    tool_name: str,
    args: dict[str, Any],
    principal: AuthPrincipal,
    context_brand_id: int | None,
    db: Session,
) -> dict[str, Any]:
    """Execute a single Inboxy management tool strictly respecting RBAC and brand scoping."""
    requested_brand_id = args.get("brand_id") or context_brand_id

    if tool_name == "list_brands":
        q = db.query(Brand)
        if principal.assigned_brand_id is not None:
            q = q.filter(Brand.id == principal.assigned_brand_id)
        items = q.order_by(Brand.id.asc()).all()
        return {
            "brands": [
                {"id": b.id, "brand_name": b.brand_name, "from_email": b.from_email, "limit": b.sending_limit_type}
                for b in items
            ]
        }

    if tool_name == "list_smtp_servers":
        if principal.assigned_brand_id is not None or principal.role != "admin":
            raise PermissionError("Only Global Administrators can inspect system SMTP servers.")
        servers = db.query(SmtpServer).order_by(SmtpServer.id.asc()).all()
        return {
            "smtp_servers": [
                {"id": s.id, "name": s.name, "provider": s.provider, "host": s.host, "is_default": s.is_default}
                for s in servers
            ]
        }

    brand = _resolve_brand(principal, int(requested_brand_id) if requested_brand_id else None, db)

    if tool_name == "list_campaigns":
        camps = (
            db.query(BrandCampaign)
            .filter(BrandCampaign.brand_id == brand.id)
            .order_by(BrandCampaign.id.desc())
            .limit(20)
            .all()
        )
        return {
            "brand": brand.brand_name,
            "campaigns": [
                {
                    "id": c.id,
                    "subject": c.subject,
                    "status": c.status,
                    "recipients_count": c.recipients_count,
                    "open_rate": c.open_rate,
                    "click_rate": c.click_rate,
                }
                for c in camps
            ],
        }

    if tool_name == "get_campaign_report":
        cid = int(args["campaign_id"])
        camp = db.query(BrandCampaign).filter(BrandCampaign.id == cid, BrandCampaign.brand_id == brand.id).first()
        if not camp:
            raise ValueError(f"Campaign #{cid} not found for {brand.brand_name}.")
        jobs = db.query(EmailSendJob).filter(EmailSendJob.campaign_id == camp.id).all()
        return {
            "campaign_id": camp.id,
            "subject": camp.subject,
            "status": camp.status,
            "total_jobs": len(jobs),
            "sent": sum(1 for j in jobs if j.status == "sent"),
            "opened": sum(1 for j in jobs if j.opened_at is not None),
            "clicked": sum(1 for j in jobs if j.clicked_at is not None),
            "bounced": sum(1 for j in jobs if j.status == "bounced"),
        }

    if tool_name == "list_brand_lists":
        lists = db.query(BrandList).filter(BrandList.brand_id == brand.id).order_by(BrandList.id.asc()).all()
        return {
            "brand": brand.brand_name,
            "lists": [
                {
                    "id": lst.id,
                    "list_name": lst.list_name,
                    "opt_in_type": lst.opt_in_type,
                    "is_segment": lst.is_segment,
                    "subscribers_count": db.query(BrandSubscriber)
                    .filter(BrandSubscriber.brand_id == brand.id, BrandSubscriber.list_id == lst.id)
                    .count(),
                }
                for lst in lists
            ],
        }

    if tool_name == "list_automations":
        autos = db.query(BrandAutomation).filter(BrandAutomation.brand_id == brand.id).all()
        return {
            "brand": brand.brand_name,
            "automations": [
                {
                    "id": a.id,
                    "name": a.name,
                    "status": a.status,
                    "trigger_type": a.trigger_type,
                    "enrolled_count": a.enrolled_count,
                }
                for a in autos
            ],
        }

    # --- Mutating operations require editor or admin ---
    _require_editor_role(principal)
    now = utc_now()

    if tool_name == "create_list":
        name = str(args["list_name"]).strip()
        opt_in = str(args.get("opt_in_type", "single"))
        if opt_in not in {"single", "double"}:
            opt_in = "single"
        existing = (
            db.query(BrandList)
            .filter(BrandList.brand_id == brand.id, func.lower(BrandList.list_name) == name.lower())
            .first()
        )
        if existing:
            raise ValueError(f"List '{name}' already exists in {brand.brand_name}.")
        lst = BrandList(
            brand_id=brand.id,
            list_name=name,
            opt_in_type=opt_in,
            created_at=now,
            updated_at=now,
        )
        db.add(lst)
        db.add(
            ActivityLog(
                actor_name=principal.name,
                actor_email=principal.email,
                action="AI Copilot created list",
                target=f"{brand.brand_name}: {name}",
                status="success",
                details=f"Opt-in={opt_in}",
                created_at=now,
            )
        )
        db.commit()
        db.refresh(lst)
        return {"created_list": {"id": lst.id, "list_name": lst.list_name, "opt_in_type": lst.opt_in_type}}

    if tool_name == "add_subscriber":
        email = str(args["email"]).strip().lower()
        name = str(args["name"]).strip()
        if find_blocklist_match(brand.id, email, db):
            raise ValueError(f"'{email}' is suppressed on {brand.brand_name} blocklist.")
        target_list: BrandList | None = None
        if args.get("list_id"):
            target_list = (
                db.query(BrandList).filter(BrandList.brand_id == brand.id, BrandList.id == int(args["list_id"])).first()
            )
        if target_list is None:
            target_list = db.query(BrandList).filter(BrandList.brand_id == brand.id).order_by(BrandList.id.asc()).first()
        sub = BrandSubscriber(
            brand_id=brand.id,
            list_id=target_list.id if target_list else None,
            list_name=target_list.list_name if target_list else "General",
            name=name,
            email=email,
            status="active",
            subscribed_at=now,
        )
        db.add(sub)
        db.add(
            ActivityLog(
                actor_name=principal.name,
                actor_email=principal.email,
                action="AI Copilot added subscriber",
                target=f"{brand.brand_name}: {email}",
                status="success",
                details=f"List={sub.list_name}",
                created_at=now,
            )
        )
        db.commit()
        db.refresh(sub)
        return {"subscriber": {"id": sub.id, "email": sub.email, "list_name": sub.list_name}}

    if tool_name == "add_blocklist_entry":
        etype = str(args["entry_type"]).lower()
        if etype not in {"email", "domain"}:
            etype = "domain"
        val = str(args["value"]).strip().lower().lstrip("@")
        reason = str(args.get("reason", "Added via AI Copilot")).strip()
        existing = (
            db.query(BrandBlocklistEntry)
            .filter(
                BrandBlocklistEntry.brand_id == brand.id,
                BrandBlocklistEntry.entry_type == etype,
                BrandBlocklistEntry.value == val,
            )
            .first()
        )
        if existing:
            return {"blocklist_entry": {"id": existing.id, "value": existing.value, "note": "Already exists"}}
        entry = BrandBlocklistEntry(
            brand_id=brand.id,
            entry_type=etype,
            value=val,
            reason=reason,
            created_at=now,
        )
        db.add(entry)
        db.add(
            ActivityLog(
                actor_name=principal.name,
                actor_email=principal.email,
                action=f"AI Copilot blocked {etype}",
                target=f"{brand.brand_name}: {val}",
                status="warning",
                details=reason,
                created_at=now,
            )
        )
        db.commit()
        return {"blocklist_entry": {"entry_type": etype, "value": val}}

    if tool_name == "create_campaign":
        subj = str(args["subject"]).strip()
        html_body = str(args.get("body_html", "<p>Hi [Name,fallback=there],</p>"))
        camp_status = str(args.get("status", "draft"))
        if camp_status not in {"draft", "sent"}:
            camp_status = "draft"
        list_ids = [int(x) for x in (args.get("list_ids") or [])]
        if not list_ids:
            first_list = db.query(BrandList).filter(BrandList.brand_id == brand.id).first()
            if first_list:
                list_ids = [first_list.id]
        camp = BrandCampaign(
            brand_id=brand.id,
            subject=subj,
            from_name=brand.from_name,
            from_email=brand.from_email,
            reply_to_email=brand.reply_to_email,
            body_html=html_body,
            list_ids_json=json.dumps(list_ids),
            status=camp_status,
            created_at=now,
        )
        db.add(camp)
        db.flush()
        if camp_status == "sent":
            enqueue_campaign_jobs(brand, camp, db)
        db.add(
            ActivityLog(
                actor_name=principal.name,
                actor_email=principal.email,
                action=f"AI Copilot created {camp_status} campaign",
                target=f"{brand.brand_name}: {subj}",
                status="success",
                details=f"Lists={list_ids}",
                created_at=now,
            )
        )
        db.commit()
        db.refresh(camp)
        return {"campaign": {"id": camp.id, "subject": camp.subject, "status": camp.status}}

    if tool_name == "create_automation":
        name = str(args["name"]).strip()
        email_subject = str(args.get("email_subject", f"{name} Welcome")).strip()
        delay_days = max(1, int(args.get("delay_days", 2)))
        flow = {
            "nodes": [
                {"id": "n-trigger", "type": "trigger", "label": "List Subscribe", "x": 80, "y": 80, "config": {}},
                {
                    "id": "n-send",
                    "type": "send_email",
                    "label": "Send Email",
                    "x": 80,
                    "y": 210,
                    "config": {
                        "subject": email_subject,
                        "body_html": f"<p>Hi [Name,fallback=there],</p><p>Welcome to {brand.brand_name}!</p><p><a href=\"[unsubscribe]\">Unsubscribe</a></p>",
                    },
                },
                {
                    "id": "n-delay",
                    "type": "delay",
                    "label": f"Wait {delay_days} days",
                    "x": 80,
                    "y": 340,
                    "config": {"amount": delay_days, "unit": "days"},
                },
                {"id": "n-exit", "type": "exit", "label": "Exit Flow", "x": 80, "y": 470, "config": {}},
            ],
            "edges": [
                {"id": "e-1", "source": "n-trigger", "target": "n-send", "branch": "default"},
                {"id": "e-2", "source": "n-send", "target": "n-delay", "branch": "default"},
                {"id": "e-3", "source": "n-delay", "target": "n-exit", "branch": "default"},
            ],
        }
        auto = BrandAutomation(
            brand_id=brand.id,
            name=name,
            description="Generated via AI Management Copilot",
            status="draft",
            trigger_type=str(args.get("trigger_type", "list_subscribe")),
            flow_json=json.dumps(flow),
            created_at=now,
            updated_at=now,
        )
        db.add(auto)
        db.add(
            ActivityLog(
                actor_name=principal.name,
                actor_email=principal.email,
                action="AI Copilot created automation",
                target=f"{brand.brand_name}: {name}",
                status="success",
                details=f"4 nodes, delay={delay_days}d",
                created_at=now,
            )
        )
        db.commit()
        db.refresh(auto)
        return {"automation": {"id": auto.id, "name": auto.name, "status": auto.status}}

    if tool_name == "resend_unopened":
        cid = int(args["campaign_id"])
        camp = db.query(BrandCampaign).filter(BrandCampaign.id == cid, BrandCampaign.brand_id == brand.id).first()
        if not camp:
            raise ValueError(f"Campaign #{cid} not found.")
        queued = enqueue_resend_unopened_jobs(brand, camp, db)
        db.commit()
        return {"queued_unopened": queued, "campaign_id": cid}

    if tool_name == "run_worker_tick":
        if principal.assigned_brand_id is not None or principal.role != "admin":
            raise PermissionError("Only Global Administrators can run a system worker tick.")
        stats = process_pending_deliveries(db)
        return {"worker_stats": stats}

    raise ValueError(f"Unknown tool: {tool_name}")


def _describe_pending_action(tool_name: str, args: dict[str, Any]) -> str:
    if tool_name == "create_list":
        return f"Create mailing list '{args.get('list_name')}' ({args.get('opt_in_type', 'single')} opt-in)"
    if tool_name == "add_subscriber":
        return f"Add subscriber {args.get('email')} ({args.get('name')})"
    if tool_name == "add_blocklist_entry":
        return f"Add {args.get('entry_type', 'domain')} '{args.get('value')}' to blocklist"
    if tool_name == "create_campaign":
        return f"Create {args.get('status', 'draft')} campaign '{args.get('subject')}'"
    if tool_name == "create_automation":
        return f"Create visual automation workflow '{args.get('name')}'"
    if tool_name == "resend_unopened":
        return f"Queue follow-up send to unopened subscribers on campaign #{args.get('campaign_id')}"
    if tool_name == "run_worker_tick":
        return "Trigger an immediate SMTP delivery worker dispatch pass"
    return f"Execute {tool_name}"


def _heuristic_fallback_turn(
    user_text: str,
    principal: AuthPrincipal,
    context_brand_id: int | None,
    auto_approve: bool,
    db: Session,
) -> tuple[str, list[dict[str, Any]], dict[str, Any] | None, str]:
    """Deterministic intent router used when no external AI provider is configured or offline."""
    lower = user_text.strip().lower()

    def _run_or_confirm(tool: str, args: dict[str, Any]) -> tuple[str, list[dict[str, Any]], dict[str, Any] | None, str]:
        if auto_approve:
            res = execute_agent_tool(tool, args, principal, context_brand_id, db)
            return (
                f"Done! Executed **{tool}**:\n```json\n{json.dumps(res, indent=2)}\n```",
                [{"name": tool, "arguments": args, "result": res}],
                None,
                "executed",
            )
        pending = {
            "tool": tool,
            "arguments": args,
            "brand_id": context_brand_id,
            "summary": _describe_pending_action(tool, args),
        }
        return (
            f"I prepared the following action for your confirmation:\n\n**{pending['summary']}**\n\nClick **Confirm Action** below to execute it.",
            [],
            pending,
            "pending",
        )

    if re.search(r"\b(list|show|get)\b.*\bbrands?\b", lower):
        res = execute_agent_tool("list_brands", {}, principal, context_brand_id, db)
        lines = [f"- **#{b['id']} {b['brand_name']}** (`{b['from_email']}`, limit: {b['limit']})" for b in res["brands"]]
        return "Here are the accessible brands:\n" + ("\n".join(lines) or "_None found._"), [{"name": "list_brands", "result": res}], None, ""

    if re.search(r"\b(list|show|get)\b.*\bcampaigns?\b", lower):
        res = execute_agent_tool("list_campaigns", {}, principal, context_brand_id, db)
        lines = [
            f"- **#{c['id']} {c['subject']}** — `{c['status']}`, {c['recipients_count']} recipients (Open {c['open_rate']}, Click {c['click_rate']})"
            for c in res["campaigns"]
        ]
        return f"Campaigns for **{res['brand']}**:\n" + ("\n".join(lines) or "_No campaigns yet._"), [{"name": "list_campaigns", "result": res}], None, ""

    if re.search(r"\b(list|show|get)\b.*\blists?\b", lower):
        res = execute_agent_tool("list_brand_lists", {}, principal, context_brand_id, db)
        lines = [
            f"- **#{l['id']} {l['list_name']}** (`{l['opt_in_type']}`, {l['subscribers_count']} subscribers)"
            for l in res["lists"]
        ]
        return f"Lists in **{res['brand']}**:\n" + ("\n".join(lines) or "_No lists yet._"), [{"name": "list_brand_lists", "result": res}], None, ""

    if re.search(r"\b(list|show|get)\b.*\bsmtp\b", lower):
        res = execute_agent_tool("list_smtp_servers", {}, principal, context_brand_id, db)
        lines = [f"- **#{s['id']} {s['name']}** (`{s['provider']}` @ `{s['host']}`)" for s in res["smtp_servers"]]
        return "Configured SMTP relays:\n" + ("\n".join(lines) or "_None configured._"), [{"name": "list_smtp_servers", "result": res}], None, ""

    list_match = re.search(r"\bcreate\s+(?:a\s+)?(?:new\s+)?(?:mailing\s+)?list\s+(?:named\s+|called\s+)?[\"']?([a-zA-Z0-9 _-]{2,80})[\"']?", user_text, re.IGNORECASE)
    if list_match:
        opt_in = "double" if "double" in lower else "single"
        return _run_or_confirm("create_list", {"list_name": list_match.group(1).strip(), "opt_in_type": opt_in})

    block_match = re.search(r"\bblock\s+(?:domain\s+|email\s+)?([a-zA-Z0-9._+-]+@[a-zA-Z0-9.-]+|[a-zA-Z0-9.-]+\.[a-z]{2,})", user_text, re.IGNORECASE)
    if block_match:
        target = block_match.group(1).strip().lower()
        etype = "email" if "@" in target else "domain"
        return _run_or_confirm("add_blocklist_entry", {"entry_type": etype, "value": target, "reason": "Requested via AI Copilot"})

    camp_match = re.search(r"\b(?:draft|create)\s+(?:a\s+)?campaign\s+(?:about|titled|subject\s+|named\s+)?[\"']?([^\"'\n]{3,120})[\"']?", user_text, re.IGNORECASE)
    if camp_match:
        subj = camp_match.group(1).strip()
        return _run_or_confirm(
            "create_campaign",
            {
                "subject": subj,
                "body_html": f"<p>Hi [Name,fallback=there],</p><p>Here is our latest update: <strong>{subj}</strong>.</p><p><a href=\"[webversion]\">View in browser</a> | <a href=\"[unsubscribe]\">Unsubscribe</a></p>",
                "status": "draft",
            },
        )

    auto_match = re.search(r"\b(?:create|build)\s+(?:an?\s+)?automation\s+(?:flow\s+)?(?:named\s+|for\s+)?[\"']?([^\"'\n]{3,120})[\"']?", user_text, re.IGNORECASE)
    if auto_match:
        name = auto_match.group(1).strip()
        return _run_or_confirm("create_automation", {"name": name, "email_subject": f"Welcome: {name}", "delay_days": 2})

    return (
        "I'm ready to help manage Inboxy! Ask me to:\n"
        "- **Inspect data**: `list brands`, `list campaigns`, `list lists`, `list smtp servers`\n"
        "- **Manage resources**: `create list VIP Launch`, `draft campaign Spring Product Launch`, `create automation Welcome Series`, or `block domain spam.example`\n\n"
        "*(Tip: Connect an OpenAI, Claude, AWS Bedrock, or Azure AI Foundry key in **System → AI Providers** for full natural-language reasoning.)*",
        [],
        None,
        "",
    )


def run_copilot_turn(
    user_text: str,
    history: list[dict[str, Any]],
    principal: AuthPrincipal,
    context_brand_id: int | None,
    auto_approve: bool,
    db: Session,
    http_client: httpx.Client | None = None,
) -> tuple[str, list[dict[str, Any]], dict[str, Any] | None, str]:
    """Process one conversational management turn via configured LLM or built-in intent router."""
    provider = select_active_ai_provider(db, brand_id=context_brand_id or principal.assigned_brand_id)
    if provider is None:
        return _heuristic_fallback_turn(user_text, principal, context_brand_id, auto_approve, db)

    sys_prompt = (
        "You are the Inboxy Application Management Copilot. Use the provided tools to inspect or manage "
        "brands, campaigns, mailing lists, subscribers, blocklists, automations, and SMTP relays on behalf of "
        f"{principal.name} ({principal.email}, role={principal.role}, assigned_brand_id={principal.assigned_brand_id}). "
        "Always respect RBAC and brand boundaries. Never fabricate IDs or metrics."
    )
    llm_messages: list[dict[str, Any]] = [{"role": "system", "content": sys_prompt}]
    for item in history[-10:]:
        llm_messages.append({"role": item["role"], "content": item["content"]})
    llm_messages.append({"role": "user", "content": user_text})

    try:
        res: AiCompletionResult = complete_chat(provider, llm_messages, tools=AGENT_TOOLS, http_client=http_client)
    except Exception:
        return _heuristic_fallback_turn(user_text, principal, context_brand_id, auto_approve, db)

    if not res.tool_calls:
        return res.content or "Done.", [], None, ""

    executed_calls: list[dict[str, Any]] = []
    for tc in res.tool_calls:
        if tc.name in MUTATING_TOOLS and not auto_approve:
            pending = {
                "tool": tc.name,
                "arguments": tc.arguments,
                "brand_id": context_brand_id,
                "summary": _describe_pending_action(tc.name, tc.arguments),
            }
            return (
                res.content or f"Please confirm action: **{pending['summary']}**",
                executed_calls,
                pending,
                "pending",
            )
        tool_result = execute_agent_tool(tc.name, tc.arguments, principal, context_brand_id, db)
        executed_calls.append({"name": tc.name, "arguments": tc.arguments, "result": tool_result})

    if not res.content:
        summary_lines = [f"- **{c['name']}** completed" for c in executed_calls]
        reply = "\n".join(summary_lines)
    else:
        reply = res.content
    return reply, executed_calls, None, "executed" if executed_calls else ""


def generate_email_content(
    action: str,
    prompt: str,
    brand: Brand,
    current_subject: str,
    current_body: str,
    db: Session,
    http_client: httpx.Client | None = None,
) -> dict[str, Any]:
    """Generate campaign subjects, A/B Variant B alternatives, or HTML email body using active AI provider."""
    provider = select_active_ai_provider(db, brand_id=brand.id)
    if provider is not None:
        sys_msg = (
            f"You are an email copywriter for {brand.brand_name}. Always return valid JSON with keys "
            "`subject`, `ab_variant_b_subject`, `body_html`, and `suggestions` (list of 3 subject strings). "
            "Preserve Inboxy tags: [Name,fallback=there], [webversion], [unsubscribe]."
        )
        user_msg = (
            f"Action: {action}\nPrompt: {prompt}\nCurrent subject: {current_subject}\nCurrent body: {current_body[:2000]}"
        )
        try:
            comp = complete_chat(
                provider,
                [{"role": "system", "content": sys_msg}, {"role": "user", "content": user_msg}],
                http_client=http_client,
            )
            cleaned = comp.content.strip()
            if cleaned.startswith("```"):
                cleaned = re.sub(r"^```(?:json)?|```$", "", cleaned, flags=re.MULTILINE).strip()
            parsed = json.loads(cleaned)
            if isinstance(parsed, dict):
                return {
                    "subject": str(parsed.get("subject", current_subject or f"{brand.brand_name} Update")),
                    "ab_variant_b_subject": str(parsed.get("ab_variant_b_subject", "")),
                    "body_html": str(parsed.get("body_html", current_body)),
                    "suggestions": [str(s) for s in (parsed.get("suggestions") or [])[:5]],
                    "provider_used": f"{provider.name} ({provider.model_id})",
                }
        except Exception:
            pass

    topic = prompt.strip() or current_subject.strip() or f"{brand.brand_name} Update"
    subj = current_subject.strip() or f"{topic} — Exclusive Update for [Name,fallback=you]"
    alt_subj = f"Quick look inside: {topic}"
    html = (
        f"<p>Hi [Name,fallback=there],</p>"
        f"<p>We wanted to share something special regarding <strong>{topic}</strong> from {brand.brand_name}.</p>"
        f"<p><a href=\"https://example.com\">Learn more</a> or <a href=\"[webversion]\">read this update online</a>.</p>"
        f"<p>Prefer fewer emails? <a href=\"[unsubscribe]\">Unsubscribe anytime</a>.</p>"
    )
    if action == "rewrite_tone" and current_body.strip():
        html = current_body
    return {
        "subject": subj,
        "ab_variant_b_subject": alt_subj,
        "body_html": html,
        "suggestions": [subj, alt_subj, f"[Action Needed] {topic}"],
        "provider_used": f"{provider.name} (fallback)" if provider else "Inboxy Built-In Copy Studio",
    }
