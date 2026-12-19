"""Work the routers share.

Everything here was module-level in app.py already; splitting the routes out
just gave it a name. Nothing in this module touches the request -- what needs
it lives in `deps.py`.
"""
from __future__ import annotations

import logging
import numpy as np

from dataclasses import replace
from fastapi import HTTPException

from settlement_planner.placement import road_graph
from settlement_planner.program import (
    EntranceIntent,
    ProgramError,
    RoadStyle,
    SettlementProgram,
    validate_road_style,
)
from settlement_planner.roads import (
    plan_crossings,
    plan_roads,
    segment_route,
)
from settlement_planner.service.config import PlannerSettings
from settlement_planner.service.models import (
    BuildStage,
    PLACED_STATUSES,
    Plot,
    PlotKind,
    PlotStatus,
)
from settlement_planner.service.planning import (
    PlanningError,
    resolve_entrances,
    solve_one,
)
from settlement_planner.service.schemas import (
    PlotInput,
    SurveyPayload,
)
from settlement_planner.service.serializers import _as_placement
from settlement_planner.service.store import (
    PlannerStore,
    new_id,
)
from settlement_planner.site import (
    Terrain,
    UNKNOWN_SURFACE,
)
from settlement_planner.zoning import Resolution


LOGGER = logging.getLogger("pipeline.planner.service")


def _terrain_from_survey(payload: SurveyPayload) -> Terrain:
    surface = np.asarray(payload.surface, dtype=np.int64)
    sentinel = payload.unknownSurface
    if sentinel is not None and int(sentinel) != UNKNOWN_SURFACE:
        surface = np.where(surface == int(sentinel), UNKNOWN_SURFACE, surface)
    water = np.asarray(payload.water, dtype=bool)
    water_surface = (
        np.asarray(payload.waterSurface, dtype=np.int64)
        if payload.waterSurface is not None
        else None
    )
    if water_surface is not None and sentinel is not None and int(sentinel) != UNKNOWN_SURFACE:
        water_surface = np.where(
            water_surface == int(sentinel), UNKNOWN_SURFACE, water_surface
        )
    editable = np.asarray(payload.editable, dtype=bool) if payload.editable is not None else None
    if (
        surface.shape != water.shape
        or (water_surface is not None and water_surface.shape != surface.shape)
        or (editable is not None and editable.shape != surface.shape)
    ):
        raise HTTPException(
            400, "survey surface, water, waterSurface and editable have different shapes"
        )
    return Terrain(
        origin=(int(payload.origin[0]), int(payload.origin[1])),
        surface=surface,
        water=water,
        editable=editable,
        water_surface=water_surface,
    )


async def _plot_keys_for(store: PlannerStore, builds) -> list[str]:
    keys: list[str] = []
    for build in builds:
        plot = await store.plot(build.plot_id)
        keys.append(plot.key if plot else build.plot_id)
    return keys


async def _latest_replaceable_build(store: PlannerStore, plot: Plot):
    """The newest build whose complete before/after transition is still stored."""
    candidates = list(await store.builds_for_plot(plot.id))
    if plot.source_plot_id:
        candidates.extend(await store.builds_for_plot(plot.source_plot_id))
    for build in candidates:
        if (
            build.result_key is not None
            and build.snapshot_key is not None
            and store.blobs.exists(build.result_key)
            and store.blobs.exists(build.snapshot_key)
        ):
            return build
    return None


async def _plot_by_key(store: PlannerStore, plan_id: str, key: str) -> Plot:
    for plot in await store.plots(plan_id):
        if plot.key == key:
            return plot
    raise HTTPException(404, f"no plot {key!r} in this plan")


async def _latest_applied_build(store: PlannerStore, plot: Plot):
    """The applied build holding a complete transition, following its lineage."""
    candidates = list(await store.builds_for_plot(plot.id))
    if plot.source_plot_id:
        # A plot carried into a new revision keeps its history under the id it
        # was built as; without this the undo becomes unreachable one revision
        # after the building went up.
        candidates.extend(await store.builds_for_plot(plot.source_plot_id))
    for build in candidates:
        if (
            build.snapshot_key is not None
            and build.result_key is not None
            and build.stage is BuildStage.APPLIED
            and store.blobs.exists(build.snapshot_key)
            and store.blobs.exists(build.result_key)
        ):
            return build
    return None


def _carry_forward(source: Plot, plan_id: str) -> Plot:
    """Copy a plot into the next revision with an honest status.

    A revision inherits what has been *built*, not what was merely scheduled.
    A plot that exists in the world keeps its status and its coordinates, so it
    stays immovable; anything that was only queued or had failed becomes a
    proposal again, because the new plan is a draft and a draft you cannot edit
    is not one.
    """
    carried = source.status in PLACED_STATUSES
    return replace(
        source,
        id=new_id("plot"),
        plan_id=plan_id,
        status=source.status if carried else PlotStatus.PLANNED,
        status_detail=source.status_detail if carried else "",
        # Lineage, so a carried-over applied plot can still find the build that
        # holds its undo snapshot one revision later.
        source_plot_id=source.source_plot_id or source.id,
    )


