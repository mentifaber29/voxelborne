"""Plan revisions: the editable draft, and what freezes it.

A plan is a revision over a settlement. Every write goes through the draft
rule, which is why these routes ask `deps.require_draft` rather than checking
the status themselves. Release freezes the revision and hands it to the
orchestrator; reopen is only possible while nothing has been built.
"""
from __future__ import annotations

import json

from fastapi import (
    APIRouter,
    HTTPException,
    Request,
)
from fastapi.concurrency import run_in_threadpool

from settlement_planner.composer import (
    ComposeFailed,
    Composition,
    compose_settlement,
)
from settlement_planner.llm import LlmError
from settlement_planner.program import (
    MAX_PLOTS,
    ProgramError,
)
from settlement_planner.service import settlement_wall
from settlement_planner.service.owner_budget import Spend
from settlement_planner.service.deps import (
    _undo_one,
    bus_of,
    orchestrator_of,
    publish_plan,
    require_draft,
    require_plan,
    require_settlement,
    settings_of,
    store_of,
    terrain_of,
)
from settlement_planner.service.helpers import (
    LOGGER,
    _carry_forward,
    _default_llm,
    _merged_road_style,
    _plot_from_input,
    _plots_from_resolution,
    _require_unique_keys,
    _resolve_missing_entrances,
)
from settlement_planner.service.history import undo_order
from settlement_planner.service.models import (
    CompositionRecord,
    Plan,
    PlanStatus,
    Plot,
    PlotKind,
    PlotStatus,
    TransitionError,
    plan_delete_blockers,
    plan_reopen_blockers,
    utcnow,
)
from settlement_planner.service.planning import (
    resolve_entrances,
    solve_plan,
)
from settlement_planner.service.schemas import (
    ComposePlan,
    CreatePlan,
    PatchPlan,
)
from settlement_planner.service.serializers import (
    _as_placement,
    _plan_json,
    _program_json,
)
from settlement_planner.service.store import new_id
from settlement_planner.site import Occupancy
from settlement_planner.zoning import resolve_program
from typing import Any


from settlement_planner.service.responses import (
    ComposeResponse,
    CompositionsResponse,
    PlanResponse,
    PlansResponse,
    ReopenResponse,
    UndoPlanResponse,
)

router = APIRouter(prefix="/api")


@router.get("/settlements/{settlement_id}/plans", response_model=PlansResponse, response_model_exclude_unset=True)
async def list_plans(request: Request, settlement_id: str) -> dict:
    await require_settlement(request, settlement_id)
    store = store_of(request)
    plans = await store.plans(settlement_id)
    return {
        "plans": [
            _plan_json(
                plan,
                await store.plots(plan.id),
                await store.plan_token_usage(plan.id),
                await store.plan_cache_usage(plan.id),
            )
            for plan in plans
        ]
    }


