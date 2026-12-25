from __future__ import annotations

import secrets
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import get_db
from app.routes.auth import UserProfile, get_current_user
from app.services.commerce import CommerceError, get_group_order_summary, get_restaurant_menu
from app.services.policy import canonicalize_allergens

router = APIRouter(prefix="/api/groups", tags=["groups"])

DietType = Literal["veg", "jain", "eggetarian", "nonveg"]


class CreateGroupRequest(BaseModel):
    restaurant_id: str | None = None
    city: str | None = None


class JoinGroupRequest(BaseModel):
    display_name: str = Field(..., min_length=1, max_length=60)
    diet: DietType
    allergens: list[str] = Field(default_factory=list)


@router.post("", status_code=status.HTTP_201_CREATED)
async def create_group(
    payload: CreateGroupRequest,
    user: UserProfile = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> dict:
    share_code = f"GRP-{secrets.token_hex(3).upper()}"
    group_id = (
        await session.execute(
            text(
                """
                INSERT INTO group_orders (share_code, host_user_id, restaurant_id, city, status)
                VALUES (:code, :uid, :rid, :city, 'OPEN')
                RETURNING id
                """
            ),
            {
                "code": share_code,
                "uid": user.id,
                "rid": payload.restaurant_id,
                "city": (payload.city or user.city).strip(),
            },
        )
    ).scalar_one()

    await session.execute(
        text(
            """
            INSERT INTO group_participants (group_order_id, user_id, display_name, diet, allergens)
            VALUES (:gid, :uid, :name, :diet, :allergens)
            """
        ),
        {
            "gid": group_id,
            "uid": user.id,
            "name": user.name or "Host",
            "diet": user.diet,
            "allergens": canonicalize_allergens(user.allergens),
        },
    )
    await session.commit()
    return await get_group_order_summary(session, share_code)


@router.get("/{share_code}")
async def read_group(
    share_code: str,
    session: AsyncSession = Depends(get_db),
) -> dict:
    try:
        return await get_group_order_summary(session, share_code.strip().upper())
    except CommerceError as exc:
        raise HTTPException(status_code=exc.status_code, detail={"code": exc.code, "message": exc.message}) from exc


@router.post("/{share_code}/join")
async def join_group(
    share_code: str,
    payload: JoinGroupRequest,
    session: AsyncSession = Depends(get_db),
) -> dict:
    code = share_code.strip().upper()
    row = (
        await session.execute(
            text("SELECT id, status FROM group_orders WHERE share_code = :code"),
            {"code": code},
        )
    ).mappings().first()
    if not row:
        raise HTTPException(status_code=404, detail={"code": "GROUP_NOT_FOUND", "message": "Group order not found."})
    if row["status"] != "OPEN":
        raise HTTPException(status_code=409, detail={"code": "GROUP_CLOSED", "message": "Group order is no longer open."})

    await session.execute(
        text(
            """
            INSERT INTO group_participants (group_order_id, display_name, diet, allergens)
            VALUES (:gid, :name, :diet, :allergens)
            ON CONFLICT (group_order_id, display_name) DO UPDATE SET
                diet = EXCLUDED.diet,
                allergens = EXCLUDED.allergens
            """
        ),
        {
            "gid": row["id"],
            "name": payload.display_name.strip(),
            "diet": payload.diet,
            "allergens": canonicalize_allergens(payload.allergens),
        },
    )
    await session.commit()
    return await get_group_order_summary(session, code)


@router.get("/{share_code}/safe-dishes")
async def get_group_safe_dishes(
    share_code: str,
    restaurant_id: str,
    session: AsyncSession = Depends(get_db),
) -> dict:
    """Filter a restaurant menu against the group's union allergens & strictest diet."""
    try:
        summary = await get_group_order_summary(session, share_code.strip().upper())
        menu = await get_restaurant_menu(
            session,
            restaurant_id=restaurant_id,
            user_diet=summary["effective_diet"],
            user_allergens=summary["union_allergens"],
            safe_only=False,
        )
        return {"group": summary, "menu": menu}
    except CommerceError as exc:
        raise HTTPException(status_code=exc.status_code, detail={"code": exc.code, "message": exc.message}) from exc