def _plot_from_input(plan_id: str, body: PlotInput, density: str = "normal") -> Plot:
    """A plot somebody wrote by hand; one that names no clearance keeps the plan's density's (ct21)."""
    from settlement_planner.density import density_of

    return Plot(
        id=new_id("plot"),
        plan_id=plan_id,
        key=body.key,
        prompt=body.prompt,
        size=tuple(body.size),
        grade_y=body.grade_y,
        entrance=EntranceIntent(
            side=body.entrance.side, alignment=body.entrance.alignment
        ),
        connect=body.connect,
        labels=tuple(body.labels),
        anchor=tuple(body.anchor) if body.anchor else None,
        clearance=body.clearance if body.clearance is not None else density_of(density).clearance,
        priority=body.priority,
        flatness_pull=body.flatness_pull,
        water_pull=body.water_pull,
        max_relief=body.max_relief,
        pinned=body.pinned,
    )


def _plots_from_resolution(
    plan_id: str,
    program: SettlementProgram,
    resolution: Resolution,
    *,
    taken: set[str],
) -> list[Plot]:
    """Turn a resolved program into plot rows, in the program's own order.

    Program order rather than placement order: the list is what a person reads,
    and the model wrote it in the order it thought about the town. The
    placement order was a dependency of the relations and has no meaning here.

    A key that collides with a building already in the plan is suffixed rather
    than refused. Renaming is safe at this point precisely because it happens
    *after* resolution -- the program's internal references have already been
    turned into anchors, so nothing can be left pointing at the old name.
    """
    used = set(taken)
    plots: list[Plot] = []
    for wish in program.plots:
        key = _unique_key(wish.key, used)
        used.add(key)
        plot = Plot(
            id=new_id("plot"),
            plan_id=plan_id,
            key=key,
            prompt=wish.prompt,
            size=wish.size,
            grade_y=wish.grade_y,
            entrance=wish.entrance,
            connect=wish.connect,
            labels=wish.labels,
            anchor=resolution.anchors.get(wish.key),
            clearance=wish.clearance,
            priority=wish.priority,
            kind=PlotKind.BUILDING,
            zone=wish.zone or "",
            avoid=resolution.avoided.get(wish.key, ()),
        )
        placement = resolution.placement(wish.key)
        if placement is not None:
            plot = plot.with_placement(placement)
        else:
            reason = next(
                (item.reason for item in resolution.rejected if item.key == wish.key),
                "no position found",
            )
            plot = plot.unplaced(reason)
        plots.append(plot)
    return plots


def _require_building(plot: Plot, action: str) -> None:
    """Roads and bridges are not proposals the solver may rearrange.

    Their geometry came from the ground between two buildings. Sliding a road
    segment two blocks over to please a cost function would disconnect it at
    both ends, and a bridge moved off its abutments lands in the water. Lay the
    roads again instead -- that is the operation that means this.
    """
    if plot.kind is not PlotKind.BUILDING:
        raise HTTPException(
            409,
            f"{plot.key} is a {plot.kind} and cannot be {action}; "
            f"lay the roads again to change it",
        )


def _overlaps_any(site, boxes) -> bool:
    """Whether a bridge box covers any of these inclusive ``(low, high)`` xz rects."""
    low_x, high_x = site.origin[0], site.origin[0] + site.size[0] - 1
    low_z, high_z = site.origin[2], site.origin[2] + site.size[2] - 1
    return any(
        low[0] <= high_x and high[0] >= low_x and low[1] <= high_z and high[1] >= low_z
        for low, high in boxes
    )


def _lay_roads(terrain, placed, footprints, style, claimed, obstacles=None, levels=None):
    """Route, segment and site the bridges, off the event loop.

    Pure over its arguments, which is what lets a settlement's whole road
    network be re-derived from the plan alone.
    """
    placements = [_as_placement(plot) for plot in placed]
    edges = road_graph(placements)
    portals = {plot.key: plot.entrance_world for plot in placed if plot.entrance_world}
    plan = plan_roads(
        terrain,
        {p.key: p.centre for p in placements},
        footprints,
        edges,
        portals=portals,
        width=style.width,
        levels=levels,
    )
    segments = []
    bridges = []
    # One decision, not two: a crossing that gets no bridge box is decked by
    # the road instead, and that only works if the route the paver is given is
    # the one that knows it. `plan.routes` is rewritten in place so the spans
    # reported back say which crossings ended up as boardwalks.
    for index, route in enumerate(plan.routes):
        route, sites = plan_crossings(
            terrain, route, style, footprints=obstacles if obstacles else footprints
        )
        plan.routes[index] = route
        segments.extend(segment_route(terrain, route, style, claimed=claimed))
        bridges.extend(sites)
    return segments, bridges, plan.unroutable, plan.spans, plan.wet_gaps(terrain)


