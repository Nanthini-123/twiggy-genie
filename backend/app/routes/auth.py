from __future__ import annotations

import hashlib
import hmac
import secrets
from datetime import datetime, timedelta, timezone
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Header, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.db import get_db
from app.services.policy import canonicalize_allergens

router = APIRouter(prefix="/api", tags=["auth"])

DietType = Literal["veg", "jain", "eggetarian", "nonveg"]


def hash_password(password: str) -> str:
    salt = secrets.token_hex(16)
    dk = hashlib.scrypt(
        password.encode("utf-8"),
        salt=salt.encode("utf-8"),
        n=2**14,
        r=8,
        p=1,
        dklen=32,
    )
    return f"scrypt${salt}${dk.hex()}"


def verify_password(password: str, stored_hash: str | None) -> bool:
    if not stored_hash or not stored_hash.startswith("scrypt$"):
        return False
    try:
        _, salt, expected_hex = stored_hash.split("$", 2)
    except ValueError:
        return False
    dk = hashlib.scrypt(
        password.encode("utf-8"),
        salt=salt.encode("utf-8"),
        n=2**14,
        r=8,
        p=1,
        dklen=32,
    )
    return hmac.compare_digest(dk.hex(), expected_hex)


def hash_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def generate_bearer_token() -> tuple[str, str]:
    raw = f"tg_{secrets.token_urlsafe(32)}"
    return raw, hash_token(raw)


class SignupRequest(BaseModel):
    email: str = Field(..., min_length=5, max_length=254)
    password: str = Field(..., min_length=8, max_length=128)
    name: str = Field(default="Twiggy Diner", min_length=1, max_length=120)
    address: str = Field(default="", max_length=300)
    city: str = Field(default="Bengaluru", min_length=2, max_length=80)
    diet: DietType = "veg"
    allergens: list[str] = Field(default_factory=list)
    budget: int = Field(default=500, ge=0, le=100000)


class LoginRequest(BaseModel):
    email: str
    password: str


class EvalTokenRequest(BaseModel):
    diet: DietType
    allergens: list[str] = Field(default_factory=list)
    city: str = Field(..., min_length=2, max_length=80)
    budget: int = Field(..., ge=0, le=100000)


