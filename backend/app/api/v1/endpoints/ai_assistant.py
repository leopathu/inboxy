from __future__ import annotations

import json
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.auth import AuthPrincipal, get_current_principal
from app.db.database import get_db
from app.models.admin import AiConversation, AiMessage, Brand, utc_now
from app.schemas.admin import (
    AiChatRequest,
    AiChatResponse,
    AiConversationDetailResponse,
    AiConversationRead,
    AiGenerateEmailRequest,
    AiGenerateEmailResponse,
    AiMessageRead,
)
from app.services.ai_agent import execute_agent_tool, generate_email_content, run_copilot_turn

router = APIRouter(prefix="/ai", tags=["ai-copilot"])


def _serialize_message(msg: AiMessage) -> AiMessageRead:
    try:
        tools = json.loads(msg.tool_calls_json or "[]")
        if not isinstance(tools, list):
            tools = []
    except json.JSONDecodeError:
        tools = []
    try:
        pending_raw = json.loads(msg.pending_action_json or "{}")
        pending: dict[str, Any] | None = pending_raw if isinstance(pending_raw, dict) and pending_raw else None
    except json.JSONDecodeError:
        pending = None

    return AiMessageRead(
        id=msg.id,
        conversation_id=msg.conversation_id,
        role=msg.role,
        content=msg.content,
        tool_calls=tools,
        pending_action=pending,
        action_status=msg.action_status,
        created_at=msg.created_at,
    )


def _get_user_conversation_or_404(
    conv_id: int, principal: AuthPrincipal, db: Session
) -> AiConversation:
    conv = db.query(AiConversation).filter(AiConversation.id == conv_id).first()
    if not conv:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Conversation not found.")
    if conv.user_email.lower() != principal.email.lower() and principal.role != "admin":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied to conversation.")
    if principal.assigned_brand_id is not None and conv.brand_id not in {None, principal.assigned_brand_id}:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Brand access denied.")
    return conv


