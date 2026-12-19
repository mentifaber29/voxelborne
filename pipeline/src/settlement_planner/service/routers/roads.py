"""Roads: routed from the ground between buildings, or drawn by hand.

Free, because a road is geometry -- where it runs follows from the terrain and
the doorways, and only its materials were ever a decision. A drawn road goes
through the same router as a routed one, so it goes around what a routed one
goes around.
"""
from __future__ import annotations

from fastapi import (
    APIRouter,
    HTTPException,
    Request,
)
from fastapi.concurrency import run_in_threadpool

from settlement_planner.roads import bridge_prompt
from settlement_planner.service.deps import (
    publish_plan,
    require_draft,
    require_settlement,
    store_of,
    terrain_of,
)
from settlement_planner.service.helpers import (
    LOGGER,
    _lay_roads,
    _overlaps_any,
    _require_unique_keys,
    _resolve_missing_entrances,
    _unique_key,
)
from settlement_planner.service.models import (
    ACTIVE_STATUSES,
    Plot,
    PlotKind,
    PlotStatus,
    RoadPoint,
)
from settlement_planner.service.planning import (
    PlanningError,
    add_road,
    laid_levels,
)
from settlement_planner.service.schemas import (
    DrawRoad,
)
from settlement_planner.service.serializers import _plan_json
from settlement_planner.service.store import new_id


from settlement_planner.service.responses import (
    DrawCheckResponse,
    DrawRoadResponse,
    LayRoadsResponse,
)

router = APIRouter(prefix="/api")


