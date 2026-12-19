"""Settlements: the surveyed region everything else hangs off.

Creating one takes a survey -- from the live world, from a payload, or flat --
and stores it as a blob. Deleting one takes its revisions with it, and is
refused while any of its buildings still stand.
"""
from __future__ import annotations

import asyncio

from fastapi import (
    APIRouter,
    HTTPException,
    Query,
    Request,
)

from settlement_planner.service.deps import (
    bus_of,
    require_settlement,
    settings_of,
    store_of,
    terrain_of,
)
from settlement_planner.service.helpers import (
    LOGGER,
    _default_world_client,
    _plot_keys_for,
    _terrain_from_survey,
)
from settlement_planner.service.models import (
    DISTRICT_NOTE,
    Plan,
    Region,
    Settlement,
)
from settlement_planner.service.schemas import (
    CreateSettlement,
)
from settlement_planner.service.serializers import (
    _build_json,
    _plan_json,
    _settlement_json,
)
from settlement_planner.service.store import new_id
from settlement_planner.service.world_relay import AGENT_CHANNEL, relayed_world
from settlement_planner.service import settlement_wall
from settlement_planner.town_wall import reserve_ground
from settlement_planner.service.terrain_io import (
    encode_terrain,
    shade,
)
from settlement_planner.site import Terrain
from typing import Any


from settlement_planner.service.responses import (
    HistoryResponse,
    ResurveyResponse,
    SettlementCreatedResponse,
    SettlementResponse,
    SettlementsResponse,
    TerrainResponse,
)

router = APIRouter(prefix="/api")


@router.get("/settlements", response_model=SettlementsResponse, response_model_exclude_unset=True)
async def list_settlements(request: Request) -> dict:
    store = store_of(request)
    settlements = await store.settlements()
    return {
        "settlements": [
            _settlement_json(settlement, await store.plans(settlement.id))
            for settlement in settlements
        ]
    }


@router.post("/settlements", status_code=201, response_model=SettlementCreatedResponse, response_model_exclude_unset=True)
async def create_settlement(request: Request, body: CreateSettlement) -> dict:
    store = store_of(request)
    if body.size[0] < 1 or body.size[1] < 1:
        raise HTTPException(400, "size must be positive")
    columns = body.size[0] * body.size[1]
    if columns > settings_of(request).max_survey_columns:
        raise HTTPException(
            400,
            f"survey of {columns} columns exceeds max_survey_columns="
            f"{settings_of(request).max_survey_columns}",
        )

    # eyes1: a settlement whose agent named a channel is read through that agent's own bots, from
    # its first survey on (service/world_relay.py). Only the live world has a reader to choose.
    relay = getattr(request.app.state, "world_relay", None)
    channel = (body.world_channel or "").strip() or None
    if body.source != "world" or relay is None:
        channel = None
    # swall1: a wall is refused before anything is surveyed for it.
    try:
        wall = settlement_wall.chosen(body.wall.model_dump() if body.wall else None)
        if wall:
            settlement_wall.require_room(tuple(body.size))
    except settlement_wall.WallRefused as refused:
        raise HTTPException(refused.status, refused.detail) from refused
    terrain = await _resolve_terrain(request, body, channel)
    if wall:
        # The ring along its edges is the wall's from the first survey on: no lane, no earthwork.
        terrain = settlement_wall.reserved(terrain)
    terrain_key = store.blobs.put(encode_terrain(terrain), suffix="npz")
    settlement = Settlement(
        id=new_id("stl"),
        name=body.name,
        dimension=body.dimension,
        region=Region(origin=tuple(body.origin), size=tuple(terrain.shape)),
        terrain_key=terrain_key,
        world_channel=channel,
        wall=wall,
    )
    await store.create_settlement(settlement)
    # Every settlement starts with an empty draft, so there is always
    # somewhere to put a plot without a second setup step.
    plan = Plan(
        id=new_id("plan"),
        settlement_id=settlement.id,
        revision=1,
        blend_margin=settings_of(request).default_blend_margin,
        token_budget=settings_of(request).default_token_budget,
        materials=settings_of(request).default_materials(),
    )
    await store.create_plan(plan)
    bus_of(request).publish(
        "settlement.created", {"settlementId": settlement.id, "planId": plan.id}
    )
    return {
        "settlement": _settlement_json(settlement, [plan]),
        "plan": _plan_json(plan, [], (0, 0)),
    }


async def _resolve_terrain(request: Request, body: CreateSettlement, channel: str | None = None) -> Terrain:
    if body.source == "flat":
        return Terrain.flat(tuple(body.size), height=body.flat_height, origin=tuple(body.origin))
    if body.source == "survey":
        if body.survey is None:
            raise HTTPException(400, "source=survey needs a survey payload")
        return _terrain_from_survey(body.survey)
    if channel:
        client = relayed_world(request.app.state.world_relay, channel)
        try:
            # In a thread: the agent's answer comes in through this same loop.
            return await asyncio.to_thread(
                client.terrain, tuple(body.origin), tuple(body.size), dimension=body.dimension
            )
        except Exception as error:  # noqa: BLE001 - reported, not swallowed
            raise HTTPException(502, f"could not survey the world: {error}") from error
    client = request.app.state.world_client
    if client is None:
        client = _default_world_client(settings_of(request))
    try:
        return client.terrain(
            tuple(body.origin), tuple(body.size), dimension=body.dimension
        )
    except Exception as error:  # noqa: BLE001 - reported, not swallowed
        # With a stack trace: the HTTP body gets a sentence, but a survey
        # that fails against a live mod is worth being able to look at.
        LOGGER.exception("surveying the world failed")
        raise HTTPException(
            502, f"could not survey the world: {error}"
        ) from error


