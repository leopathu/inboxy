import json
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from app.api.v1.endpoints.blocklist import find_blocklist_match
from app.core.auth import AuthPrincipal, require_brand_editor, require_brand_viewer
from app.db.database import get_db
from app.models.admin import ActivityLog, Brand, BrandAutomation, BrandList, BrandSubscriber, utc_now
from app.schemas.admin import (
    AutomationEdge,
    AutomationFlowGraph,
    AutomationNode,
    AutomationSimulateRequest,
    AutomationSimulateResponse,
    AutomationStatus,
    AutomationTraceStep,
    AutomationTriggerType,
    BrandAutomationCollectionResponse,
    BrandAutomationCreate,
    BrandAutomationRead,
    BrandAutomationUpdate,
    BrandEventTriggerRequest,
    BrandEventTriggerResponse,
)
from app.services.delivery import enroll_subscriber_in_automations

router = APIRouter(
    prefix="/brands/{brand_id}/automations",
    tags=["automations"],
    dependencies=[Depends(require_brand_viewer)],
)
events_router = APIRouter(prefix="/brands/{brand_id}/events", tags=["automations"])


def _get_brand_or_404(brand_id: int, db: Session) -> Brand:
    brand = db.query(Brand).filter(Brand.id == brand_id).first()
    if not brand:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Brand not found.")
    return brand


def _get_automation_or_404(
    brand_id: int, automation_id: int, db: Session
) -> BrandAutomation:
    automation = (
        db.query(BrandAutomation)
        .filter(BrandAutomation.id == automation_id, BrandAutomation.brand_id == brand_id)
        .first()
    )
    if not automation:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Automation not found.")
    return automation


def _default_flow(
    brand: Brand,
    trigger_type: AutomationTriggerType,
    trigger_list_id: int | None,
) -> AutomationFlowGraph:
    return AutomationFlowGraph(
        nodes=[
            AutomationNode(
                id="trigger-1",
                type="trigger",
                label="When subscriber joins list",
                config={
                    "trigger_type": trigger_type,
                    "list_id": trigger_list_id,
                    "tag": "",
                },
            ),
            AutomationNode(
                id="email-1",
                type="send_email",
                label="Send Welcome Email",
                config={
                    "subject": f"Welcome to {brand.brand_name}",
                    "from_name": brand.from_name,
                    "from_email": brand.from_email,
                    "reply_to_email": brand.reply_to_email,
                    "body_html": (
                        f"<p>Hi [Name,fallback=there],</p>"
                        f"<p>Welcome to <strong>{brand.brand_name}</strong>! We&apos;re excited to have you.</p>"
                        f"<p><a href=\"[unsubscribe]\">Unsubscribe</a></p>"
                    ),
                    "track_opens": True,
                    "track_clicks": True,
                },
            ),
        ],
        edges=[
            AutomationEdge(
                id="edge-trigger-1-email-1",
                source="trigger-1",
                target="email-1",
                branch="default",
            )
        ],
    )


def _serialize_automation(automation: BrandAutomation) -> BrandAutomationRead:
    try:
        raw_flow = json.loads(automation.flow_json or "{}")
        flow = AutomationFlowGraph(**raw_flow) if isinstance(raw_flow, dict) else AutomationFlowGraph()
    except (json.JSONDecodeError, TypeError, ValueError):
        flow = AutomationFlowGraph()

    return BrandAutomationRead(
        id=automation.id,
        brand_id=automation.brand_id,
        name=automation.name,
        description=automation.description,
        status=automation.status,  # type: ignore[arg-type]
        trigger_type=automation.trigger_type,  # type: ignore[arg-type]
        trigger_list_id=automation.trigger_list_id,
        flow=flow,
        enrolled_count=automation.enrolled_count,
        completed_count=automation.completed_count,
        created_at=automation.created_at,
        updated_at=automation.updated_at,
    )


def _validate_flow_for_activation(flow: AutomationFlowGraph) -> list[str]:
    warnings: list[str] = []
    triggers = [n for n in flow.nodes if n.type == "trigger"]
    if len(triggers) != 1:
        warnings.append("Workflow must contain exactly one Trigger node.")

    action_nodes = [n for n in flow.nodes if n.type in {"send_email", "delay", "condition", "list_action"}]
    if not action_nodes:
        warnings.append("Add at least one action, email, or delay step before activating.")

    for node in flow.nodes:
        if node.type == "send_email":
            subject = str(node.config.get("subject", "")).strip()
            body = str(node.config.get("body_html", "")).strip()
            if len(subject) < 2:
                warnings.append(f'Email step "{node.label}" is missing a subject.')
            if not body:
                warnings.append(f'Email step "{node.label}" has an empty email body.')
        elif node.type == "delay":
            amount = int(node.config.get("amount", 0) or 0)
            if amount < 1:
                warnings.append(f'Delay step "{node.label}" must wait at least 1 unit.')
    return warnings