@router.post("/settlements/{settlement_id}/plans", status_code=201, response_model=PlanResponse, response_model_exclude_unset=True)
async def create_plan(request: Request, settlement_id: str, body: CreatePlan) -> dict:
    """Cut a new draft revision.

    Copying from a released plan is how revision works: the plots that were
    already built come along with their status, so they are immovable and
    keep their place, while everything else is open for editing again.
    """
    settlement = await require_settlement(request, settlement_id)
    store = store_of(request)
    parent: Plan | None = None
    if body.from_plan_id:
        parent = await store.plan(body.from_plan_id)
        if parent is None or parent.settlement_id != settlement.id:
            raise HTTPException(404, f"no plan {body.from_plan_id} in this settlement")

    plan = Plan(
        id=new_id("plan"),
        settlement_id=settlement.id,
        revision=await store.next_revision(settlement.id),
        parent_id=parent.id if parent else None,
        note=body.note,
        blend_margin=body.blend_margin
        if body.blend_margin is not None
        else (parent.blend_margin if parent else settings_of(request).default_blend_margin),
        token_budget=body.token_budget
        if body.token_budget is not None
        else (parent.token_budget if parent else settings_of(request).default_token_budget),
        # A revision is the same settlement: it keeps the level its parent was switched to.
        materials=body.materials
        or (parent.materials if parent else settings_of(request).default_materials()),
        density=parent.density if parent else "normal",
    )
    await store.create_plan(plan)

    plots: list[Plot] = []
    if parent is not None:
        parent_plots = await store.plots(parent.id)
        running = [
            plot.key
            for plot in parent_plots
            if plot.status in {PlotStatus.GENERATING, PlotStatus.PREVIEW, PlotStatus.BUILDING}
        ]
        if running:
            # A build in flight was generated for the coordinates in the
            # parent plan. Letting a revision move those plots while the
            # result is still coming would place a building into a box it
            # was not generated for.
            raise HTTPException(
                409,
                detail={
                    "error": "work_in_flight",
                    "message": "cancel or finish these plots before revising the plan",
                    "keys": running,
                },
            )
        for source in parent_plots:
            plots.append(_carry_forward(source, plan.id))
    if body.plots is not None:
        plots.extend(_plot_from_input(plan.id, item, plan.density) for item in body.plots)
    _require_unique_keys(plots)
    if plots:
        await store.replace_plots(plan.id, plots)

    if parent is not None and parent.status is PlanStatus.RELEASED:
        parent.status = PlanStatus.SUPERSEDED
        await store.update_plan(parent)

    await publish_plan(request, plan)
    return {
        "plan": _plan_json(
            plan,
            await store.plots(plan.id),
            await store.plan_token_usage(plan.id),
            await store.plan_cache_usage(plan.id),
        )
    }


@router.get("/plans/{plan_id}", response_model=PlanResponse, response_model_exclude_unset=True)
async def read_plan(request: Request, plan_id: str) -> dict:
    plan = await require_plan(request, plan_id)
    store = store_of(request)
    return {
        "plan": _plan_json(
            plan,
            await store.plots(plan.id),
            await store.plan_token_usage(plan.id),
            await store.plan_cache_usage(plan.id),
        )
    }


@router.patch("/plans/{plan_id}", response_model=PlanResponse, response_model_exclude_unset=True)
async def patch_plan(request: Request, plan_id: str, body: PatchPlan) -> dict:
    """Change a plan's settings.

    The draft rule protects *geometry*, not everything. `blend_margin` is
    the cap used to decide every plot's apply box, so it is frozen on
    release like the plot coordinates are. A note and a token budget are
    neither -- and the budget in particular is exactly the thing someone
    wants to change while a plan is running, because that is when they find
    out what it costs. Freezing it would mean the only way to raise a
    ceiling was to cut a revision, which would abandon the queue it was
    blocking.
    """
    plan = await require_plan(request, plan_id)
    store = store_of(request)
    if body.blend_margin is not None:
        if not plan.editable:
            raise HTTPException(
                409,
                "blendMargin decides the box every build is generated for; "
                "create a new revision to change it",
            )
        plan.blend_margin = body.blend_margin
    if body.road_style is not None:
        if not plan.editable:
            raise HTTPException(
                409,
                "the road style decides the box every road plot is generated for; "
                "create a new revision to change it",
            )
        plan.road_style = _merged_road_style(plan.road_style, body.road_style)
    if body.note is not None:
        plan.note = body.note
    if body.materials is not None:
        # Not geometry, so not frozen on release: it holds for the next
        # composition and for every building drafted from now on. What is
        # already drafted keeps its blocks until it is drafted again.
        plan.materials = body.materials
    if body.token_budget is not None:
        plan.token_budget = body.token_budget
        # A raised ceiling should resume the queue it was blocking, not
        # wait out the worker's back-off.
        orchestrator_of(request).wake()
    await store.update_plan(plan)
    await publish_plan(request, plan)
    return {
        "plan": _plan_json(
            plan,
            await store.plots(plan.id),
            await store.plan_token_usage(plan.id),
            await store.plan_cache_usage(plan.id),
        )
    }


