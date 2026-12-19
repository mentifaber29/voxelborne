"""A settlement's own wall (swall1): chosen for any settlement, laid as plots of its plan.

A town's wall stays the town's (``POST /towns/{id}/wall``): it runs round all
its districts and is laid when the last of them is planned. This is the wall
of one settlement, round its own ground.
"""
from __future__ import annotations

from fastapi import APIRouter, HTTPException, Request
from fastapi.concurrency import run_in_threadpool

from settlement_planner.service import settlement_wall
from settlement_planner.service.deps import (
    publish_plan,
    require_draft,
    require_settlement,
    store_of,
    terrain_of,
)
from settlement_planner.service.helpers import _require_unique_keys
from settlement_planner.service.models import DISTRICT_NOTE, PlotStatus
from settlement_planner.service.responses import LayWallResponse
from settlement_planner.service.schemas import LayWall
from settlement_planner.service.serializers import _plan_json
from settlement_planner.service.terrain_io import encode_terrain

router = APIRouter(prefix="/api")


@router.post("/plans/{plan_id}/wall", response_model=LayWallResponse, response_model_exclude_unset=True)
async def lay_wall(request: Request, plan_id: str, body: LayWall | None = None) -> dict:
    """Lay the settlement's wall as plots of this plan: a street from each gate, then its towers and stretches.

    With no body, the wall the settlement was asked for with. With a material
    and a height, the settlement is given that wall first, or its wall is
    changed: one that had none kept no border free when its buildings were
    placed, so a building in the wall's line is refused by name, and the plan
    is composed again on the ground as it now is.

    Free, as roads are: the line follows from the ground, and nothing is asked
    of a model. Re-runnable while the plan is a draft and none of the wall is
    built; what an earlier call laid is laid anew. After the roads, which the
    gates' streets join; a road pass afterwards takes the planned pieces with
    it, and the release lays what is missing then.
    """
    plan = await require_draft(request, plan_id)
    store = store_of(request)
    settlement = await require_settlement(request, plan.settlement_id)
    if plan.note.startswith(DISTRICT_NOTE):
        raise HTTPException(409, "a district's wall is its town's: POST /towns/{town_id}/wall lays it")
    terrain = await terrain_of(request, settlement)
    try:
        if body is not None and body.material is not None:
            if body.height is None:
                raise settlement_wall.WallRefused(400, "a wall needs its height as well as its material")
            wall = settlement_wall.chosen({"material": body.material, "height": body.height, "gates": body.gates})
            settlement_wall.require_room(tuple(terrain.shape))
            had = settlement.wall is not None
            if wall != settlement.wall:
                settlement = settlement_wall.with_wall(settlement, wall)
                if not had:
                    # From now on the ring is the wall's, in this survey and every later one.
                    terrain = settlement_wall.reserved(terrain)
                    settlement.terrain_key = store.blobs.put(encode_terrain(terrain), suffix="npz")
                await store.update_settlement(settlement)
        style = settlement_wall.style_of(settlement)
        if style is None:
            raise settlement_wall.WallRefused(
                409, "this settlement has no wall: name its material and its height to give it one"
            )
        plots = await store.plots(plan.id)
        begun = [
            plot.key
            for plot in plots
            if settlement_wall.is_ours(plot) and plot.status is not PlotStatus.PLANNED
        ]
        if begun:
            raise settlement_wall.WallRefused(
                409,
                {
                    "error": "wall_begun",
                    "message": "the wall is being built or stands already and is not laid anew",
                    "keys": begun,
                },
            )
        laid, facts = await run_in_threadpool(
            settlement_wall.lay, terrain, plan, plots, style, settlement_wall.gate_sides(settlement)
        )
    except settlement_wall.WallRefused as refused:
        raise HTTPException(refused.status, refused.detail) from refused
    _require_unique_keys(laid)
    laid = await store.replace_plots(plan.id, laid)
    await publish_plan(request, plan)
    return {
        "plan": _plan_json(
            plan,
            laid,
            await store.plan_token_usage(plan.id),
            await store.plan_cache_usage(plan.id),
        ),
        "wall": {"material": style.material, "height": style.height, **facts},
    }