@router.get("/settlements/{settlement_id}", response_model=SettlementResponse, response_model_exclude_unset=True)
async def read_settlement(request: Request, settlement_id: str) -> dict:
    settlement = await require_settlement(request, settlement_id)
    plans = await store_of(request).plans(settlement.id)
    return {"settlement": _settlement_json(settlement, plans)}


@router.delete("/settlements/{settlement_id}", status_code=204)
async def delete_settlement(
    request: Request,
    settlement_id: str,
    force: bool = Query(default=False),
) -> None:
    """Drop a settlement and every revision, plot and build under it.

    Refused while its buildings still stand. Deleting takes the build rows
    with it, and a build row is what points at the snapshot the world is
    restored from, so this is the one operation that can leave a building
    standing with no way back -- undo the settlement first.

    ``force`` is for the case the guard cannot help with: a world that is
    gone, or one that was rolled back outside the planner. Those buildings
    cannot be undone from here either way, and without an escape hatch the
    settlement row would be undeletable forever.
    """
    await require_settlement(request, settlement_id)
    store = store_of(request)
    if not force:
        standing = await store.applied_builds_for_settlement(settlement_id)
        if standing:
            raise HTTPException(
                409,
                detail={
                    "error": "still_standing",
                    "message": "undo these buildings first, or delete with force to "
                    "keep them and give up their undo",
                    "keys": await _plot_keys_for(store, standing),
                },
            )
    await store.delete_settlement(settlement_id)
    bus_of(request).publish("settlement.deleted", {"settlementId": settlement_id})


@router.get("/settlements/{settlement_id}/terrain", response_model=TerrainResponse, response_model_exclude_unset=True)
async def read_terrain(
    request: Request,
    settlement_id: str,
    step: int = Query(default=1, ge=1, le=64),
) -> dict:
    settlement = await require_settlement(request, settlement_id)
    terrain = await terrain_of(request, settlement)
    return shade(terrain, step=step)


async def _walled_district(request: Request, settlement_id: str) -> bool:
    """Whether the settlement is a district of a town that has a wall."""
    store = store_of(request)
    for plan in await store.plans(settlement_id):
        if not plan.note.startswith(DISTRICT_NOTE):
            continue
        _, _, town_id = plan.note.partition(" of town ")
        doc = await store.town_doc(town_id.strip()) if town_id.strip() else None
        if doc is not None and doc.get("wall"):
            return True
    return False


@router.post("/settlements/{settlement_id}/resurvey", response_model=ResurveyResponse, response_model_exclude_unset=True)
async def resurvey(request: Request, settlement_id: str) -> dict:
    """Re-read the ground, keeping the plans that stand on it.

    Worth having because a survey degrades gracefully rather than failing:
    an unloaded region comes back as unknown, and flying through it once
    turns a quarter of the map from unbuildable into buildable.
    """
    settlement = await require_settlement(request, settlement_id)
    store = store_of(request)
    # ct34: a town's district is read through its site manager's eyes, as it was first read
    # (service/world_relay.py): the one world API knows nothing of a world agents build in.
    relay = getattr(request.app.state, "world_relay", None)
    if settlement.world_channel and relay is not None:
        if not relay.listening(settlement.world_channel):
            if settlement.world_channel.startswith(AGENT_CHANNEL):
                raise HTTPException(409, "no agent reads this settlement's ground now: the agent that asked for it has to be in the game")
            raise HTTPException(409, "no agent reads this district's ground now: its site manager has to be at work in it")
        client = relayed_world(relay, settlement.world_channel)
    else:
        client = request.app.state.world_client or _default_world_client(settings_of(request))
    try:
        # In a thread: an agent's answer comes in through this same loop.
        terrain = await asyncio.to_thread(
            client.terrain, settlement.region.origin, settlement.region.size, dimension=settlement.dimension
        )
    except Exception as error:  # noqa: BLE001
        raise HTTPException(502, f"could not survey the world: {error}") from error
    if settlement.wall or await _walled_district(request, settlement.id):
        # ct19: the ring along a walled district's edges stays nobody's to reshape;
        # swall1: and along the edges of a settlement with a wall of its own.
        terrain = reserve_ground(terrain)
    settlement.terrain_key = store.blobs.put(encode_terrain(terrain), suffix="npz")
    await store.update_settlement(settlement)
    bus_of(request).publish("settlement.updated", {"settlementId": settlement.id})
    return {
        "settlement": _settlement_json(settlement, await store.plans(settlement.id)),
        "knownFraction": float(terrain.known.mean()),
    }


@router.get("/settlements/{settlement_id}/history", response_model=HistoryResponse, response_model_exclude_unset=True)
async def settlement_history(request: Request, settlement_id: str) -> dict:
    """Everything that has been built here, across every revision.

    Plan-scoped lists answer "what is this revision doing"; this answers
    "what is in the ground", which is the question an undo is asked from.
    """
    await require_settlement(request, settlement_id)
    store = store_of(request)
    rows: list[dict[str, Any]] = []
    for plan in await store.plans(settlement_id):
        plots = {plot.id: plot for plot in await store.plots(plan.id)}
        for build in await store.builds_for_plan(plan.id):
            plot = plots.get(build.plot_id)
            entry = _build_json(build, plot.key if plot else build.plot_id)
            entry["revision"] = plan.revision
            rows.append(entry)
    rows.sort(key=lambda entry: entry["createdAt"] or "", reverse=True)
    standing = await store.applied_builds_for_settlement(settlement_id)
    return {"builds": rows, "standing": len(standing)}