def _validate_trigger_list(brand_id: int, list_id: int | None, db: Session) -> None:
    if list_id is None:
        return
    found = (
        db.query(BrandList.id)
        .filter(BrandList.id == list_id, BrandList.brand_id == brand_id)
        .first()
    )
    if not found:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Selected trigger subscriber list not found for this brand.",
        )


@router.get("", response_model=BrandAutomationCollectionResponse)
def list_brand_automations(
    brand_id: int,
    status_filter: Literal["all", "draft", "active", "paused"] = Query(
        default="all", alias="status"
    ),
    search: str | None = Query(default=None),
    db: Session = Depends(get_db),
) -> BrandAutomationCollectionResponse:
    """List visual email automations configured for a brand."""
    _get_brand_or_404(brand_id, db)

    all_rows = (
        db.query(BrandAutomation)
        .filter(BrandAutomation.brand_id == brand_id)
        .order_by(BrandAutomation.updated_at.desc(), BrandAutomation.id.desc())
        .all()
    )
    active_count = sum(1 for row in all_rows if row.status == "active")
    total_enrolled = sum(row.enrolled_count for row in all_rows)
    total_completed = sum(row.completed_count for row in all_rows)

    query = db.query(BrandAutomation).filter(BrandAutomation.brand_id == brand_id)
    if status_filter != "all":
        query = query.filter(BrandAutomation.status == status_filter)
    if search and search.strip():
        pattern = f"%{search.strip().lower()}%"
        query = query.filter(
            or_(
                func.lower(BrandAutomation.name).like(pattern),
                func.lower(BrandAutomation.description).like(pattern),
            )
        )
    items = query.order_by(BrandAutomation.updated_at.desc(), BrandAutomation.id.desc()).all()

    return BrandAutomationCollectionResponse(
        items=[_serialize_automation(item) for item in items],
        total=len(items),
        active_count=active_count,
        total_enrolled=total_enrolled,
        total_completed=total_completed,
    )


@router.post("", response_model=BrandAutomationRead, status_code=status.HTTP_201_CREATED)
def create_brand_automation(
    brand_id: int,
    payload: BrandAutomationCreate,
    _: AuthPrincipal = Depends(require_brand_editor),
    db: Session = Depends(get_db),
) -> BrandAutomationRead:
    """Create a new email automation workflow under a brand."""
    brand = _get_brand_or_404(brand_id, db)
    _validate_trigger_list(brand.id, payload.trigger_list_id, db)

    flow = payload.flow or _default_flow(brand, payload.trigger_type, payload.trigger_list_id)
    if payload.status == "active":
        issues = _validate_flow_for_activation(flow)
        if issues:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail=issues[0],
            )

    now = utc_now()
    automation = BrandAutomation(
        brand_id=brand.id,
        name=payload.name.strip(),
        description=payload.description.strip(),
        status=payload.status,
        trigger_type=payload.trigger_type,
        trigger_list_id=payload.trigger_list_id,
        flow_json=flow.model_dump_json(),
        enrolled_count=0,
        completed_count=0,
        created_at=now,
        updated_at=now,
    )
    db.add(automation)
    db.add(
        ActivityLog(
            actor_name=brand.from_name,
            actor_email=brand.admin_email,
            action="Created email automation",
            target=f"{brand.brand_name}: {automation.name}",
            status="success",
            details=f"Trigger={automation.trigger_type}, steps={len(flow.nodes)}.",
            created_at=now,
        )
    )
    db.commit()
    db.refresh(automation)
    return _serialize_automation(automation)


@router.get("/{automation_id}", response_model=BrandAutomationRead)
def get_brand_automation(
    brand_id: int,
    automation_id: int,
    db: Session = Depends(get_db),
) -> BrandAutomationRead:
    """Retrieve a single automation workflow and its visual flow graph."""
    _get_brand_or_404(brand_id, db)
    automation = _get_automation_or_404(brand_id, automation_id, db)
    return _serialize_automation(automation)


