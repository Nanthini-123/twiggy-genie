from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import get_db
from app.routes.auth import UserProfile, get_current_user
from app.services.commerce import (
    CommerceError,
    add_item_to_cart,
    clear_cart,
    get_cart_state,
    get_restaurant_menu,
    get_user_preference_memory,
    list_restaurants,
    update_cart_item,
)
from app.services.policy import build_time_weather_suggestion

router = APIRouter(prefix="/api", tags=["commerce"])


class AddCartItemRequest(BaseModel):
    dish_id: str = Field(..., min_length=2, max_length=20)
    quantity: int = Field(default=1, ge=1, le=50)


class UpdateCartItemRequest(BaseModel):
    quantity: int = Field(..., ge=0, le=50)


def _raise_http(exc: CommerceError) -> None:
    raise HTTPException(
        status_code=exc.status_code,
        detail={"code": exc.code, "message": exc.message},
    )


@router.get("/restaurants")
async def get_restaurants(
    city: str | None = Query(default=None),
    cuisine: str | None = Query(default=None),
    diet: str | None = Query(default=None),
    maxPrice: float | None = Query(default=None, ge=0),
    minRating: float | None = Query(default=None, ge=0, le=5),
    openOnly: bool = Query(default=False),
    maxEta: int | None = Query(default=None, ge=1),
    q: str | None = Query(default=None),
    limit: int = Query(default=30, ge=1, le=120),
    user: UserProfile = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> dict:
    try:
        items = await list_restaurants(
            session,
            city=city,
            cuisine=cuisine,
            diet=diet,
            max_price=maxPrice,
            min_rating=minRating,
            open_only=openOnly,
            max_eta=maxEta,
            query=q,
            user_city=user.city,
            limit=limit,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail={"code": "INVALID_FILTER", "message": str(exc)}) from exc
    return {"count": len(items), "restaurants": items}


@router.get("/restaurants/{restaurant_id}/menu")
async def get_menu(
    restaurant_id: str,
    safeOnly: bool = Query(default=False),
    user: UserProfile = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> dict:
    try:
        return await get_restaurant_menu(
            session,
            restaurant_id=restaurant_id,
            user_diet=user.diet,
            user_allergens=user.allergens,
            safe_only=safeOnly,
        )
    except CommerceError as exc:
        _raise_http(exc)


@router.get("/cart")
async def read_cart(
    user: UserProfile = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> dict:
    return await get_cart_state(session, user.id)


@router.post("/cart/items")
async def add_cart_item(
    payload: AddCartItemRequest,
    user: UserProfile = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> dict:
    try:
        return await add_item_to_cart(
            session,
            user_id=user.id,
            user_diet=user.diet,
            user_allergens=user.allergens,
            dish_id=payload.dish_id.strip(),
            quantity=payload.quantity,
        )
    except CommerceError as exc:
        _raise_http(exc)


@router.patch("/cart/items/{dish_id}")
async def patch_cart_item(
    dish_id: str,
    payload: UpdateCartItemRequest,
    user: UserProfile = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> dict:
    try:
        return await update_cart_item(
            session,
            user_id=user.id,
            dish_id=dish_id.strip(),
            quantity=payload.quantity,
        )
    except CommerceError as exc:
        _raise_http(exc)


@router.delete("/cart/items/{dish_id}")
async def delete_cart_item(
    dish_id: str,
    user: UserProfile = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> dict:
    try:
        return await update_cart_item(
            session,
            user_id=user.id,
            dish_id=dish_id.strip(),
            quantity=0,
        )
    except CommerceError as exc:
        _raise_http(exc)


@router.delete("/cart")
async def empty_cart(
    user: UserProfile = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> dict:
    return await clear_cart(session, user_id=user.id)


@router.get("/suggestions")
async def get_suggestions(
    hour: int | None = Query(default=None, ge=0, le=23),
    weather: str | None = Query(default=None),
    user: UserProfile = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> dict:
    """Bonus: time-of-day & weather suggestions paired with G2 preference memory."""
    suggestion = build_time_weather_suggestion(hour=hour, weather=weather)
    memory = await get_user_preference_memory(session, user.id)
    return {"suggestion": suggestion, "memory": memory}
