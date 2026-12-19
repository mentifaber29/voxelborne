"""The world API, as far as the UI needs to know about it.

Arming is the world API's safety catch on placement. The two blocked cases have
different people who can fix them, so the reason travels with the state.
"""
from __future__ import annotations

from fastapi import (
    APIRouter,
    HTTPException,
    Request,
)
from fastapi.concurrency import run_in_threadpool

from settlement_planner.service.deps import settings_of
from settlement_planner.service.helpers import _default_world_client


from settlement_planner.service.responses import (
    ArmingResponse,
)

router = APIRouter(prefix="/api")


@router.get("/world/arming", response_model=ArmingResponse, response_model_exclude_unset=True)
async def world_arming(request: Request) -> dict:
    """Whether the world API would accept a placement right now.

    The UI needs this to explain a stalled plan: "waiting for the world API to be armed"
    is a very different message from "the generator is down", and the
    orchestrator cannot tell the user anything the UI has not asked for.
    """
    client = request.app.state.world_client or _default_world_client(settings_of(request))
    try:
        state = await run_in_threadpool(client.arming)
    except Exception as error:  # noqa: BLE001
        raise HTTPException(502, f"could not reach the world API: {error}") from error
    return {
        "placementEnabled": state.placement_enabled,
        "armed": state.armed,
        "secondsRemaining": state.seconds_remaining,
        "maxArmSeconds": state.max_arm_seconds,
        "blockedReason": state.blocked_reason,
    }