@router.post("/plans/{plan_id}/reopen", response_model=ReopenResponse, response_model_exclude_unset=True)
async def reopen_plan(request: Request, plan_id: str) -> dict:
    """Unfreeze a released plan so its geometry can be edited again.

    What a release protects is the promise that a result generated for one
    apply box is placed into that same box. While nothing has been
    generated and nothing stands there is no such promise yet, and refusing
    to edit would mean the only way to move a building you have just
    changed your mind about is to cut a revision -- which abandons the
    queue and renumbers the plan for a change that costs nothing.

    Queued plots go back to being proposals, exactly as cancelling one
    does. Everything else -- a plot that already stands, a build in flight
    -- is a reason to revise instead, and is named rather than overridden.
    """
    plan = await require_plan(request, plan_id)
    store = store_of(request)
    plots = await store.plots(plan.id)
    blockers = plan_reopen_blockers(plots)
    if blockers["placed"]:
        raise HTTPException(
            409,
            detail={
                "error": "already_built",
                "message": "these plots exist in the world; undo them, "
                "or cut a revision to keep them and edit the rest",
                "keys": blockers["placed"],
            },
        )
    if blockers["running"]:
        raise HTTPException(
            409,
            detail={
                "error": "work_in_flight",
                "message": "cancel or finish these plots before reopening the plan",
                "keys": blockers["running"],
            },
        )
    try:
        plan.reopen()
    except TransitionError as error:
        raise HTTPException(409, str(error)) from error

    orchestrator = orchestrator_of(request)
    dequeued: list[str] = []
    current: list[Plot] = []
    for plot in plots:
        if plot.status is PlotStatus.QUEUED:
            # A worker can have claimed the row without having written a
            # status to it yet, so send the same stop signal cancelling one
            # does rather than trusting the status alone.
            orchestrator.cancel_plot(plot.id)
            plot = plot.with_status(PlotStatus.PLANNED, "the plan was reopened")
            # One row at a time, not `replace_plots`: that rewrites the
            # whole plot table for the plan, and the build rows hang off
            # the plot ids by foreign key.
            await store.update_plot(plot)
            dequeued.append(plot.key)
        current.append(plot)
    await store.update_plan(plan)
    bus_of(request).publish(
        "plan.reopened",
        {
            "planId": plan.id,
            "settlementId": plan.settlement_id,
            "dequeued": dequeued,
        },
    )
    await publish_plan(request, plan)
    return {
        "plan": _plan_json(
            plan,
            current,
            await store.plan_token_usage(plan.id),
            await store.plan_cache_usage(plan.id),
        ),
        "dequeued": dequeued,
    }


@router.delete("/plans/{plan_id}", status_code=204)
async def delete_plan(request: Request, plan_id: str) -> None:
    """Throw a revision away entirely.

    For the plan that was composed wrong, or the revision cut by accident:
    superseding it leaves it in the list forever, and the list is how
    someone finds the plan they actually work in.

    A later revision that inherited a building from this one keeps working:
    it finds the snapshot through the ancestor plot row, and that row still
    carries the ``applied`` status this refuses to delete over. Plans that
    named this one as their parent keep saying so -- that a revision came
    from something no longer here is history, not a broken link.
    """
    plan = await require_plan(request, plan_id)
    store = store_of(request)
    blockers = plan_delete_blockers(await store.plots(plan.id))
    if blockers["active"]:
        raise HTTPException(
            409,
            detail={
                "error": "work_in_flight",
                "message": "cancel these plots before deleting the plan",
                "keys": blockers["active"],
            },
        )
    if blockers["placed"]:
        raise HTTPException(
            409,
            detail={
                "error": "already_built",
                "message": "these plots exist in the world and their undo lives in "
                "this plan; undo them before deleting it",
                "keys": blockers["placed"],
            },
        )
    await store.delete_plan(plan.id)
    bus_of(request).publish(
        "plan.deleted", {"planId": plan.id, "settlementId": plan.settlement_id}
    )


