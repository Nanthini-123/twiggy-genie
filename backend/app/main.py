from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text

from app.config import get_settings
from app.db import engine
from app.mcp_server import router as mcp_router
from app.routes import agent, auth, commerce, groups, orders


@asynccontextmanager
async def lifespan(_: FastAPI):
    async with engine.connect() as conn:
        await conn.execute(text("SELECT 1"))
    yield
    await engine.dispose()


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title="Twiggy Genie API",
        version="1.0.0",
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    app.include_router(auth.router)
    app.include_router(commerce.router)
    app.include_router(orders.router)
    app.include_router(agent.router)
    app.include_router(groups.router)
    app.include_router(mcp_router)

    @app.get("/health")
    async def health() -> dict:
        return {"status": "ok", "service": "twiggy-genie", "version": "1.0.0"}

    return app


app = create_app()