@router.patch("/{automation_id}", response_model=BrandAutomationRead)
def update_brand_automation(
    brand_id: int,
    automation_id: int,
    payload: BrandAutomationUpdate,
    _: AuthPrincipal = Depends(require_brand_editor),
    db: Session = Depends(get_db),
) -> BrandAutomationRead:
    """Persist visual workflow graph changes, trigger settings, or status."""
    brand = _get_brand_or_404(brand_id, db)
    automation = _get_automation_or_404(brand_id, automation_id, db)
    _validate_trigger_list(brand.id, payload.trigger_list_id, db)

    if payload.status == "active":
        issues = _validate_flow_for_activation(payload.flow)
        if issues:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail=issues[0],
            )

    now = utc_now()
    automation.name = payload.name.strip()
    automation.description = payload.description.strip()
    automation.status = payload.status
    automation.trigger_type = payload.trigger_type
    automation.trigger_list_id = payload.trigger_list_id
    automation.flow_json = payload.flow.model_dump_json()
    automation.updated_at = now

    db.add(
        ActivityLog(
            actor_name=brand.from_name,
            actor_email=brand.admin_email,
            action=f"Updated automation ({payload.status})",
            target=f"{brand.brand_name}: {automation.name}",
            status="success",
            details=f"Trigger={automation.trigger_type}, nodes={len(payload.flow.nodes)}.",
            created_at=now,
        )
    )
    db.commit()
    db.refresh(automation)
    return _serialize_automation(automation)


@router.post("/{automation_id}/duplicate", response_model=BrandAutomationRead, status_code=status.HTTP_201_CREATED)
def duplicate_brand_automation(
    brand_id: int,
    automation_id: int,
    _: AuthPrincipal = Depends(require_brand_editor),
    db: Session = Depends(get_db),
) -> BrandAutomationRead:
    """Clone an existing automation workflow into a new draft."""
    brand = _get_brand_or_404(brand_id, db)
    source = _get_automation_or_404(brand_id, automation_id, db)
    now = utc_now()
    clone = BrandAutomation(
        brand_id=brand.id,
        name=f"{source.name} (Copy)"[:160],
        description=source.description,
        status="draft",
        trigger_type=source.trigger_type,
        trigger_list_id=source.trigger_list_id,
        flow_json=source.flow_json,
        enrolled_count=0,
        completed_count=0,
        created_at=now,
        updated_at=now,
    )
    db.add(clone)
    db.add(
        ActivityLog(
            actor_name=brand.from_name,
            actor_email=brand.admin_email,
            action="Duplicated email automation",
            target=f"{brand.brand_name}: {clone.name}",
            status="success",
            details=f"Cloned from automation #{source.id}.",
            created_at=now,
        )
    )
    db.commit()
    db.refresh(clone)
    return _serialize_automation(clone)


@router.delete("/{automation_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_brand_automation(
    brand_id: int,
    automation_id: int,
    _: AuthPrincipal = Depends(require_brand_editor),
    db: Session = Depends(get_db),
) -> None:
    """Delete a brand automation workflow."""
    brand = _get_brand_or_404(brand_id, db)
    automation = _get_automation_or_404(brand_id, automation_id, db)
    name = automation.name
    db.delete(automation)
    db.add(
        ActivityLog(
            actor_name=brand.from_name,
            actor_email=brand.admin_email,
            action="Deleted email automation",
            target=f"{brand.brand_name}: {name}",
            status="warning",
            details="Automation workflow removed.",
            created_at=utc_now(),
        )
    )
    db.commit()


def _delay_to_hours(amount: int, unit: str) -> float:
    if unit == "minutes":
        return round(amount / 60.0, 2)
    if unit == "hours":
        return float(amount)
    if unit == "days":
        return float(amount * 24)
    if unit == "weeks":
        return float(amount * 24 * 7)
    return float(amount)