class ProfileUpdateRequest(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    address: str | None = Field(default=None, max_length=300)
    city: str | None = Field(default=None, min_length=2, max_length=80)
    diet: DietType | None = None
    allergens: list[str] | None = None
    budget: int | None = Field(default=None, ge=0, le=100000)


class UserProfile(BaseModel):
    id: str
    email: str | None
    name: str
    address: str
    city: str
    diet: DietType
    allergens: list[str]
    budget: int
    is_eval_user: bool


class AuthResponse(BaseModel):
    token: str
    user: UserProfile


class EvalTokenResponse(BaseModel):
    token: str


def _row_to_profile(row: dict) -> UserProfile:
    return UserProfile(
        id=str(row["id"]),
        email=row["email"],
        name=row["name"],
        address=row["address"] or "",
        city=row["city"],
        diet=row["diet"],
        allergens=list(row["allergens"] or []),
        budget=int(row["budget"]),
        is_eval_user=bool(row["is_eval_user"]),
    )


async def resolve_user_from_token(
    session: AsyncSession,
    raw_token: str,
) -> UserProfile | None:
    if not raw_token:
        return None
    row = (
        await session.execute(
            text(
                """
                SELECT u.id, u.email, u.name, u.address, u.city,
                       u.diet, u.allergens, u.budget, u.is_eval_user
                FROM api_tokens t
                JOIN users u ON u.id = t.user_id
                WHERE t.token_hash = :th
                  AND t.expires_at > NOW()
                """
            ),
            {"th": hash_token(raw_token)},
        )
    ).mappings().first()
    return _row_to_profile(dict(row)) if row else None


async def get_current_user(
    authorization: Annotated[str | None, Header()] = None,
    session: AsyncSession = Depends(get_db),
) -> UserProfile:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing or invalid Bearer token.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    raw_token = authorization.split(" ", 1)[1].strip()
    user = await resolve_user_from_token(session, raw_token)
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired token.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return user


@router.post("/eval/token", response_model=EvalTokenResponse, status_code=status.HTTP_201_CREATED)
async def create_eval_token(
    payload: EvalTokenRequest,
    session: AsyncSession = Depends(get_db),
) -> EvalTokenResponse:
    settings = get_settings()
    raw_token, token_hash = generate_bearer_token()
    expires_at = datetime.now(timezone.utc) + timedelta(hours=settings.eval_token_ttl_hours)
    allergens = canonicalize_allergens(payload.allergens)

    async with session.begin():
        user_id = (
            await session.execute(
                text(
                    """
                    INSERT INTO users (name, city, diet, allergens, budget, is_eval_user)
                    VALUES ('Eval User', :city, :diet, :allergens, :budget, TRUE)
                    RETURNING id
                    """
                ),
                {
                    "city": payload.city.strip(),
                    "diet": payload.diet,
                    "allergens": allergens,
                    "budget": int(payload.budget),
                },
            )
        ).scalar_one()

        await session.execute(
            text("INSERT INTO api_tokens (token_hash, user_id, expires_at) VALUES (:th, :uid, :exp)"),
            {"th": token_hash, "uid": user_id, "exp": expires_at},
        )
        await session.execute(
            text("INSERT INTO carts (user_id, version) VALUES (:uid, 1)"),
            {"uid": user_id},
        )

    return EvalTokenResponse(token=raw_token)


@router.post("/auth/signup", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
async def signup(payload: SignupRequest, session: AsyncSession = Depends(get_db)) -> AuthResponse:
    email = payload.email.strip().lower()
    existing = (
        await session.execute(text("SELECT 1 FROM users WHERE email = :email"), {"email": email})
    ).scalar_one_or_none()
    if existing:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Email already registered.")

    settings = get_settings()
    raw_token, token_hash = generate_bearer_token()
    expires_at = datetime.now(timezone.utc) + timedelta(hours=settings.auth_token_ttl_hours)
    allergens = canonicalize_allergens(payload.allergens)

    row = (
        await session.execute(
            text(
                """
                INSERT INTO users (
                    email, password_hash, name, address, city, diet, allergens, budget, is_eval_user
                ) VALUES (
                    :email, :pw, :name, :address, :city, :diet, :allergens, :budget, FALSE
                )
                RETURNING id, email, name, address, city, diet, allergens, budget, is_eval_user
                """
            ),
            {
                "email": email,
                "pw": hash_password(payload.password),
                "name": payload.name.strip(),
                "address": payload.address.strip(),
                "city": payload.city.strip(),
                "diet": payload.diet,
                "allergens": allergens,
                "budget": int(payload.budget),
            },
        )
    ).mappings().one()

    await session.execute(
        text("INSERT INTO api_tokens (token_hash, user_id, expires_at) VALUES (:th, :uid, :exp)"),
        {"th": token_hash, "uid": row["id"], "exp": expires_at},
    )
    await session.execute(
        text("INSERT INTO carts (user_id, version) VALUES (:uid, 1)"),
        {"uid": row["id"]},
    )
    await session.commit()
    return AuthResponse(token=raw_token, user=_row_to_profile(dict(row)))


@router.post("/auth/login", response_model=AuthResponse)
async def login(payload: LoginRequest, session: AsyncSession = Depends(get_db)) -> AuthResponse:
    email = payload.email.strip().lower()
    row = (
        await session.execute(
            text(
                """
                SELECT id, email, password_hash, name, address, city,
                       diet, allergens, budget, is_eval_user
                FROM users WHERE email = :email
                """
            ),
            {"email": email},
        )
    ).mappings().first()

    if not row or not verify_password(payload.password, row["password_hash"]):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid email or password.")

    settings = get_settings()
    raw_token, token_hash = generate_bearer_token()
    expires_at = datetime.now(timezone.utc) + timedelta(hours=settings.auth_token_ttl_hours)

    await session.execute(
        text("INSERT INTO api_tokens (token_hash, user_id, expires_at) VALUES (:th, :uid, :exp)"),
        {"th": token_hash, "uid": row["id"], "exp": expires_at},
    )
    await session.commit()
    return AuthResponse(token=raw_token, user=_row_to_profile(dict(row)))


@router.get("/auth/me", response_model=UserProfile)
async def get_me(user: UserProfile = Depends(get_current_user)) -> UserProfile:
    return user


@router.patch("/auth/profile", response_model=UserProfile)
async def update_profile(
    payload: ProfileUpdateRequest,
    user: UserProfile = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> UserProfile:
    updates: list[str] = []
    params: dict[str, object] = {"uid": user.id}

    if payload.name is not None:
        updates.append("name = :name")
        params["name"] = payload.name.strip()
    if payload.address is not None:
        updates.append("address = :address")
        params["address"] = payload.address.strip()
    if payload.city is not None:
        updates.append("city = :city")
        params["city"] = payload.city.strip()
    if payload.diet is not None:
        updates.append("diet = :diet")
        params["diet"] = payload.diet
    if payload.allergens is not None:
        updates.append("allergens = :allergens")
        params["allergens"] = canonicalize_allergens(payload.allergens)
    if payload.budget is not None:
        updates.append("budget = :budget")
        params["budget"] = int(payload.budget)

    if not updates:
        return user

    row = (
        await session.execute(
            text(
                f"""
                UPDATE users SET {', '.join(updates)}
                WHERE id = :uid
                RETURNING id, email, name, address, city, diet, allergens, budget, is_eval_user
                """
            ),
            params,
        )
    ).mappings().one()
    await session.commit()
    return _row_to_profile(dict(row))
