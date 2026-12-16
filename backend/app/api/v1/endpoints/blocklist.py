import csv
import io
import re
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import StreamingResponse
from pydantic import EmailStr, TypeAdapter, ValidationError
from sqlalchemy import and_, func, or_
from sqlalchemy.orm import Session

from app.core.auth import AuthPrincipal, require_brand_editor, require_brand_viewer
from app.db.database import get_db
from app.models.admin import ActivityLog, Brand, BrandBlocklistEntry, utc_now
from app.schemas.admin import (
    BlocklistBulkDeleteRequest,
    BlocklistBulkImportRequest,
    BlocklistBulkImportResponse,
    BlocklistCollectionResponse,
    BlocklistEntryType,
    BrandBlocklistCreate,
    BrandBlocklistEntryRead,
)

router = APIRouter(
    prefix="/brands/{brand_id}/blocklist",
    tags=["blocklist"],
    dependencies=[Depends(require_brand_viewer)],
)

_EMAIL_ADAPTER = TypeAdapter(EmailStr)
_DOMAIN_REGEX = re.compile(
    r"^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9][a-z0-9-]{0,61}[a-z0-9]$"
)
_HEADER_NAMES = {"email", "domain", "value", "address", "host"}


def _get_brand_or_404(brand_id: int, db: Session) -> Brand:
    brand = db.query(Brand).filter(Brand.id == brand_id).first()
    if not brand:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Brand not found.")
    return brand


def normalize_blocklist_value(entry_type: BlocklistEntryType, raw: str) -> str | None:
    """Normalize and validate an email address or domain for blocklist storage."""
    cleaned = raw.strip().lower()
    if not cleaned:
        return None

    if entry_type == "email":
        try:
            validated = _EMAIL_ADAPTER.validate_python(cleaned)
            return str(validated).lower()
        except ValidationError:
            return None

    # Domain normalization: strip scheme, leading @/*., and any path/query suffix
    cleaned = re.sub(r"^https?://", "", cleaned)
    cleaned = cleaned.split("/", 1)[0].split("?", 1)[0].split("#", 1)[0]
    cleaned = cleaned.lstrip("@*.")
    if ":" in cleaned:
        cleaned = cleaned.split(":", 1)[0]
    if not cleaned or len(cleaned) > 255 or not _DOMAIN_REGEX.match(cleaned):
        return None
    return cleaned


def find_blocklist_match(
    brand_id: int, email: str, db: Session
) -> BrandBlocklistEntry | None:
    """Return matching email or domain blocklist entry for the brand, if any."""
    normalized_email = email.strip().lower()
    if not normalized_email or "@" not in normalized_email:
        return None
    domain = normalized_email.rsplit("@", 1)[-1]
    return (
        db.query(BrandBlocklistEntry)
        .filter(
            BrandBlocklistEntry.brand_id == brand_id,
            or_(
                and_(
                    BrandBlocklistEntry.entry_type == "email",
                    BrandBlocklistEntry.value == normalized_email,
                ),
                and_(
                    BrandBlocklistEntry.entry_type == "domain",
                    BrandBlocklistEntry.value == domain,
                ),
            ),
        )
        .first()
    )


def _parse_bulk_entries(
    entry_type: BlocklistEntryType, csv_text: str, default_reason: str
) -> list[tuple[str, str]]:
    """Parse CSV rows, newline lists, or comma/semicolon lists into (raw_value, reason) pairs."""
    lines = [
        line.strip()
        for line in csv_text.splitlines()
        if line.strip() and not line.strip().startswith("#")
    ]
    if not lines:
        return []

    first_cols = [c.strip().lower() for c in next(csv.reader([lines[0]]))]
    if first_cols and first_cols[0] in _HEADER_NAMES:
        reader = csv.DictReader(io.StringIO("\n".join(lines)))
        val_key = first_cols[0]
        pairs: list[tuple[str, str]] = []
        for row in reader:
            lowered = {(k or "").strip().lower(): (v or "").strip() for k, v in row.items()}
            val = lowered.get(val_key, "")
            reason = (
                lowered.get("reason")
                or lowered.get("note")
                or lowered.get("notes")
                or default_reason
            )
            if val:
                pairs.append((val, reason[:255]))
        return pairs

    pairs = []
    for line in lines:
        if ";" in line and "," not in line:
            cols = [c.strip() for c in line.split(";") if c.strip()]
        else:
            cols = [c.strip() for c in next(csv.reader([line])) if c.strip()]
        if not cols:
            continue
        if len(cols) == 1:
            pairs.append((cols[0], default_reason))
        elif normalize_blocklist_value(entry_type, cols[1]) is not None:
            for item in cols:
                pairs.append((item, default_reason))
        else:
            pairs.append((cols[0], ", ".join(cols[1:])[:255]))
    return pairs