@router.get("/conversations", response_model=list[AiConversationRead])
def list_conversations(
    principal: AuthPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> list[AiConversationRead]:
    """List recent AI Copilot conversations for the authenticated user."""
    q = db.query(AiConversation).filter(AiConversation.user_email == principal.email.lower())
    if principal.assigned_brand_id is not None:
        q = q.filter(AiConversation.brand_id == principal.assigned_brand_id)
    return q.order_by(AiConversation.updated_at.desc(), AiConversation.id.desc()).limit(25).all()


@router.get("/conversations/{conversation_id}", response_model=AiConversationDetailResponse)
def get_conversation_detail(
    conversation_id: int,
    principal: AuthPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> AiConversationDetailResponse:
    """Return a conversation and all its messages."""
    conv = _get_user_conversation_or_404(conversation_id, principal, db)
    msgs = (
        db.query(AiMessage)
        .filter(AiMessage.conversation_id == conv.id)
        .order_by(AiMessage.id.asc())
        .all()
    )
    return AiConversationDetailResponse(
        conversation=conv,
        messages=[_serialize_message(m) for m in msgs],
    )


@router.delete("/conversations/{conversation_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_conversation(
    conversation_id: int,
    principal: AuthPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> None:
    """Delete an AI Copilot conversation."""
    conv = _get_user_conversation_or_404(conversation_id, principal, db)
    db.delete(conv)
    db.commit()


@router.post("/chat", response_model=AiChatResponse)
def chat_with_copilot(
    payload: AiChatRequest,
    principal: AuthPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> AiChatResponse:
    """Send a prompt to the RBAC-scoped Application Management Copilot."""
    if (
        principal.assigned_brand_id is not None
        and payload.brand_id is not None
        and payload.brand_id != principal.assigned_brand_id
    ):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Brand access denied.")
    now = utc_now()
    scoped_brand_id = principal.assigned_brand_id if principal.assigned_brand_id is not None else payload.brand_id

    if payload.conversation_id is not None:
        conv = _get_user_conversation_or_404(payload.conversation_id, principal, db)
    else:
        title = payload.message.strip()[:72]
        conv = AiConversation(
            user_id=principal.user_id,
            user_email=principal.email.lower(),
            brand_id=scoped_brand_id,
            title=title,
            created_at=now,
            updated_at=now,
        )
        db.add(conv)
        db.flush()

    prev_msgs = (
        db.query(AiMessage)
        .filter(AiMessage.conversation_id == conv.id)
        .order_by(AiMessage.id.asc())
        .all()
    )
    history = [{"role": m.role, "content": m.content} for m in prev_msgs]

    user_msg = AiMessage(
        conversation_id=conv.id,
        role="user",
        content=payload.message.strip(),
        created_at=now,
    )
    db.add(user_msg)
    db.flush()

    try:
        reply_text, tool_calls, pending_action, action_status = run_copilot_turn(
            user_text=payload.message.strip(),
            history=history,
            principal=principal,
            context_brand_id=scoped_brand_id or conv.brand_id,
            auto_approve=payload.auto_approve,
            db=db,
        )
    except PermissionError as exc:
        reply_text = f"Permission denied: {exc}"
        tool_calls, pending_action, action_status = [], None, ""
    except ValueError as exc:
        reply_text = f"Unable to complete action: {exc}"
        tool_calls, pending_action, action_status = [], None, ""

    assistant_msg = AiMessage(
        conversation_id=conv.id,
        role="assistant",
        content=reply_text,
        tool_calls_json=json.dumps(tool_calls),
        pending_action_json=json.dumps(pending_action or {}),
        action_status=action_status,
        created_at=utc_now(),
    )
    conv.updated_at = utc_now()
    db.add(assistant_msg)
    db.commit()
    db.refresh(conv)
    db.refresh(user_msg)
    db.refresh(assistant_msg)
    return AiChatResponse(
        conversation=conv,
        user_message=_serialize_message(user_msg),
        assistant_message=_serialize_message(assistant_msg),
    )


@router.post("/conversations/{conversation_id}/messages/{message_id}/confirm", response_model=AiMessageRead)
def confirm_copilot_action(
    conversation_id: int,
    message_id: int,
    principal: AuthPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> AiMessageRead:
    """Confirm and execute a pending mutating action prepared by the AI Copilot."""
    conv = _get_user_conversation_or_404(conversation_id, principal, db)
    msg = (
        db.query(AiMessage)
        .filter(AiMessage.id == message_id, AiMessage.conversation_id == conv.id)
        .first()
    )
    if not msg:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Message not found.")
    if msg.action_status != "pending":
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="No pending action on this message.")

    try:
        pending = json.loads(msg.pending_action_json or "{}")
        tool_name = str(pending["tool"])
        args = dict(pending.get("arguments") or {})
        brand_ctx = pending.get("brand_id") or conv.brand_id
    except (json.JSONDecodeError, KeyError, TypeError) as exc:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail="Corrupt pending action.") from exc

    try:
        res = execute_agent_tool(tool_name, args, principal, brand_ctx, db)
    except PermissionError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail=str(exc)) from exc

    msg.action_status = "executed"
    msg.tool_calls_json = json.dumps([{"name": tool_name, "arguments": args, "result": res}])
    msg.content = f"{msg.content}\n\n✅ Executed **{tool_name}**:\n```json\n{json.dumps(res, indent=2)}\n```"
    conv.updated_at = utc_now()
    db.commit()
    db.refresh(msg)
    return _serialize_message(msg)


@router.post("/conversations/{conversation_id}/messages/{message_id}/cancel", response_model=AiMessageRead)
def cancel_copilot_action(
    conversation_id: int,
    message_id: int,
    principal: AuthPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> AiMessageRead:
    """Cancel a pending mutating action proposed by the AI Copilot."""
    conv = _get_user_conversation_or_404(conversation_id, principal, db)
    msg = (
        db.query(AiMessage)
        .filter(AiMessage.id == message_id, AiMessage.conversation_id == conv.id)
        .first()
    )
    if not msg:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Message not found.")
    if msg.action_status != "pending":
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="No pending action on this message.")

    msg.action_status = "cancelled"
    msg.content = f"{msg.content}\n\nCancelled by user."
    db.commit()
    db.refresh(msg)
    return _serialize_message(msg)


@router.post("/generate-email", response_model=AiGenerateEmailResponse)
def generate_ai_email_copy(
    payload: AiGenerateEmailRequest,
    principal: AuthPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> AiGenerateEmailResponse:
    """Generate campaign subjects, A/B variants, or HTML email body using the brand/system AI model."""
    if principal.assigned_brand_id is not None and principal.assigned_brand_id != payload.brand_id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Brand access denied.")
    brand = db.query(Brand).filter(Brand.id == payload.brand_id).first()
    if not brand:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Brand not found.")

    generated = generate_email_content(
        action=payload.action,
        prompt=payload.prompt,
        brand=brand,
        current_subject=payload.current_subject,
        current_body=payload.current_body,
        db=db,
    )
    return AiGenerateEmailResponse(**generated)