@router.post("/plans/{plan_id}/roads", response_model=LayRoadsResponse, response_model_exclude_unset=True)
async def lay_roads(request: Request, plan_id: str) -> dict:
    """Route the road network over the terrain and write it as plots.

    The road graph is a spanning tree over the buildings; this turns each
    of its edges into a path that goes *around* the footprints and pays for
    climb rather than distance, then cuts each path into plot-sized pieces.
    Nothing is generated and nothing is spent -- a road is geometry, and the
    only thing an LLM ever said about one is what it is made of.

    Road plots are appended after the buildings, which is also the order
    the worker claims them in: a road laid before the buildings beside it
    would be half buried by their apply boxes.

    Re-runnable while the plan is a draft. Roads that already exist in the
    world, or are being built right now, keep their ground and their cells
    rather than being re-routed underneath themselves. An explicitly
    undone road no longer exists in the world and is recalculated.
    """
    plan = await require_draft(request, plan_id)
    store = store_of(request)
    settlement = await require_settlement(request, plan.settlement_id)
    terrain = await terrain_of(request, settlement)
    plots = await store.plots(plan.id)
    resolved_plots = _resolve_missing_entrances(terrain, plots)
    if resolved_plots != plots:
        plots = await store.replace_plots(plan.id, resolved_plots)

    buildings = [plot for plot in plots if plot.kind is PlotKind.BUILDING]
    # A plot that asked for no road is not part of the network at all: not
    # a node, not an obstacle to route around by name, and not a reason to
    # refuse. A moored boat has no business pulling a gravel path into the
    # lake after it.
    placed = [plot for plot in buildings if plot.placed and plot.connect]
    if len(placed) < 2:
        raise HTTPException(
            409, "a road network needs at least two placed buildings that want a road"
        )
    missing_entrances = [plot.key for plot in placed if plot.entrance_world is None]
    if missing_entrances:
        raise HTTPException(
            409,
            detail={
                "error": "entrance_unreachable",
                "message": "resolve the main entrances before laying roads",
                "keys": missing_entrances,
            },
        )
    untouched = [
        plot
        for plot in plots
        if plot.kind is not PlotKind.BUILDING
        and (
            plot.status is PlotStatus.APPLIED
            or plot.status in ACTIVE_STATUSES
        )
    ]

    # An undone road is no longer in the world. Keeping its persisted
    # geometry here makes "Roads" equivalent to redo and prevents planner
    # fixes from ever reaching an existing settlement. Applied/active
    # geometry remains immutable; an explicitly undone road is replaced by
    # the freshly routed plot below.

    # Everything standing blocks a route, including roads that are already
    # in the ground: their cells are claimed so a re-route lays new tarmac
    # beside them instead of a second copy on top.
    footprints = {
        plot.key: ((plot.origin[0], plot.origin[2]), plot.footprint) for plot in placed
    }
    # Wider than the routing obstacles on purpose. Routing only has to keep
    # a path out of a building; a bridge box is *applied*, and air in a
    # schematic deletes, so a box reaching over a neighbour takes the
    # neighbour with it. That danger does not care whether the building
    # wanted a road, and it includes a bridge that already stands.
    obstacles = {
        plot.key: ((plot.origin[0], plot.origin[2]), plot.footprint)
        for plot in plots
        if plot.placed and plot.kind is not PlotKind.ROAD
    }
    claimed = {cell for plot in untouched for cell in plot.road_cells}
    claimed_grid = {terrain.to_grid(cell) for cell in claimed}

    outcome = await run_in_threadpool(
        _lay_roads,
        terrain,
        placed,
        footprints,
        plan.road_style,
        claimed_grid,
        obstacles,
        laid_levels(terrain, untouched),
    )
    segments, sites, unroutable, spans, wet_gaps = outcome

    taken = {plot.key for plot in buildings} | {plot.key for plot in untouched}
    roads: list[Plot] = []
    for segment in segments:
        key = _unique_key(segment.key, taken)
        taken.add(key)
        roads.append(
            Plot(
                id=new_id("plot"),
                plan_id=plan.id,
                key=key,
                prompt=f"path from {segment.a} to {segment.b}",
                size=segment.size,
                labels=("road",),
                kind=PlotKind.ROAD,
                # A road is not a proposal the solver may move: its
                # geometry came from the ground between two buildings, and
                # sliding it two blocks over would disconnect it from both.
                pinned=True,
                clearance=0,
                origin=segment.origin,
                ground=segment.ground_low,
                road_cells=segment.cells,
                road_profile=tuple(RoadPoint(*point) for point in segment.profile),
            )
        )
    building_boxes = [
        (
            (plot.origin[0], plot.origin[2]),
            (plot.origin[0] + plot.size[0] - 1, plot.origin[2] + plot.size[2] - 1),
        )
        for plot in plots
        if plot.placed and plot.kind is PlotKind.BUILDING
    ]

    # A bridge is a *building* whose position happened to be computed. It
    # goes through the draft stage and the voxel model exactly as a house
    # does, so the settlement style goes into its brief -- the draft stage
    # is a separate call that never sees this plan.
    style_line = ""
    records = await store.compositions(plan.id)
    if records:
        style_line = records[-1].detail
    bridges: list[Plot] = []
    blocked_bridges: list[str] = []
    for site in sites:
        # `bridge_sites` already cut every box free of the buildings it was
        # given. Checking again here is not distrust of it: this is the
        # last place before a box becomes a plot that will be applied, and
        # the cost of being wrong is somebody's house. A dropped crossing
        # is a gap in a road; an overlapping one is a demolition.
        if _overlaps_any(site, building_boxes):
            LOGGER.warning(
                "%s dropped: its box still covers a building", site.key
            )
            blocked_bridges.append(site.key)
            continue
        key = _unique_key(site.key, taken)
        taken.add(key)
        bridges.append(
            Plot(
                id=new_id("plot"),
                plan_id=plan.id,
                key=key,
                prompt=bridge_prompt(site, plan.road_style, style_line),
                size=site.size,
                labels=("bridge", site.kind),
                kind=PlotKind.BRIDGE,
                pinned=True,
                clearance=0,
                origin=site.origin,
                ground=site.deck,
                # The ground the deck lands on, held bit-exact through the
                # generation. A brief can ask for a clear walking line; a
                # keep region is the version of that the pipeline can hold
                # itself to.
                keeps=site.landings,
            )
        )

    # Bridges last, which is also the order the worker takes them in: a
    # bridge lands on the road at both ends, and the one applied later is
    # the one whose deck meets the other's surface.
    ordered = buildings + untouched + roads + bridges
    _require_unique_keys(ordered)
    await store.replace_plots(plan.id, ordered)
    await publish_plan(request, plan)
    return {
        "plan": _plan_json(
            plan,
            ordered,
            await store.plan_token_usage(plan.id),
            await store.plan_cache_usage(plan.id),
        ),
        "roads": len(roads),
        "bridges": len(bridges),
        "kept": len(untouched),
        # Not failures. A span is ground a path cannot be laid on -- water
        # or a ravine. A long one stays a gap until its bridge plot is
        # built; a short one the paver already decked, and `drafted` says
        # which of the two this is.
        "spans": [
            {
                "kind": span.kind,
                "cells": span.length,
                "deck": span.deck,
                "depth": span.depth,
                # Whether it waits for a bridge plot or the paver already
                # decked it. Reporting both as a gap was true when every
                # span was one; it is not now, and a boardwalk that a
                # person is told is a hole is a support call.
                "drafted": span.drafted,
                # And which kind of boardwalk: a plank over a ditch, or a
                # crossing that earned a bridge and had nowhere to put one.
                # The second is worth saying, because moving a building is
                # what turns it back into the bridge it should have been.
                "bridgeable": span.bridgeable,
                "rise": span.rise,
                "abutments": [
                    list(terrain.to_world(span.abutments[0])),
                    list(terrain.to_world(span.abutments[1])),
                ],
            }
            for span in spans
        ],
        # Water on a route that did not form a span -- two piers joined
        # directly, most often. The paving skips it, so it is reported
        # rather than left as an unexplained gap in a finished road.
        "unpavedWater": len(wet_gaps),
        # Crossings that could not be given a box clear of every building.
        # Reported rather than dropped in silence: the road has a gap there
        # and somebody has to decide whether to move a house.
        "blockedBridges": blocked_bridges,
        "unroutable": [
            {"from": first, "to": second, "reason": reason}
            for first, second, reason in unroutable
        ],
    }


