"""Plots: one building, road or bridge each, and the edits to them.

Moving one is a decision, not a suggestion: the server places it exactly where
it was dropped or refuses and names what it hit. The `/move/check` twin is the
same computation without the write, so a drag can say what will happen before
the mouse comes up.
"""
from __future__ import annotations

from dataclasses import replace
from fastapi import (
    APIRouter,
    HTTPException,
    Request,
)

from settlement_planner.program import EntranceIntent
from settlement_planner.service.deps import (
    _undo_one,
    bus_of,
    orchestrator_of,
    publish_plan,
    require_draft,
    require_plan,
    require_settlement,
    store_of,
    terrain_of,
)
from settlement_planner.service.helpers import (
    _latest_applied_build,
    _latest_replaceable_build,
    _plot_by_key,
    _plot_from_input,
    _require_building,
    _solve_one_or_400,
)
from settlement_planner.service.models import (
    ACTIVE_STATUSES,
    PlanStatus,
    PlotKind,
    PlotStatus,
    TransitionError,
    utcnow,
)
from settlement_planner.service.planning import (
    Collision,
    PlanningError,
    move_plot,
    move_road,
    resolve_entrances,
)
from settlement_planner.service.schemas import (
    MovePlot,
    PatchPlot,
    PlotInput,
)
from settlement_planner.service.serializers import (
    _build_json,
    _plot_json,
)
from settlement_planner.world_client import (
    WorldApiError,
    WorldNotArmed,
    WorldPlacementDisabled,
)
from typing import Any


from settlement_planner.service.responses import (
    CancelPlotResponse,
    MoveCheckResponse,
    PlotResponse,
    PlotSavedResponse,
    RedoPlotResponse,
    RetryPlotResponse,
    UndoPlotResponse,
)

router = APIRouter(prefix="/api")


@router.post("/plans/{plan_id}/plots", status_code=201, response_model=PlotResponse, response_model_exclude_unset=True)
async def add_plot(request: Request, plan_id: str, body: PlotInput) -> dict:
    """Insert a building by hand and have it placed.

    Only the new plot is solved: adding a shed must not rearrange the town.
    """
    plan = await require_draft(request, plan_id)
    store = store_of(request)
    settlement = await require_settlement(request, plan.settlement_id)
    terrain = await terrain_of(request, settlement)

    plots = await store.plots(plan.id)
    if any(plot.key == body.key for plot in plots):
        raise HTTPException(409, f"a plot named {body.key!r} already exists in this plan")
    plots.append(_plot_from_input(plan.id, body, plan.density))
    plots = _solve_one_or_400(terrain, plots, body.key)
    await store.replace_plots(plan.id, plots)
    await publish_plan(request, plan)
    return {"plot": _plot_json(next(p for p in plots if p.key == body.key))}


