from __future__ import annotations

from fastapi import APIRouter, Depends
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from app.routes.auth import UserProfile, get_current_user
from app.services.agent import run_genie_turn_stream

router = APIRouter(prefix="/api/agent", tags=["agent"])


class ChatRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=2000)
    history: list[dict[str, str]] = Field(default_factory=list)
    pending_confirmation_id: str | None = None
    reconfirmed: bool = False


@router.post("/chat")
async def chat_stream(
    payload: ChatRequest,
    user: UserProfile = Depends(get_current_user),
) -> StreamingResponse:
    return StreamingResponse(
        run_genie_turn_stream(
            message=payload.message,
            user=user,
            history=payload.history,
            pending_confirmation_id=payload.pending_confirmation_id,
            reconfirmed=payload.reconfirmed,
        ),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache, no-transform",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )
