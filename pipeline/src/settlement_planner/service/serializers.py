"""Domain objects to JSON.

Hand-written, and camelCase on the way out: the dataclasses in `models.py` are
snake_case and stay that way. These are the planner's response shapes -- there
is no `response_model` on the routes, so this module is the only place the wire
format is written down.
"""
from __future__ import annotations

import json

from settlement_planner.composer import Composition
from settlement_planner.placement import (
    recommended_blend_margin,
    road_graph,
)
from settlement_planner.program import (
    PROGRAM_VERSION,
    RoadStyle,
)
from settlement_planner.service.models import (
    ACTIVE_STATUSES,
    Build,
    PLACED_STATUSES,
    Plan,
    PlanStatus,
    Plot,
    PlotKind,
    Settlement,
    plan_delete_blockers,
    plan_reopen_blockers,
)
from settlement_planner.service.planning import immovable
from typing import Any


def _plot_json(plot: Plot, *, blend_margin_cap: int | None = None) -> dict[str, Any]:
    payload = {
        "id": plot.id,
        "key": plot.key,
        "prompt": plot.prompt,
        "size": list(plot.size),
        "gradeY": plot.grade_y,
        "entrance": {
            "side": plot.entrance.side,
            "alignment": plot.entrance.alignment,
            "resolvedSide": plot.resolved_entrance.side if plot.resolved_entrance else None,
            "resolvedOffset": plot.resolved_entrance.offset if plot.resolved_entrance else None,
            "world": list(plot.entrance_world) if plot.entrance_world else None,
        },
        "labels": list(plot.labels),
        "anchor": list(plot.anchor) if plot.anchor else None,
        "kind": str(plot.kind),
        "zone": plot.zone,
        # The map draws a road as the line it is, not as the box around it: a
        # diagonal segment's bounding box is mostly not road.
        "roadCells": [list(cell) for cell in plot.road_cells],
        "roadProfile": [
            {
                "x": point.x,
                "y": point.y,
                "z": point.z,
                "shape": point.shape,
                "facing": point.facing,
                "width": point.width,
            }
            for point in plot.road_profile
        ],
        "connect": plot.connect,
        "clearance": plot.clearance,
        "priority": plot.priority,
        "flatnessPull": plot.flatness_pull,
        "waterPull": plot.water_pull,
        "maxRelief": plot.max_relief,
        "pinned": plot.pinned,
        "origin": list(plot.origin) if plot.origin else None,
        "centre": list(plot.centre) if plot.centre else None,
        "ground": plot.ground,
        "fit": None
        if plot.fit is None
        else {
            "ground": plot.fit.ground,
            "lowest": plot.fit.lowest,
            "relief": plot.fit.relief,
            "waterFraction": round(plot.fit.water_fraction, 4),
            "cutVolume": plot.fit.cut_volume,
            "fillVolume": plot.fit.fill_volume,
            "earthworkPerBlock": round(plot.fit.earthwork_per_block, 4),
            "maxCutDepth": plot.fit.max_cut_depth,
            "maxFillDepth": plot.fit.max_fill_depth,
            "deepCutFraction": round(plot.fit.deep_cut_fraction, 4),
            "deepFillFraction": round(plot.fit.deep_fill_fraction, 4),
            "descriptor": plot.fit.descriptor,
        },
        "status": str(plot.status),
        "statusDetail": plot.status_detail,
        "rejection": plot.rejection,
        "placed": plot.placed,
        "movable": not immovable(plot),
        # A different question from `movable`, which is about the *solver*.
        # This one is whether a person may pick it up. A road is pinned by
        # definition -- its line came from the ground between two buildings and
        # not from a cost function -- and it is still something somebody is
        # allowed to drag somewhere else, which `movable` alone cannot say. A
        # bridge is not: it sits on two abutments the crossing decided.
        "draggable": (
            plot.kind in {PlotKind.BUILDING, PlotKind.ROAD}
            and plot.status not in PLACED_STATUSES
            and plot.status not in ACTIVE_STATUSES
        ),
        "sourcePlotId": plot.source_plot_id,
        "updatedAt": plot.updated_at.isoformat() if plot.updated_at else None,
    }
    if blend_margin_cap is not None:
        payload["effectiveBlendMargin"] = recommended_blend_margin(
            plot.size, plot.fit, maximum=blend_margin_cap
        )
    return payload