@router.patch("/plans/{plan_id}/plots/{key}", response_model=PlotSavedResponse, response_model_exclude_unset=True)
async def patch_plot(request: Request, plan_id: str, key: str, body: PatchPlot) -> dict:
    """Change what a building is, and only re-place it if that changed.

    Rewriting a prompt is the commonest edit there is and it must not move
    anything -- so the geometry-affecting fields are named explicitly rather
    than re-solving on every patch.
    """
    plan = await require_draft(request, plan_id)
    store = store_of(request)
    plots = await store.plots(plan.id)
    target = next((plot for plot in plots if plot.key == key), None)
    if target is None:
        raise HTTPException(404, f"no plot {key!r} in this plan")
    if target.status in ACTIVE_STATUSES:
        raise HTTPException(409, f"plot {key} is {target.status}; cancel it before editing")

    changes: dict[str, Any] = {}
    if body.prompt is not None:
        changes["prompt"] = body.prompt
    if body.labels is not None:
        changes["labels"] = tuple(body.labels)
    if body.connect is not None:
        # Not geometry: it decides who the road network serves, and the
        # network is re-derived by laying the roads again rather than
        # patched in place. Turning it back on needs an entrance that is
        # actually reachable, so the resolver runs again below.
        changes["connect"] = body.connect
    # Reachability is half the entrance contract, and `connect` decides
    # whether that half applies -- so flipping it has to re-run the
    # resolver even when the facade itself did not change.
    entrance_needs_resolution = body.connect is not None and body.connect != target.connect
    if body.entrance is not None:
        requested_entrance = EntranceIntent(
            side=body.entrance.side, alignment=body.entrance.alignment
        )
        entrance_needs_resolution |= (
            requested_entrance != target.entrance
            or target.resolved_entrance is None
        )
        if requested_entrance != target.entrance:
            changes["entrance"] = requested_entrance
            changes["resolved_entrance"] = None
    geometry = False
    reposition = False
    for field_name, value, affects_placement in (
        ("size", tuple(body.size) if body.size else None, True),
        ("grade_y", body.grade_y, False),
        ("anchor", tuple(body.anchor) if body.anchor else None, True),
        ("clearance", body.clearance, True),
        ("priority", body.priority, True),
        ("flatness_pull", body.flatness_pull, True),
        ("water_pull", body.water_pull, True),
        ("max_relief", body.max_relief, True),
    ):
        if value is not None and value != getattr(target, field_name):
            changes[field_name] = value
            geometry = True
            reposition |= affects_placement

    # A bridge is designed by the draft stage like a house, so its *brief*
    # is worth editing -- "make it a covered bridge" is a real thing to
    # want. Its box is not: it was measured from the crossing, and a bridge
    # moved off its abutments lands in the water.
    if geometry:
        _require_building(target, "re-shaped")

    updated = replace(target, **changes, updated_at=utcnow())
    if updated.grade_y > int(updated.size[1]) - 3:
        raise HTTPException(
            422,
            "grade_y must leave at least three blocks of build height above grade",
        )
    plots = [updated if plot.key == key else plot for plot in plots]
    if reposition:
        terrain = await terrain_of(request, await require_settlement(request, plan.settlement_id))
        plots = _solve_one_or_400(terrain, plots, key)
    elif entrance_needs_resolution:
        terrain = await terrain_of(request, await require_settlement(request, plan.settlement_id))
        resolved_plots = resolve_entrances(terrain, plots)
        resolved_target = next(plot for plot in resolved_plots if plot.key == key)
        plots = [resolved_target if plot.key == key else plot for plot in plots]
    await store.replace_plots(plan.id, plots)
    await publish_plan(request, plan)
    return {
        "plot": _plot_json(next(p for p in plots if p.key == key)),
        "resolved": reposition,
    }


async def _moved(request: Request, plan_id: str, key: str, centre: tuple[int, int]):
    """The plot list one drag would produce, for both move endpoints.

    A road and a building answer the same gesture with different work --
    one slides a rectangle, the other re-derives a path against fresh
    ground -- and the two endpoints below differ only in what they do with
    the answer, so the dispatch happens once here.
    """
    plan = await require_draft(request, plan_id)
    store = store_of(request)
    settlement = await require_settlement(request, plan.settlement_id)
    terrain = await terrain_of(request, settlement)
    plot = await _plot_by_key(store, plan.id, key)
    plots = await store.plots(plan.id)
    if plot.kind is PlotKind.ROAD:
        middle = plot.centre
        if middle is None:
            raise HTTPException(409, f"{key} has no position to move from")
        # The drag reaches a road as the middle of its box, because that is
        # what the map lets a person grab. The offset is what a road can
        # actually use.
        delta = (centre[0] - middle[0], centre[1] - middle[1])
        return plan, store, move_road(terrain, plots, key, delta, plan.road_style)
    _require_building(plot, "moved")
    return plan, store, move_plot(terrain, plots, key, tuple(centre))


@router.post("/plans/{plan_id}/plots/{key}/move", response_model=PlotResponse, response_model_exclude_unset=True)
async def move(request: Request, plan_id: str, key: str, body: MovePlot) -> dict:
    try:
        plan, store, plots = await _moved(request, plan_id, key, tuple(body.centre))
    except Collision as error:
        raise HTTPException(
            409, detail={"error": "collision", "message": str(error), "keys": error.keys}
        ) from error
    except PlanningError as error:
        raise HTTPException(409, str(error)) from error
    await store.replace_plots(plan.id, plots)
    await publish_plan(request, plan)
    return {
        "plot": _plot_json(
            next(p for p in plots if p.key == key),
            blend_margin_cap=plan.blend_margin,
        )
    }


@router.post("/plans/{plan_id}/plots/{key}/move/check", response_model=MoveCheckResponse, response_model_exclude_unset=True)
async def check_move(request: Request, plan_id: str, key: str, body: MovePlot) -> dict:
    """Validate a drag location without mutating or pinning the plot."""
    try:
        plan, _, plots = await _moved(request, plan_id, key, tuple(body.centre))
    except Collision as error:
        return {
            "valid": False,
            "message": str(error),
            "keys": error.keys,
        }
    except PlanningError as error:
        return {"valid": False, "message": str(error), "keys": []}
    candidate = next(plot for plot in plots if plot.key == key)
    return {
        "valid": True,
        "message": "placement is buildable",
        "plot": _plot_json(candidate, blend_margin_cap=plan.blend_margin),
    }


@router.post("/plans/{plan_id}/plots/{key}/resolve", response_model=PlotResponse, response_model_exclude_unset=True)
async def resolve_plot(request: Request, plan_id: str, key: str) -> dict:
    """Hand one plot back to the solver, dropping any pin on it."""
    plan = await require_draft(request, plan_id)
    store = store_of(request)
    _require_building(await _plot_by_key(store, plan.id, key), "re-solved")
    terrain = await terrain_of(request, await require_settlement(request, plan.settlement_id))
    plots = _solve_one_or_400(terrain, await store.plots(plan.id), key)
    await store.replace_plots(plan.id, plots)
    await publish_plan(request, plan)
    return {"plot": _plot_json(next(p for p in plots if p.key == key))}


@router.delete("/plans/{plan_id}/plots/{key}", status_code=204)
async def delete_plot(request: Request, plan_id: str, key: str) -> None:
    plan = await require_draft(request, plan_id)
    store = store_of(request)
    plots = await store.plots(plan.id)
    target = next((plot for plot in plots if plot.key == key), None)
    if target is None:
        raise HTTPException(404, f"no plot {key!r} in this plan")
    if target.status in ACTIVE_STATUSES:
        raise HTTPException(409, f"plot {key} is {target.status}; cancel it first")
    if target.status in {PlotStatus.APPLIED}:
        raise HTTPException(
            409, f"plot {key} exists in the world; undo it before removing it from the plan"
        )
    await store.replace_plots(plan.id, [plot for plot in plots if plot.key != key])
    await publish_plan(request, plan)


@router.post("/plans/{plan_id}/plots/{key}/cancel", response_model=CancelPlotResponse, response_model_exclude_unset=True)
async def cancel_plot(request: Request, plan_id: str, key: str) -> dict:
    """Take a plot out of the queue, or stop the build that is running it."""
    plan = await require_plan(request, plan_id)
    store = store_of(request)
    plot = await _plot_by_key(store, plan.id, key)
    if plot.status not in ACTIVE_STATUSES:
        raise HTTPException(409, f"plot {key} is {plot.status}, not in flight")
    orchestrator_of(request).cancel_plot(plot.id)
    orchestrator = orchestrator_of(request)
    if orchestrator.agents and await orchestrator.cancel_packages(plot):
        # Its packages are called back from the agents; a plot whose worker
        # had handed out its last one is planned again at once.
        current = await store.plot(plot.id) or plot
        working = plot.id in orchestrator.running_plot_ids
        return {
            "plot": _plot_json(current),
            "stopped": "at the next checkpoint" if working else "immediately",
        }
    if plot.status is PlotStatus.QUEUED:
        # Nothing has started, so it can go back to being a proposal at
        # once instead of waiting for a checkpoint that will never come.
        updated = plot.with_status(PlotStatus.PLANNED, "cancelled")
        await store.update_plot(updated)
        bus_of(request).publish(
            "plot.updated",
            {"plotId": plot.id, "planId": plan.id, "key": key, "status": "planned"},
        )
        return {"plot": _plot_json(updated), "stopped": "immediately"}
    return {"plot": _plot_json(plot), "stopped": "at the next checkpoint"}