@router.post("/{automation_id}/simulate", response_model=AutomationSimulateResponse)
def simulate_brand_automation(
    brand_id: int,
    automation_id: int,
    payload: AutomationSimulateRequest,
    _: AuthPrincipal = Depends(require_brand_viewer),
    db: Session = Depends(get_db),
) -> AutomationSimulateResponse:
    """Validate and trace an example contact journey through the workflow graph."""
    _get_brand_or_404(brand_id, db)
    automation = _get_automation_or_404(brand_id, automation_id, db)
    serialized = _serialize_automation(automation)
    flow = serialized.flow

    warnings = _validate_flow_for_activation(flow)
    nodes_by_id = {node.id: node for node in flow.nodes}
    outgoing: dict[str, list[AutomationEdge]] = {}
    for edge in flow.edges:
        outgoing.setdefault(edge.source, []).append(edge)

    trigger_node = next((node for node in flow.nodes if node.type == "trigger"), None)
    if not trigger_node:
        return AutomationSimulateResponse(
            valid=False,
            warnings=warnings or ["Missing trigger node."],
            steps=[],
            visited_node_ids=[],
            total_delay_hours=0.0,
        )

    steps: list[AutomationTraceStep] = []
    visited: list[str] = []
    seen: set[str] = set()
    total_delay_hours = 0.0
    current: AutomationNode | None = trigger_node
    incoming_branch: Literal["default", "yes", "no"] = "default"

    while current is not None and current.id not in seen and len(steps) < 50:
        seen.add(current.id)
        visited.append(current.id)
        detail = ""
        next_edge: AutomationEdge | None = None
        edges = outgoing.get(current.id, [])

        if current.type == "trigger":
            detail = f"Enrolled {payload.contact_email} via {current.config.get('trigger_type', automation.trigger_type)}."
            next_edge = edges[0] if edges else None
        elif current.type == "send_email":
            subj = str(current.config.get("subject", "(No subject)"))
            detail = f'Queued email "{subj}" to {payload.contact_email}.'
            next_edge = edges[0] if edges else None
        elif current.type == "delay":
            amount = int(current.config.get("amount", 1) or 1)
            unit = str(current.config.get("unit", "days"))
            total_delay_hours += _delay_to_hours(amount, unit)
            detail = f"Waited {amount} {unit}."
            next_edge = edges[0] if edges else None
        elif current.type == "condition":
            choice = payload.branch_choices.get(current.id, "yes")
            rule = str(current.config.get("rule", "opened_email"))
            detail = f'Evaluated "{rule}" -> branched {choice.upper()}.'
            next_edge = next((e for e in edges if e.branch == choice), None)
        elif current.type == "list_action":
            action_kind = str(current.config.get("action", "add_tag"))
            target_val = str(current.config.get("value", ""))
            detail = f"Executed subscriber action ({action_kind}: {target_val or 'list update'})."
            next_edge = edges[0] if edges else None
        else:
            detail = "Reached goal and exited workflow."
            next_edge = None

        steps.append(
            AutomationTraceStep(
                node_id=current.id,
                type=current.type,
                label=current.label,
                branch_taken=incoming_branch,
                detail=detail,
            )
        )

        if next_edge is None:
            break
        incoming_branch = next_edge.branch
        current = nodes_by_id.get(next_edge.target)

    return AutomationSimulateResponse(
        valid=len(warnings) == 0,
        warnings=warnings,
        steps=steps,
        visited_node_ids=visited,
        total_delay_hours=round(total_delay_hours, 2),
    )


@events_router.post("", response_model=BrandEventTriggerResponse)
def ingest_brand_api_event(
    brand_id: int,
    payload: BrandEventTriggerRequest,
    _: AuthPrincipal = Depends(require_brand_editor),
    db: Session = Depends(get_db),
) -> BrandEventTriggerResponse:
    """Ingest an external custom event (`api_event`) and enroll the contact in matching active automations."""
    brand = _get_brand_or_404(brand_id, db)
    email = str(payload.email).strip().lower()
    if find_blocklist_match(brand.id, email, db):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Contact is suppressed on brand blocklist.")

    now = utc_now()
    sub = (
        db.query(BrandSubscriber)
        .filter(BrandSubscriber.brand_id == brand.id, func.lower(BrandSubscriber.email) == email)
        .first()
    )
    merged_cf: dict[str, str] = {str(k): str(v) for k, v in payload.custom_fields.items()}
    merged_cf["last_api_event"] = payload.event_name.strip()

    if sub is None:
        sub = BrandSubscriber(
            brand_id=brand.id,
            name=payload.name.strip() or email.split("@")[0],
            email=email,
            list_name="API Events",
            status="active",
            custom_fields_json=json.dumps(merged_cf),
            subscribed_at=now,
        )
        db.add(sub)
        db.flush()
    else:
        try:
            existing_cf = json.loads(sub.custom_fields_json or "{}")
            if not isinstance(existing_cf, dict):
                existing_cf = {}
        except json.JSONDecodeError:
            existing_cf = {}
        existing_cf.update(merged_cf)
        sub.custom_fields_json = json.dumps(existing_cf)
        db.flush()

    enrolled = enroll_subscriber_in_automations(brand.id, sub.list_id, "api_event", sub, db)
    db.add(
        ActivityLog(
            actor_name=brand.from_name,
            actor_email=brand.admin_email,
            action=f"Ingested API event ({payload.event_name.strip()})",
            target=f"{brand.brand_name}: {email}",
            status="success",
            details=f"Enrolled into {enrolled} automation(s).",
            created_at=now,
        )
    )
    db.commit()
    return BrandEventTriggerResponse(
        event_name=payload.event_name.strip(),
        subscriber_email=email,
        enrolled_automations=enrolled,
    )