def _filtered_query(
    brand_id: int,
    entry_type: Literal["all", "email", "domain"],
    search: str | None,
    db: Session,
):
    query = db.query(BrandBlocklistEntry).filter(BrandBlocklistEntry.brand_id == brand_id)
    if entry_type in {"email", "domain"}:
        query = query.filter(BrandBlocklistEntry.entry_type == entry_type)
    if search and search.strip():
        pattern = f"%{search.strip().lower()}%"
        query = query.filter(
            or_(
                func.lower(BrandBlocklistEntry.value).like(pattern),
                func.lower(BrandBlocklistEntry.reason).like(pattern),
            )
        )
    return query.order_by(BrandBlocklistEntry.created_at.desc(), BrandBlocklistEntry.id.desc())


@router.get("", response_model=BlocklistCollectionResponse)
def list_blocklist_entries(
    brand_id: int,
    entry_type: Literal["all", "email", "domain"] = Query(default="all"),
    search: str | None = Query(default=None),
    db: Session = Depends(get_db),
) -> BlocklistCollectionResponse:
    """List email and domain blocklist rules for a brand."""
    _get_brand_or_404(brand_id, db)

    email_count = (
        db.query(BrandBlocklistEntry)
        .filter(
            BrandBlocklistEntry.brand_id == brand_id,
            BrandBlocklistEntry.entry_type == "email",
        )
        .count()
    )
    domain_count = (
        db.query(BrandBlocklistEntry)
        .filter(
            BrandBlocklistEntry.brand_id == brand_id,
            BrandBlocklistEntry.entry_type == "domain",
        )
        .count()
    )
    items = _filtered_query(brand_id, entry_type, search, db).all()
    return BlocklistCollectionResponse(
        items=[BrandBlocklistEntryRead.model_validate(item) for item in items],
        total=len(items),
        email_count=email_count,
        domain_count=domain_count,
    )


@router.post("", response_model=BrandBlocklistEntryRead, status_code=status.HTTP_201_CREATED)
def create_blocklist_entry(
    brand_id: int,
    payload: BrandBlocklistCreate,
    _: AuthPrincipal = Depends(require_brand_editor),
    db: Session = Depends(get_db),
) -> BrandBlocklistEntryRead:
    """Add a single email or domain block to a brand's blocklist."""
    brand = _get_brand_or_404(brand_id, db)
    normalized = normalize_blocklist_value(payload.entry_type, payload.value)
    if not normalized:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=(
                "Enter a valid email address (e.g. spam@example.com)."
                if payload.entry_type == "email"
                else "Enter a valid domain name (e.g. example.com)."
            ),
        )

    existing = (
        db.query(BrandBlocklistEntry)
        .filter(
            BrandBlocklistEntry.brand_id == brand.id,
            BrandBlocklistEntry.entry_type == payload.entry_type,
            BrandBlocklistEntry.value == normalized,
        )
        .first()
    )
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"{normalized} is already in the {payload.entry_type} blocklist.",
        )

    now = utc_now()
    entry = BrandBlocklistEntry(
        brand_id=brand.id,
        entry_type=payload.entry_type,
        value=normalized,
        reason=payload.reason.strip(),
        created_at=now,
    )
    db.add(entry)
    db.add(
        ActivityLog(
            actor_name=brand.from_name,
            actor_email=brand.admin_email,
            action=f"Added {payload.entry_type} block",
            target=f"{brand.brand_name}: {normalized}",
            status="warning",
            details=entry.reason or f"Blocked {payload.entry_type} {normalized}.",
            created_at=now,
        )
    )
    db.commit()
    db.refresh(entry)
    return BrandBlocklistEntryRead.model_validate(entry)