@router.post("/plans/{plan_id}/plots/{key}/retry", response_model=RetryPlotResponse, response_model_exclude_unset=True)
async def retry_plot(request: Request, plan_id: str, key: str) -> dict:
    """Queue a failed or reverted plot again.

    Failure is never terminal here -- the point of a settlement planner is
    being able to rebuild the one that broke without touching the ninety
    that worked.
    """
    plan = await require_plan(request, plan_id)
    if plan.status is not PlanStatus.RELEASED:
        raise HTTPException(409, "only a released plan runs builds")
    store = store_of(request)
    plot = await _plot_by_key(store, plan.id, key)
    if plot.status not in {PlotStatus.FAILED, PlotStatus.UNDONE, PlotStatus.PLANNED}:
        raise HTTPException(409, f"plot {key} is {plot.status}; nothing to retry")
    try:
        updated = plot.with_status(PlotStatus.QUEUED, "queued again")
    except TransitionError as error:
        raise HTTPException(409, str(error)) from error
    await store.update_plot(updated)
    bus_of(request).publish(
        "plot.updated",
        {"plotId": plot.id, "planId": plan.id, "key": key, "status": "queued"},
    )
    orchestrator_of(request).wake()
    return {"plot": _plot_json(updated)}


@router.post("/plans/{plan_id}/plots/{key}/undo", response_model=UndoPlotResponse, response_model_exclude_unset=True)
async def undo_plot(request: Request, plan_id: str, key: str) -> dict:
    """Undo one structure without requiring reverse build order.

    Works after a restart of both this process and the game server: the
    pre-placement snapshot and placed result are blobs here. The
    orchestrator compares both with a fresh exact capture and restores only
    cells that still equal this build, preserving newer overlapping work.
    """
    plan = await require_plan(request, plan_id)
    store = store_of(request)
    plot = await _plot_by_key(store, plan.id, key)
    if plot.status is not PlotStatus.APPLIED:
        raise HTTPException(409, f"plot {key} is {plot.status}, not applied")
    build = await _latest_applied_build(store, plot)
    if build is None:
        raise HTTPException(409, f"no complete stored history for plot {key}")

    restored = await _undo_one(request, plot, build)
    return {"plot": _plot_json(plot), "restoredBlocks": restored}


@router.post("/plans/{plan_id}/plots/{key}/redo", response_model=RedoPlotResponse, response_model_exclude_unset=True)
async def redo_plot(request: Request, plan_id: str, key: str) -> dict:
    """Restore an undone build again, for free.

    Buildings and roads both replay only the block transition owned by the
    stored build. A fresh exact capture preserves every cell changed since
    that build was undone. No model runs, so nothing is spent.
    """
    plan = await require_plan(request, plan_id)
    store = store_of(request)
    plot = await _plot_by_key(store, plan.id, key)
    if plot.status is not PlotStatus.UNDONE:
        raise HTTPException(409, f"plot {key} is {plot.status}, not undone")
    if orchestrator_of(request).agents:
        # Built by agents a redo would be a package of the stored result; a
        # retry plans the plot again and hands it out, which is what exists.
        raise HTTPException(409, "built by agents, an undone plot is built again by a retry")
    build = await _latest_replaceable_build(store, plot)
    if build is None:
        raise HTTPException(409, f"no stored result for plot {key}; use retry instead")
    try:
        repeat = await orchestrator_of(request).redo_build(plot, build)
    except (WorldNotArmed, WorldPlacementDisabled) as blocked:
        raise HTTPException(409, str(blocked)) from blocked
    except WorldApiError as error:
        raise HTTPException(502, str(error)) from error
    return {"plot": _plot_json(plot), "build": _build_json(repeat, plot.key)}
