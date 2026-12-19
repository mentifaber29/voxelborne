"""What actually ran, and what it produced.

The build rows are the ledger. They outlive their blobs, so what a plot cost
stays on record even once the schematic behind it has been dropped.
"""
from __future__ import annotations

from fastapi import (
    APIRouter,
    HTTPException,
    Request,
)
from fastapi.concurrency import run_in_threadpool
from typing import Literal

from settlement_planner.service.deps import (
    require_plan,
    settings_of,
    store_of,
)
from settlement_planner.placement import recommended_blend_margin
from settlement_planner.service.geometry import build_geometry, building_window, geometry_focus
from settlement_planner.service.models import PlotKind
from settlement_planner.service.serializers import _build_json


from settlement_planner.service.responses import (
    BuildsResponse,
    GeometryResponse,
)

router = APIRouter(prefix="/api")


@router.get("/plans/{plan_id}/builds", response_model=BuildsResponse, response_model_exclude_unset=True)
async def plan_builds(request: Request, plan_id: str) -> dict:
    await require_plan(request, plan_id)
    store = store_of(request)
    keys = {plot.id: plot.key for plot in await store.plots(plan_id)}
    builds = await store.builds_for_plan(plan_id)
    standing = {
        build.id
        for build in await store.applied_builds_for_settlement(
            (await require_plan(request, plan_id)).settlement_id
        )
    }
    rows = []
    for build in builds:
        entry = _build_json(build, keys.get(build.plot_id, ""))
        # Whether this exact build is what is currently in the ground, as
        # opposed to an earlier attempt that has since been replaced.
        entry["standing"] = build.id in standing
        rows.append(entry)
    return {"builds": rows}


@router.get("/builds/{build_id}/geometry", response_model=GeometryResponse, response_model_exclude_unset=True)
async def build_geometry_payload(
    request: Request, build_id: str, scope: Literal["building", "site"] = "building"
) -> dict:
    """The 3D viewer's payload for one built plot.

    Colours rather than textures: the viewer already has that path (its
    diff geometries use it), so the planner needs no Minecraft asset
    extraction and the viewer code is reused unchanged.

    ``scope=building`` (the default) draws the building with the seam round it
    and a little ground under it; ``scope=site`` everything the placement
    stored: the graded ring, the halo it cleared, the height above. A road has
    no narrower view and is drawn whole either way.
    """
    store = store_of(request)
    build = await store.build(build_id)
    if build is None:
        raise HTTPException(404, f"no build {build_id}")
    if build.result_key is None:
        raise HTTPException(409, "this build has no stored result to draw")
    try:
        payload = store.blobs.get(build.result_key)
    except KeyError as error:
        raise HTTPException(410, "the stored result for this build is gone") from error

    window = None
    apply_box, draft_box = build.apply_box, build.draft_box
    if scope == "building" and apply_box is not None and draft_box is not None:
        plot = await store.plot(build.plot_id)
        plan = await store.plan(build.plan_id)
        if plot is not None and plan is not None and plot.kind is PlotKind.BUILDING:
            stored = [apply_box[1][axis] - apply_box[0][axis] + 1 for axis in range(3)]
            window = building_window(
                apply_box,
                draft_box,
                stored,
                margin=recommended_blend_margin(plot.size, plot.fit, maximum=plan.blend_margin),
            )
    geometry = await run_in_threadpool(
        build_geometry,
        payload,
        geometry_id=build_id,
        max_bytes=settings_of(request).max_schematic_bytes,
        window=window,
    )
    if window is not None:
        # What is drawn starts at the window's corner, so the building's box is told from there.
        origin = tuple(apply_box[0][axis] + window[0][axis] for axis in range(3))
        drawn_box = (origin, tuple(origin[axis] + geometry["dimensions"][axis] - 1 for axis in range(3)))
    else:
        drawn_box = apply_box
    focus = geometry_focus(drawn_box, draft_box, geometry["dimensions"])
    if focus is not None:
        geometry["focus"] = focus
    return geometry


@router.get("/plots/{plot_id}/builds", response_model=BuildsResponse, response_model_exclude_unset=True)
async def plot_builds(request: Request, plot_id: str) -> dict:
    store = store_of(request)
    plot = await store.plot(plot_id)
    if plot is None:
        raise HTTPException(404, f"no plot {plot_id}")
    # Follow the lineage: a plot carried into a new revision keeps its
    # history under the id it was built as.
    lookup = plot.source_plot_id or plot.id
    builds = await store.builds_for_plot(plot.id)
    if lookup != plot.id:
        builds = [*builds, *await store.builds_for_plot(lookup)]
    return {"builds": [_build_json(build, plot.key) for build in builds]}