@router.post("/plans/{plan_id}/solve", response_model=PlanResponse, response_model_exclude_unset=True)
async def solve(request: Request, plan_id: str) -> dict:
    plan = await require_draft(request, plan_id)
    store = store_of(request)
    settlement = await require_settlement(request, plan.settlement_id)
    terrain = await terrain_of(request, settlement)
    solved = solve_plan(terrain, await store.plots(plan.id))
    await store.replace_plots(plan.id, solved)
    await publish_plan(request, plan)
    return {"plan": _plan_json(
        plan,
        solved,
        await store.plan_token_usage(plan.id),
        await store.plan_cache_usage(plan.id),
    )}


@router.post("/plans/{plan_id}/compose", response_model=ComposeResponse, response_model_exclude_unset=True)
async def compose(request: Request, plan_id: str, body: ComposePlan) -> dict:
    """Plan a whole settlement from one prompt.

    The abstract half of "the LLM plans abstractly, deterministic code
    places": one model call produces a settlement program -- zones,
    buildings, relations, a road style -- and
    :func:`~settlement_planner.zoning.resolve_program` turns it into
    coordinates against the real heightmap. The model never sees a
    coordinate and the program has no field to put one in.

    Buildings that already exist in the world are never re-planned. They
    reserve their ground before the solver runs and their keys go to the
    model as fixed points, so composing again extends a settlement rather
    than proposing a second one on top of it.
    """
    plan = await require_draft(request, plan_id)
    store = store_of(request)
    settlement = await require_settlement(request, plan.settlement_id)
    terrain = await terrain_of(request, settlement)
    llm_client = request.app.state.llm or _default_llm(settings_of(request))

    existing = await store.plots(plan.id)
    # "Replace" means replace *proposals*. A plot that has touched the
    # world is history, and a prompt is not a reason to forget it -- it
    # would take its undo snapshot's only route back with it.
    kept = (
        [plot for plot in existing if plot.status is not PlotStatus.PLANNED]
        if body.replace
        else list(existing)
    )
    ceiling = min(body.max_plots or settings_of(request).max_composed_plots, MAX_PLOTS)

    owner = getattr(request.app.state, "owner_budget", None)
    spent = await owner.spent() if owner else None
    if spent:
        # The owner's one budget over the agents and the pipeline (w9).
        raise HTTPException(402, f"no composition: {spent}")

    # swall1: a settlement with a wall of its own tells its composition so, as a walled town
    # tells its districts: the wall is code's, and no building is planned as a piece of it.
    wall_style = settlement_wall.style_of(settlement)
    asked = body.prompt if wall_style is None else f"{body.prompt}\n\n{settlement_wall.said(wall_style)}"

    try:
        composition: Composition = await run_in_threadpool(
            compose_settlement,
            llm_client,
            terrain,
            asked,
            max_plots=ceiling,
            existing_keys=tuple(plot.key for plot in kept),
            materials=plan.materials,
            area_follows=body.area_follows,
            density=body.density,
        )
    except ComposeFailed as failed:
        LOGGER.error(
            "compose failed for plan %s after %s attempts (%s tokens): %s",
            plan.id,
            failed.attempts,
            failed.total_tokens,
            failed.reason,
        )
        # The model answered; the answer was unusable. The tokens are gone
        # either way, so they are recorded before the error goes out -- a
        # budget that only counted successes could be overrun forever by a
        # model that kept failing.
        await store.create_composition(
            CompositionRecord(
                id=new_id("cmp"),
                plan_id=plan.id,
                prompt=body.prompt,
                model=failed.model,
                input_tokens=failed.input_tokens,
                output_tokens=failed.output_tokens,
                detail=failed.reason[:500],
            )
        )
        if owner:
            await owner.tell(Spend(kind="composer", who=settlement.name, model=failed.model or "unknown", input_tokens=failed.input_tokens, cached_input_tokens=0, output_tokens=failed.output_tokens))
        raise HTTPException(
            502,
            detail={
                "error": "program_invalid",
                "message": failed.reason,
                "tokens": failed.total_tokens,
            },
        ) from failed
    except ProgramError as invalid:
        raise HTTPException(502, str(invalid)) from invalid
    except LlmError as error:
        LOGGER.error("compose could not reach the planning model: %s", error)
        raise HTTPException(502, f"the planning model could not be reached: {error}") from error

    reserved = Occupancy.empty(terrain.shape)
    standing: dict[str, Any] = {}
    for plot in kept:
        if plot.placed:
            reserved.reserve(
                plot.key,
                terrain.to_grid((plot.origin[0], plot.origin[2])),
                plot.footprint,
                margin=int(plot.clearance),
            )
            # So a relation can point at them, which is what the prompt
            # told the model it could do.
            standing[plot.key] = _as_placement(plot)
    if wall_style is not None:
        # The border along the edges and a way in from each gate, before the first building is placed.
        settlement_wall.keep_room(
            reserved,
            terrain,
            wall_style,
            way=int(composition.program.roads.width),
            sides=settlement_wall.gate_sides(settlement),
        )
    try:
        resolution = await run_in_threadpool(
            resolve_program,
            terrain,
            composition.program,
            occupancy=reserved,
            standing=standing,
        )
    except ValueError as unusable:
        # A survey with nothing surveyed in it: a zone has nowhere to be.
        # The plots would each be refused for the same reason one at a
        # time, so saying it once is the clearer answer.
        raise HTTPException(409, str(unusable)) from unusable

    composed = _plots_from_resolution(
        plan.id, composition.program, resolution, taken={plot.key for plot in kept}
    )
    if plan.density != composition.program.density:
        # ct21: the composition's level is the plan's, said in every answer a caller reads.
        plan.density = composition.program.density
        await store.update_plan(plan)
    plots = resolve_entrances(terrain, kept + composed)
    _require_unique_keys(plots)
    await store.replace_plots(plan.id, plots)
    # The one thing the model gets to say about roads. Their route is
    # geometry and is computed; this is only what they are made of.
    plan.road_style = composition.program.roads
    await store.update_plan(plan)

    program_key = store.blobs.put(
        _program_json(composition).encode("utf-8"), suffix="json"
    )
    if owner:
        await owner.tell(Spend(kind="composer", who=settlement.name, model=composition.model or "unknown", input_tokens=composition.input_tokens, cached_input_tokens=0, output_tokens=composition.output_tokens))
    record = await store.create_composition(
        CompositionRecord(
            id=new_id("cmp"),
            plan_id=plan.id,
            prompt=body.prompt,
            model=composition.model,
            input_tokens=composition.input_tokens,
            output_tokens=composition.output_tokens,
            plots=len(composed),
            zones=len(composition.program.zones),
            program_key=program_key,
            detail=composition.program.style[:500],
        )
    )
    bus_of(request).publish(
        "plan.composed",
        {
            "planId": plan.id,
            "settlementId": plan.settlement_id,
            "plots": len(composed),
            "zones": len(composition.program.zones),
            "tokens": record.total_tokens,
        },
    )
    await publish_plan(request, plan)
    return {
        "plan": _plan_json(
            plan,
            plots,
            await store.plan_token_usage(plan.id),
            await store.plan_cache_usage(plan.id),
        ),
        "composition": {
            "id": record.id,
            "model": composition.model,
            "tokens": {
                "input": composition.input_tokens,
                "output": composition.output_tokens,
                "total": composition.total_tokens,
            },
            "attempts": composition.attempts,
            "repaired": composition.repaired,
            "repairReason": composition.repair_reason,
        },
        "program": {
            "style": composition.program.style,
            "zones": [
                {
                    "id": zone.id,
                    "feature": zone.feature,
                    "sector": zone.sector,
                    "near": zone.near,
                    "distance": zone.distance,
                    "anchor": list(resolution.zones[zone.id].anchor)
                    if zone.id in resolution.zones
                    else None,
                }
                for zone in composition.program.zones
            ],
            "roads": {
                "surface": composition.program.roads.surface,
                "edge": composition.program.roads.edge,
                "width": composition.program.roads.width,
                "lamp": composition.program.roads.lamp,
                "lampSpacing": composition.program.roads.lamp_spacing,
                "slopeMode": composition.program.roads.slope_mode,
                "slab": composition.program.roads.slab,
                "stairs": composition.program.roads.stairs,
            },
        },
        # Not failures, but things a person should read: a harbour placed
        # in a region with no water, a relation that could not be applied.
        "notes": list(resolution.notes),
        "unplaced": [plot.key for plot in composed if not plot.placed],
    }


