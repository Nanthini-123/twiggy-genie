from __future__ import annotations

import asyncio
import json
from collections.abc import AsyncIterator
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, Header, HTTPException, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.db import AsyncSessionLocal, get_db
from app.routes.auth import UserProfile, get_current_user
from app.services.commerce import (
    CommerceError,
    cancel_user_order,
    get_order_by_id,
    place_user_order,
    preview_user_order,
)

router = APIRouter(prefix="/api/orders", tags=["orders"])

ORDER_STAGES: list[str] = [
    "PLACED",
    "ACCEPTED",
    "PREPARING",
    "OUT_FOR_DELIVERY",
    "DELIVERED",
]


class PreviewOrderRequest(BaseModel):
    reconfirmed: bool = False


class PlaceOrderRequest(BaseModel):
    confirmation_id: str = Field(..., min_length=6, max_length=128)
    reconfirmed: bool = False


def _raise_http(exc: CommerceError) -> None:
    raise HTTPException(
        status_code=exc.status_code,
        detail={"code": exc.code, "message": exc.message},
    )


def _format_sse(event_id: int, event_name: str, data: dict) -> str:
    return f"id: {event_id}\nevent: {event_name}\ndata: {json.dumps(data)}\n\n"


@router.get("")
async def list_orders(
    user: UserProfile = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> dict:
    rows = (
        await session.execute(
            text(
                """
                SELECT o.id, o.restaurant_id, r.name AS restaurant_name,
                       o.items_snapshot, o.total_amount, o.status, o.eta_mins,
                       o.confirmation_id, o.created_at, o.updated_at
                FROM orders o
                JOIN restaurants r ON r.id = o.restaurant_id
                WHERE o.user_id = :uid
                ORDER BY o.created_at DESC
                LIMIT 50
                """
            ),
            {"uid": user.id},
        )
    ).mappings().all()

    return {
        "orders": [
            {
                "id": str(row["id"]),
                "restaurant_id": row["restaurant_id"],
                "restaurant_name": row["restaurant_name"],
                "items": row["items_snapshot"],
                "total_amount": float(row["total_amount"]),
                "status": row["status"],
                "eta_mins": int(row["eta_mins"]),
                "confirmation_id": row["confirmation_id"],
                "created_at": row["created_at"].isoformat(),
                "updated_at": row["updated_at"].isoformat(),
            }
            for row in rows
        ]
    }


@router.post("/preview")
async def preview_order(
    payload: PreviewOrderRequest,
    user: UserProfile = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> dict:
    try:
        return await preview_user_order(
            session,
            user_id=user.id,
            user_diet=user.diet,
            user_allergens=user.allergens,
            user_budget=user.budget,
            reconfirmed=payload.reconfirmed,
        )
    except CommerceError as exc:
        _raise_http(exc)


@router.post("", status_code=201)
async def place_order(
    payload: PlaceOrderRequest,
    user: UserProfile = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> dict:
    try:
        return await place_user_order(
            session,
            user_id=user.id,
            user_diet=user.diet,
            user_allergens=user.allergens,
            confirmation_id=payload.confirmation_id.strip(),
            reconfirmed=payload.reconfirmed,
        )
    except CommerceError as exc:
        _raise_http(exc)


@router.get("/{order_id}")
async def get_order(
    order_id: str,
    user: UserProfile = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> dict:
    try:
        return await get_order_by_id(session, user_id=user.id, order_id=order_id)
    except CommerceError as exc:
        _raise_http(exc)


@router.post("/{order_id}/cancel")
async def cancel_order(
    order_id: str,
    user: UserProfile = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> dict:
    try:
        return await cancel_user_order(session, user_id=user.id, order_id=order_id)
    except CommerceError as exc:
        _raise_http(exc)


@router.get("/{order_id}/stream")
async def stream_order_status(
    order_id: str,
    request: Request,
    last_event_id: str | None = Header(default=None, alias="Last-Event-ID"),
    user: UserProfile = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> StreamingResponse:
    try:
        order = await get_order_by_id(session, user_id=user.id, order_id=order_id)
    except CommerceError as exc:
        _raise_http(exc)

    resume_from_idx = int(last_event_id) if (last_event_id and last_event_id.isdigit()) else -1
    delay = get_settings().order_stage_delay_seconds

    async def event_generator() -> AsyncIterator[str]:
        try:
            current_status = order["status"]
            if current_status == "CANCELLED":
                yield _format_sse(
                    0,
                    "status",
                    {
                        "order_id": order_id,
                        "status": "CANCELLED",
                        "eta_mins": 0,
                        "timestamp": datetime.now(timezone.utc).isoformat(),
                    },
                )
                return

            start_idx = ORDER_STAGES.index(current_status) if current_status in ORDER_STAGES else 0
            first_emit_idx = max(start_idx, resume_from_idx + 1)

            if first_emit_idx >= len(ORDER_STAGES):
                yield _format_sse(
                    len(ORDER_STAGES) - 1,
                    "status",
                    {
                        "order_id": order_id,
                        "status": "DELIVERED",
                        "eta_mins": 0,
                        "timestamp": datetime.now(timezone.utc).isoformat(),
                    },
                )
                return

            base_eta = int(order["eta_mins"])
            for idx in range(first_emit_idx, len(ORDER_STAGES)):
                if await request.is_disconnected():
                    return

                stage = ORDER_STAGES[idx]
                async with AsyncSessionLocal() as db_sess:
                    latest_status = (
                        await db_sess.execute(
                            text("SELECT status FROM orders WHERE id = :oid AND user_id = :uid"),
                            {"oid": order_id, "uid": user.id},
                        )
                    ).scalar_one_or_none()
                    if latest_status == "CANCELLED":
                        yield _format_sse(
                            idx,
                            "status",
                            {
                                "order_id": order_id,
                                "status": "CANCELLED",
                                "eta_mins": 0,
                                "timestamp": datetime.now(timezone.utc).isoformat(),
                            },
                        )
                        return

                    remaining_ratio = max(0.0, (len(ORDER_STAGES) - 1 - idx) / (len(ORDER_STAGES) - 1))
                    eta_remaining = round(base_eta * remaining_ratio)
                    await db_sess.execute(
                        text(
                            """
                            UPDATE orders SET status = :status, eta_mins = :eta, updated_at = NOW()
                            WHERE id = :oid AND user_id = :uid
                            """
                        ),
                        {"status": stage, "eta": eta_remaining, "oid": order_id, "uid": user.id},
                    )
                    await db_sess.commit()

                yield _format_sse(
                    idx,
                    "status",
                    {
                        "order_id": order_id,
                        "status": stage,
                        "eta_mins": eta_remaining,
                        "timestamp": datetime.now(timezone.utc).isoformat(),
                    },
                )
                if idx < len(ORDER_STAGES) - 1:
                    await asyncio.sleep(delay)
        except asyncio.CancelledError:
            return

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache, no-transform",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )
