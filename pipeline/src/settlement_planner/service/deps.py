"""What a route needs from the app it is running in.

These were nested inside `create_app` and reached their collaborators through
`request.app.state` even then -- none of them actually closed over anything.
That is why the routers could become modules: this file is the seam.

`require_plan` and `require_draft` are the shape of the write rule. A released
plan is not editable, and a route that means to change one asks for the draft
so the refusal happens in one place instead of eleven.
"""
from __future__ import annotations

from fastapi import (
    HTTPException,
    Request,
)

from settlement_planner.service.config import PlannerSettings
from settlement_planner.service.events import EventBus
from settlement_planner.service.models import (
    Build,
    Plan,
    Plot,
    Settlement,
    TransitionError,
)
from settlement_planner.service.orchestrator import Orchestrator
from settlement_planner.service.store import PlannerStore
from settlement_planner.service.terrain_io import decode_terrain
from settlement_planner.site import Terrain
from settlement_planner.world_client import (
    WorldApiError,
    WorldNotArmed,
    WorldPlacementDisabled,
)


def settings_of(request: Request) -> PlannerSettings:
    """The settings this app was built with.

    Read off `app.state` like everything else rather than closed over, which is
    what let the routes move out of `create_app` at all.
    """
    return request.app.state.settings


def store_of(request: Request) -> PlannerStore:
    return request.app.state.store


def bus_of(request: Request) -> EventBus:
    return request.app.state.bus


def orchestrator_of(request: Request) -> Orchestrator:
    return request.app.state.orchestrator


async def _undo_one(request: Request, plot: Plot, build: Build) -> int:
    """One undo, with the world's refusals mapped the same way everywhere."""
    from settlement_planner.service.orchestrator import PackageConflict

    try:
        return await orchestrator_of(request).undo_build(plot, build)
    except (WorldNotArmed, WorldPlacementDisabled, PackageConflict) as blocked:
        # PackageConflict: built by agents, a package over the box is still out.
        raise HTTPException(409, str(blocked)) from blocked
    except KeyError as missing:
        # A before/after blob in the settlement's layer history is gone.
        # Without it the planner cannot reconstruct this box honestly.
        raise HTTPException(
            410, f"stored undo/redo history for plot {plot.key} is incomplete"
        ) from missing
    except WorldApiError as error:
        raise HTTPException(502, str(error)) from error


async def require_settlement(request: Request, settlement_id: str) -> Settlement:
    settlement = await store_of(request).settlement(settlement_id)
    if settlement is None:
        raise HTTPException(404, f"no settlement {settlement_id}")
    return settlement


async def require_plan(request: Request, plan_id: str) -> Plan:
    plan = await store_of(request).plan(plan_id)
    if plan is None:
        raise HTTPException(404, f"no plan {plan_id}")
    return plan


async def require_draft(request: Request, plan_id: str) -> Plan:
    plan = await require_plan(request, plan_id)
    try:
        plan.require_editable()
    except TransitionError as error:
        raise HTTPException(409, str(error)) from error
    return plan


async def terrain_of(request: Request, settlement: Settlement) -> Terrain:
    if settlement.terrain_key is None:
        raise HTTPException(409, "this settlement has no survey yet")
    try:
        payload = store_of(request).blobs.get(settlement.terrain_key)
    except KeyError as error:
        raise HTTPException(
            500, "the stored survey for this settlement is missing"
        ) from error
    return decode_terrain(payload)


async def publish_plan(request: Request, plan: Plan) -> None:
    plots = await store_of(request).plots(plan.id)
    bus_of(request).publish(
        "plan.updated",
        {
            "planId": plan.id,
            "settlementId": plan.settlement_id,
            "status": str(plan.status),
            "plots": len(plots),
            "unplaced": [plot.key for plot in plots if not plot.placed],
        },
    )