@router.post("/plans/{plan_id}/release", response_model=PlanResponse, response_model_exclude_unset=True)
async def release(request: Request, plan_id: str) -> dict:
    """Freeze the geometry and queue the work.

    Refuses while anything is unplaced. A plan that cannot say where a
    building goes has no business starting to generate one, and finding
    that out per-plot halfway through a settlement run is worse than
    finding it out now.
    """
    plan = await require_draft(request, plan_id)
    store = store_of(request)
    plots = await store.plots(plan.id)
    if not plots:
        raise HTTPException(409, "this plan has no plots")
    unplaced = [plot.key for plot in plots if not plot.placed]
    if unplaced:
        raise HTTPException(
            409,
            detail={
                "error": "unplaced_plots",
                "message": "every plot must have a position before the plan can be released",
                "keys": unplaced,
            },
        )
    settlement = await require_settlement(request, plan.settlement_id)
    terrain = await terrain_of(request, settlement)
    resolved_plots = _resolve_missing_entrances(terrain, plots)
    if resolved_plots != plots:
        plots = await store.replace_plots(plan.id, resolved_plots)
    unresolved_entrances = [
        plot.key
        for plot in plots
        if plot.kind is PlotKind.BUILDING and plot.resolved_entrance is None
    ]
    if unresolved_entrances:
        raise HTTPException(
            409,
            detail={
                "error": "entrance_unreachable",
                "message": "every building needs a reachable main entrance before release",
                "keys": unresolved_entrances,
            },
        )
    wall_style = settlement_wall.style_of(settlement)
    if wall_style is not None and not any(plot.kind is PlotKind.WALL for plot in plots):
        # swall1: a settlement with a wall is not released without it. Its pieces are laid by
        # POST /plans/{id}/wall; a road pass after that re-derives the network and takes the
        # planned pieces with it, so what is missing here is laid now.
        try:
            plots, _ = await run_in_threadpool(
                settlement_wall.lay, terrain, plan, plots, wall_style, settlement_wall.gate_sides(settlement)
            )
        except settlement_wall.WallRefused as refused:
            raise HTTPException(refused.status, refused.detail) from refused
        _require_unique_keys(plots)
        plots = await store.replace_plots(plan.id, plots)

    queued: list[Plot] = []
    for plot in plots:
        if plot.status is PlotStatus.PLANNED:
            queued.append(plot.with_status(PlotStatus.QUEUED, "waiting for a worker"))
        else:
            # Carried-over applied plots are already built; releasing a
            # revision must not rebuild the whole town.
            queued.append(plot)
    await store.replace_plots(plan.id, queued)

    plan.status = PlanStatus.RELEASED
    plan.released_at = utcnow()
    await store.update_plan(plan)
    bus_of(request).publish(
        "plan.released",
        {
            "planId": plan.id,
            "settlementId": plan.settlement_id,
            "queued": sum(1 for plot in queued if plot.status is PlotStatus.QUEUED),
        },
    )
    # The worker is asleep between polls; releasing is exactly the moment
    # there is something to do.
    orchestrator_of(request).wake()
    return {
        "plan": _plan_json(
            plan,
            queued,
            await store.plan_token_usage(plan.id),
            await store.plan_cache_usage(plan.id),
        )
    }