@router.post("/bulk-import", response_model=BlocklistBulkImportResponse)
def bulk_import_blocklist(
    brand_id: int,
    payload: BlocklistBulkImportRequest,
    _: AuthPrincipal = Depends(require_brand_editor),
    db: Session = Depends(get_db),
) -> BlocklistBulkImportResponse:
    """Bulk import email blocks or domain blocks from CSV or pasted lines."""
    brand = _get_brand_or_404(brand_id, db)
    default_reason = payload.default_reason.strip()
    parsed_pairs = _parse_bulk_entries(payload.entry_type, payload.csv_text, default_reason)
    if not parsed_pairs:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Provide at least one email address or domain to import.",
        )

    existing_values = {
        row[0]
        for row in db.query(BrandBlocklistEntry.value)
        .filter(
            BrandBlocklistEntry.brand_id == brand.id,
            BrandBlocklistEntry.entry_type == payload.entry_type,
        )
        .all()
    }

    imported = 0
    duplicates = 0
    invalid = 0
    errors: list[str] = []
    now = utc_now()

    for idx, (raw_val, reason) in enumerate(parsed_pairs, start=1):
        normalized = normalize_blocklist_value(payload.entry_type, raw_val)
        if not normalized:
            invalid += 1
            errors.append(f"Row {idx}: invalid {payload.entry_type} '{raw_val}'.")
            continue
        if normalized in existing_values:
            duplicates += 1
            continue

        db.add(
            BrandBlocklistEntry(
                brand_id=brand.id,
                entry_type=payload.entry_type,
                value=normalized,
                reason=reason.strip(),
                created_at=now,
            )
        )
        existing_values.add(normalized)
        imported += 1

    if imported > 0:
        db.add(
            ActivityLog(
                actor_name=brand.from_name,
                actor_email=brand.admin_email,
                action=f"Bulk imported {payload.entry_type} blocks",
                target=brand.brand_name,
                status="warning",
                details=f"Imported={imported}, duplicates={duplicates}, invalid={invalid}.",
                created_at=now,
            )
        )
    db.commit()
    return BlocklistBulkImportResponse(
        entry_type=payload.entry_type,
        imported=imported,
        duplicates=duplicates,
        invalid=invalid,
        errors=errors[:25],
    )


@router.post("/bulk-delete")
def bulk_delete_blocklist(
    brand_id: int,
    payload: BlocklistBulkDeleteRequest,
    _: AuthPrincipal = Depends(require_brand_editor),
    db: Session = Depends(get_db),
) -> dict[str, int]:
    """Delete multiple blocklist entries at once."""
    brand = _get_brand_or_404(brand_id, db)
    entries = (
        db.query(BrandBlocklistEntry)
        .filter(
            BrandBlocklistEntry.brand_id == brand.id,
            BrandBlocklistEntry.id.in_(payload.entry_ids),
        )
        .all()
    )
    deleted_count = len(entries)
    for item in entries:
        db.delete(item)
    if deleted_count > 0:
        db.add(
            ActivityLog(
                actor_name=brand.from_name,
                actor_email=brand.admin_email,
                action="Removed blocklist entries",
                target=brand.brand_name,
                status="success",
                details=f"Removed {deleted_count} blocklist rule(s).",
                created_at=utc_now(),
            )
        )
    db.commit()
    return {"deleted_count": deleted_count}


@router.delete("/{entry_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_blocklist_entry(
    brand_id: int,
    entry_id: int,
    _: AuthPrincipal = Depends(require_brand_editor),
    db: Session = Depends(get_db),
) -> None:
    """Remove a single blocklist entry."""
    brand = _get_brand_or_404(brand_id, db)
    entry = (
        db.query(BrandBlocklistEntry)
        .filter(BrandBlocklistEntry.id == entry_id, BrandBlocklistEntry.brand_id == brand.id)
        .first()
    )
    if not entry:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Blocklist entry not found."
        )
    value = entry.value
    entry_type = entry.entry_type
    db.delete(entry)
    db.add(
        ActivityLog(
            actor_name=brand.from_name,
            actor_email=brand.admin_email,
            action=f"Removed {entry_type} block",
            target=f"{brand.brand_name}: {value}",
            status="success",
            details=f"Unblocked {value}.",
            created_at=utc_now(),
        )
    )
    db.commit()


@router.get("/export")
def export_blocklist_csv(
    brand_id: int,
    entry_type: Literal["all", "email", "domain"] = Query(default="all"),
    search: str | None = Query(default=None),
    db: Session = Depends(get_db),
) -> StreamingResponse:
    """Download brand blocklist entries as CSV honoring current filters."""
    brand = _get_brand_or_404(brand_id, db)
    items = _filtered_query(brand_id, entry_type, search, db).all()

    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(["Type", "Value", "Reason", "Blocked At"])
    for item in items:
        writer.writerow([item.entry_type, item.value, item.reason, item.created_at.isoformat()])

    output.seek(0)
    safe_brand = re.sub(r"[^a-zA-Z0-9_-]+", "-", brand.brand_name).strip("-") or "brand"
    suffix = f"-{entry_type}" if entry_type != "all" else ""
    return StreamingResponse(
        iter([output.getvalue()]),
        media_type="text/csv",
        headers={
            "Content-Disposition": f'attachment; filename="{safe_brand}-blocklist{suffix}.csv"'
        },
    )