def _plan_json(
    plan: Plan,
    plots: list[Plot],
    usage: tuple[int, int],
    cache: tuple[int, int] = (0, 0),
) -> dict[str, Any]:
    # The road tree spans *buildings*. Once roads are plots of their own they
    # would otherwise become nodes in the graph that describes them, and the
    # map would draw a spanning tree over its own road segments.
    placed = [
        plot
        for plot in plots
        if plot.placed and plot.kind is PlotKind.BUILDING and plot.connect
    ]
    counts: dict[str, int] = {}
    for plot in plots:
        counts[str(plot.status)] = counts.get(str(plot.status), 0) + 1
    # Advertised rather than left for the UI to re-derive: the rules are about
    # build rows and undo snapshots, and a client that guessed them would be
    # offering a button the server is about to refuse.
    reopen_blockers = plan_reopen_blockers(plots)
    delete_blockers = plan_delete_blockers(plots)
    return {
        "id": plan.id,
        "settlementId": plan.settlement_id,
        "revision": plan.revision,
        "status": str(plan.status),
        "parentId": plan.parent_id,
        "note": plan.note,
        "editable": plan.editable,
        "reopenable": plan.status is PlanStatus.RELEASED
        and not any(reopen_blockers.values()),
        "deletable": not any(delete_blockers.values()),
        "blendMargin": plan.blend_margin,
        "roadStyle": _road_style_json(plan.road_style),
        "tokenBudget": plan.token_budget,
        "materials": plan.materials,
        "density": plan.density,
        # `input` is the UNCACHED prompt; `cacheRead`/`cacheWrite` are the rest
        # of it. `total` stays input+output so the budget the UI shows is the
        # same number the orchestrator enforces.
        "tokensUsed": {
            "input": usage[0],
            "output": usage[1],
            "total": usage[0] + usage[1],
            "cacheRead": cache[0],
            "cacheWrite": cache[1],
            "promptTokens": usage[0] + cache[0] + cache[1],
            "cacheHitRate": (
                cache[0] / (usage[0] + cache[0] + cache[1])
                if (usage[0] + cache[0] + cache[1])
                else 0.0
            ),
        },
        "createdAt": plan.created_at.isoformat() if plan.created_at else None,
        "releasedAt": plan.released_at.isoformat() if plan.released_at else None,
        "plots": [
            _plot_json(plot, blend_margin_cap=plan.blend_margin) for plot in plots
        ],
        "statusCounts": counts,
        "unplaced": [plot.key for plot in plots if not plot.placed],
        # Distinct districts in declaration order, derived like the road tree:
        # the plots carry the zone, so a stored list could only disagree.
        "zones": list(dict.fromkeys(plot.zone for plot in plots if plot.zone)),
        # The road tree is derived, never stored: it follows from where the
        # plots ended up, and storing it would let it disagree with them.
        "roads": [list(edge) for edge in road_graph([_as_placement(p) for p in placed])],
    }


def _as_placement(plot: Plot):
    from settlement_planner.placement import Placement

    return Placement(
        key=plot.key,
        origin=plot.origin,
        size=plot.size,
        ground=plot.ground or 0,
        labels=plot.labels,
        fit=plot.fit,
    )


def _settlement_json(settlement: Settlement, plans: list[Plan]) -> dict[str, Any]:
    return {
        "id": settlement.id,
        "name": settlement.name,
        "dimension": settlement.dimension,
        "origin": list(settlement.region.origin),
        "size": list(settlement.region.size),
        "centre": list(settlement.region.centre),
        "hasTerrain": settlement.terrain_key is not None,
        "createdAt": settlement.created_at.isoformat() if settlement.created_at else None,
        "worldChannel": settlement.world_channel,
        "wall": dict(settlement.wall) if settlement.wall else None,
        "plans": [
            {
                "id": plan.id,
                "revision": plan.revision,
                "status": str(plan.status),
                "note": plan.note,
                "createdAt": plan.created_at.isoformat() if plan.created_at else None,
            }
            for plan in plans
        ],
    }


def _build_json(build: Build, plot_key: str = "") -> dict[str, Any]:
    return {
        "id": build.id,
        "plotKey": plot_key,
        "plotId": build.plot_id,
        "planId": build.plan_id,
        "stage": str(build.stage),
        "detail": build.detail,
        "jobId": build.job_id,
        "requestId": build.request_id,
        "applyBox": None if build.apply_box is None else [list(build.apply_box[0]), list(build.apply_box[1])],
        "hasSnapshot": build.snapshot_key is not None,
        "hasResult": build.result_key is not None,
        "placementId": build.placement_id,
        "model": build.model,
        "tokens": {
            "input": build.input_tokens,
            "output": build.output_tokens,
            "total": build.total_tokens,
            "cacheRead": build.cache_read_tokens,
            "cacheWrite": build.cache_write_tokens,
            "promptTokens": build.prompt_tokens,
        },
        "appliedAt": build.applied_at.isoformat() if build.applied_at else None,
        "createdAt": build.created_at.isoformat() if build.created_at else None,
        "updatedAt": build.updated_at.isoformat() if build.updated_at else None,
    }


def _road_style_json(style: RoadStyle) -> dict[str, Any]:
    return {
        "surface": style.surface,
        "edge": style.edge,
        "width": style.width,
        "lamp": style.lamp,
        "lampSpacing": style.lamp_spacing,
        "slopeMode": style.slope_mode,
        "slab": style.slab,
        "stairs": style.stairs,
    }


def _program_json(composition: Composition) -> str:
    """The stored program, plus the prompts that produced it.

    Kept whole in the blob store rather than spread over columns: a settlement
    that came out strange is something someone reads a week later, and the only
    useful form of it is the one the model actually answered. It carries no
    secret -- keys live in the provider and never reach a :class:`Composition`.
    """
    return json.dumps(
        {
            "programVersion": PROGRAM_VERSION,
            "model": composition.model,
            "attempts": composition.attempts,
            "repaired": composition.repaired,
            "repairReason": composition.repair_reason,
            "systemPrompt": composition.system_prompt,
            "userPrompt": composition.user_prompt,
            "program": composition.raw,
        },
        indent=2,
    )