@router.get("/plans/{plan_id}/compositions", response_model=CompositionsResponse, response_model_exclude_unset=True)
async def plan_compositions(request: Request, plan_id: str) -> dict:
    """What the abstract stage was asked, and what it answered.

    The plots carry the *outcome* -- a size, a prompt, a position. What they
    cannot carry is the reasoning: that the harbour is a district for
    working boats, that the tannery is downwind on purpose, that the whole
    village is spruce and thatch because one sentence said so. That lives in
    the stored program, and a settlement that came out strange is exactly
    when someone wants to read it.

    The blob is decoded here rather than served raw so a missing one is a
    `program: null` with the row intact, instead of a 500 for a panel.
    """
    plan = await require_plan(request, plan_id)
    store = store_of(request)
    plots = await store.plots(plan.id)
    counts: dict[str, int] = {}
    for plot in plots:
        if plot.zone:
            counts[plot.zone] = counts.get(plot.zone, 0) + 1

    entries: list[dict[str, Any]] = []
    for record in await store.compositions(plan.id):
        stored: dict[str, Any] | None = None
        if record.program_key:
            try:
                stored = json.loads(store.blobs.get(record.program_key))
            except (KeyError, ValueError):
                # The row is the ledger and outlives the blob. Saying the
                # program is gone beats failing the whole panel for it.
                stored = None
        entries.append(
            {
                "id": record.id,
                "prompt": record.prompt,
                "model": record.model,
                "tokens": {
                    "input": record.input_tokens,
                    "output": record.output_tokens,
                    "total": record.total_tokens,
                },
                "plots": record.plots,
                "zones": record.zones,
                "createdAt": record.created_at.isoformat() if record.created_at else None,
                "detail": record.detail,
                "attempts": (stored or {}).get("attempts"),
                "repaired": (stored or {}).get("repaired"),
                "repairReason": (stored or {}).get("repairReason", ""),
                "program": (stored or {}).get("program"),
                "systemPrompt": (stored or {}).get("systemPrompt", ""),
                "userPrompt": (stored or {}).get("userPrompt", ""),
            }
        )
    # Which zones actually got buildings, so a declaration can be read
    # against its outcome. Derived from the plots rather than stored: a
    # count that could disagree with the rows is worse than no count.
    return {"compositions": entries, "zoneCounts": counts}