async def _drawn(request: Request, plan_id: str, body: DrawRoad):
    """The plot list one hand-drawn road would produce."""
    plan = await require_draft(request, plan_id)
    store = store_of(request)
    settlement = await require_settlement(request, plan.settlement_id)
    terrain = await terrain_of(request, settlement)
    plots = await store.plots(plan.id)
    return (
        plan,
        store,
        add_road(
            terrain,
            plots,
            [tuple(point) for point in body.points],
            plan.road_style,
            key=_unique_key("road-drawn", {plot.key for plot in plots}),
            plan_id=plan.id,
            identify=lambda: new_id("plot"),
        ),
    )


@router.post("/plans/{plan_id}/roads/draw", response_model=DrawRoadResponse, response_model_exclude_unset=True)
async def draw_road(request: Request, plan_id: str, body: DrawRoad) -> dict:
    """Add one road along the points somebody drew, outside the road network.

    Kept apart from `POST /roads`, which re-derives the whole network from
    the buildings: a road somebody drew is a decision, and a later automatic
    pass has no business deleting it because the spanning tree did not ask
    for it. It is pinned like every other road plot and survives on the same
    terms as one that already stands.
    """
    try:
        plan, store, plots = await _drawn(request, plan_id, body)
    except PlanningError as error:
        raise HTTPException(409, str(error)) from error
    await store.replace_plots(plan.id, plots)
    await publish_plan(request, plan)
    return {
        "plan": _plan_json(
            plan,
            plots,
            await store.plan_token_usage(plan.id),
            await store.plan_cache_usage(plan.id),
        ),
        "added": [plot.key for plot in plots if plot.key.startswith("road-drawn")],
    }


@router.post("/plans/{plan_id}/roads/draw/check", response_model=DrawCheckResponse, response_model_exclude_unset=True)
async def check_draw_road(request: Request, plan_id: str, body: DrawRoad) -> dict:
    """Whether a road could run along those points, without adding one."""
    try:
        _, _, plots = await _drawn(request, plan_id, body)
    except PlanningError as error:
        return {"valid": False, "message": str(error), "cells": []}
    drawn = [plot for plot in plots if plot.key.startswith("road-drawn")]
    return {
        "valid": True,
        "message": f"{sum(len(plot.road_cells) for plot in drawn)} cells",
        "cells": [list(cell) for plot in drawn for cell in plot.road_cells],
    }