def _resolve_missing_entrances(terrain: Terrain, plots: list[Plot]) -> list[Plot]:
    """Backfill the additive entrance contract on plans created before v3.

    Existing resolved entrances are decisions and stay fixed. Only placed
    buildings that still carry the migration default are evaluated.
    """
    missing = {
        plot.key
        for plot in plots
        if plot.kind is PlotKind.BUILDING
        and plot.placed
        and plot.resolved_entrance is None
    }
    if not missing:
        return plots
    resolved = {plot.key: plot for plot in resolve_entrances(terrain, plots)}
    return [resolved[plot.key] if plot.key in missing else plot for plot in plots]

_ROAD_STYLE_FIELDS = (
    "surface",
    "edge",
    "width",
    "lamp",
    "lamp_spacing",
    "slope_mode",
    "slab",
    "stairs",
)


def _merged_road_style(current: RoadStyle, patch) -> RoadStyle:
    """Only the named fields change, so a width edit keeps the materials.

    Merged first and validated afterwards, through the composer's own
    function. A block typed into the UI then has to be the same kind of thing
    a model's is, and there is one place that decides what that means rather
    than a second, laxer rule for the hand-edited path.
    """
    merged = {name: getattr(current, name) for name in _ROAD_STYLE_FIELDS}
    merged.update(
        {
            name: value
            for name in _ROAD_STYLE_FIELDS
            for value in (getattr(patch, name),)
            if value is not None
        }
    )
    if patch.lamp_spacing == 0 and current.lamp_spacing != 0:
        # ct52: the page sends both lamp fields. A spacing set to 0 there, with
        # the lamp still in its field, is the hand's word for no lamps; the
        # validator alone would read it as a lamp named with no spacing said
        # and light the road every ten.
        merged["lamp"] = ""
    try:
        return validate_road_style(merged)
    except ProgramError as error:
        raise HTTPException(400, f"road style: {error}") from error


def _unique_key(base: str, taken: set[str]) -> str:
    if base not in taken:
        return base
    for suffix in range(2, 1000):
        candidate = f"{base}-{suffix}"
        if candidate not in taken:
            return candidate
    raise HTTPException(409, f"cannot find a free key for {base!r}")


def _default_llm(settings: PlannerSettings):
    """The configured planning model, or a 503 that says what to set.

    Not having one is a missing feature rather than a broken service: every
    other way of filling a plan still works, so the honest answer names the two
    settings and stops.
    """
    if not settings.composer_enabled():
        raise HTTPException(
            503,
            detail={
                "error": "composer_not_configured",
                "message": (
                    "no planning model is configured; set"
                    " PIPELINE_PLANNER_LLM_PROVIDER (openai or anthropic) and a key"
                    " in PIPELINE_PLANNER_LLM_API_KEY, OPENAI_API_KEY or"
                    " ANTHROPIC_API_KEY. Buildings can still be added by hand."
                ),
            },
        )
    from settlement_planner.llm import AnthropicLlm, OpenAiLlm

    key = settings.resolved_llm_api_key()
    if settings.llm_provider == "anthropic":
        return AnthropicLlm(
            api_key=key,
            model=settings.llm_model,
            timeout_seconds=settings.llm_timeout_seconds,
            max_tokens=settings.llm_max_tokens,
        )
    return OpenAiLlm(
        api_key=key,
        model=settings.llm_model,
        timeout_seconds=settings.llm_timeout_seconds,
        max_tokens=settings.llm_max_tokens,
        base_url=settings.llm_base_url or "https://api.openai.com/v1",
    )


def _require_unique_keys(plots: list[Plot]) -> None:
    seen: set[str] = set()
    for plot in plots:
        if plot.key in seen:
            raise HTTPException(409, f"duplicate plot key {plot.key!r}")
        seen.add(plot.key)


def _solve_one_or_400(terrain: Terrain, plots: list[Plot], key: str) -> list[Plot]:
    try:
        return solve_one(terrain, plots, key)
    except PlanningError as error:
        raise HTTPException(409, str(error)) from error


def _default_world_client(settings: PlannerSettings):
    from settlement_planner.world_client import HttpWorldTransport, WorldClient

    return WorldClient(
        HttpWorldTransport(
            settings.world_api_url,
            token=settings.world_api_token or None,
            timeout=settings.request_timeout_seconds,
        )
    )


def _default_inference_client(settings: PlannerSettings):
    from settlement_planner.inference_client import InferenceClient

    return InferenceClient(
        settings.inference_url,
        token=settings.inference_token or None,
        timeout=settings.request_timeout_seconds,
        max_wait_seconds=settings.generation_timeout_seconds,
    )