@router.post("/plans/{plan_id}/undo", response_model=UndoPlanResponse, response_model_exclude_unset=True)
async def undo_plan(request: Request, plan_id: str) -> dict:
    """Take the whole settlement back, newest building first.

    Reverse chronological order needs no overlap analysis to be safe:
    whatever a build covered up, it covered something that was already
    there, so unwinding in reverse restores exactly the state before the
    first of them.

    Stops at the first refusal rather than pressing on. A half-unwound
    settlement where the failure is in the middle is confusing; a
    half-unwound one that stopped at a named building is a situation
    someone can act on.
    """
    plan = await require_plan(request, plan_id)
    store = store_of(request)
    standing = await store.applied_builds_for_settlement(plan.settlement_id)
    # Only this plan's buildings, but ordered against the settlement's
    # whole stack so an inherited neighbour is not stepped over.
    mine = {build.id for build in await store.builds_for_plan(plan.id)}
    undone: list[str] = []
    for build in undo_order(standing):
        if build.id not in mine:
            continue
        plot = await store.plot(build.plot_id)
        if plot is None or plot.status is not PlotStatus.APPLIED:
            continue
        try:
            await _undo_one(request, plot, build)
        except HTTPException as error:
            return {
                "undone": undone,
                "stoppedAt": plot.key,
                "reason": error.detail if isinstance(error.detail, str) else str(error.detail),
            }
        undone.append(plot.key)
    bus_of(request).publish("plan.undone", {"planId": plan.id, "count": len(undone)})
    return {"undone": undone, "stoppedAt": None, "reason": None}
