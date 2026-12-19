"""A settlement's own wall (the agent repository's round swall1).

Until this round only a town in districts could have a wall (ct19): the town
call decided it and :class:`~settlement_planner.service.towns.Towns` laid it
when the last district was planned. A village of ten buildings asked for
"a wall round the whole village" got ten buildings and eleven roads, and
nothing said that the wall was not in its plan. A wall is now a choice of any
settlement: whoever asks for the settlement names its block and the height
of its wall walk (``POST /settlements``, or ``POST /plans/{id}/wall`` for one
that exists), and the same geometry lays it
(:func:`settlement_planner.town_wall.lay_wall`, on the settlement's one
rectangle where a town gives it its districts').

What a district of a walled town does, a walled settlement does too, and at
the same three places:

* **Its survey keeps the ring.** The ground along its edges is marked as
  nobody's to reshape (``reserve_ground``), once, when the wall is chosen, so
  that no lane and no earthwork comes into the wall's line.
* **Its buildings keep the border,** and a way from each gate to the middle
  (:func:`keep_room`, before the first building is placed). The gates are
  known then already: the line depends on the ground and on nothing a
  composition decides.
* **Its pieces are plots of its plan** (:func:`lay`): a street from each gate
  to the plan's roads, then the towers and the stretches, built after the
  buildings as a road is. A gate no street reaches stays wall.

A settlement that was planned with no wall kept no border. It can be given
one all the same while its plan is a draft; a building that stands in the
wall's line is then named, and the plan is composed again on the ground as it
now is.
"""
from __future__ import annotations

from dataclasses import replace
from typing import Any

from settlement_planner.program import ProgramError, RoadStyle
from settlement_planner.service.models import Plan, Plot, PlotKind, Settlement
from settlement_planner.service.planning import PlanningError
from settlement_planner.service.towns import _heart, _street, _wall_plot, keep_ways
from settlement_planner.site import Occupancy, Terrain
from settlement_planner.town_layout import SIDES, Rect
from settlement_planner.town_wall import (
    BORDER,
    RING,
    TOWER,
    WallLine,
    WallStyle,
    lay_wall,
    open_ground,
    reserve_ground,
    validate_wall,
)

#: The least side of a settlement with a wall: two corner towers, a stretch long enough for a gate
#: between them, and the border kept free on both sides with ground for a building left inside.
MIN_SIDE = 4 * BORDER + 2 * TOWER
#: The one "district" a settlement is to :func:`lay_wall`.
OWN = "settlement"
#: The key of a street the wall's laying adds, before the gate's side: by it a wall laid again
#: knows its own streets from the plan's roads.
GATE_STREET = "gate-street-"


class WallRefused(Exception):
    """The wall cannot be laid as asked: ``status`` and ``detail`` as an HTTP answer has them."""

    def __init__(self, status: int, detail: Any) -> None:
        super().__init__(str(detail))
        self.status = status
        self.detail = detail


def style_of(settlement: Settlement) -> WallStyle | None:
    """The settlement's wall as it was chosen, None when it has none."""
    raw = settlement.wall
    if not raw:
        return None
    return WallStyle(material=str(raw["material"]), height=int(raw["height"]))


def gate_sides(settlement: Settlement) -> tuple[str, ...]:
    """The sides the settlement's wall has a gate on: the ones chosen, else all four."""
    sides = tuple(side for side in (settlement.wall or {}).get("gates") or () if side in SIDES)
    return sides or SIDES


def chosen(raw: dict[str, Any] | None) -> dict[str, Any] | None:
    """A request's ``wall`` as the settlement keeps it; raises :class:`WallRefused` (400) for one that is none.

    ``material`` and ``height`` as a town's wall has them (one rule:
    :func:`settlement_planner.town_wall.validate_wall`). ``gates`` are the
    sides with a gate, a choice a town does not have: its gates are where its
    main streets leave, and a village's are where whoever asked wants them.
    None or empty: a gate on every side with dry ground.
    """
    if raw is None:
        return None
    try:
        style = validate_wall({"material": raw.get("material"), "height": raw.get("height")})
    except ProgramError as invalid:
        raise WallRefused(400, str(invalid)) from invalid
    if style is None:
        return None
    kept: dict[str, Any] = {"material": style.material, "height": style.height}
    sides = raw.get("gates") or []
    unknown = [side for side in sides if side not in SIDES]
    if unknown:
        raise WallRefused(400, f"wall.gates: {unknown[0]!r} is no side; allowed are {', '.join(SIDES)}")
    if sides:
        kept["gates"] = [side for side in SIDES if side in sides]
    return kept


def require_room(size: tuple[int, int]) -> None:
    """Raises :class:`WallRefused` (400) for ground too small to hold a wall and anything inside it."""
    if min(int(size[0]), int(size[1])) < MIN_SIDE:
        raise WallRefused(
            400,
            f"a settlement with a wall needs ground at least {MIN_SIDE} blocks a side (the wall, its towers and the"
            f" way along its inside take {BORDER} blocks of every edge), got {int(size[0])} x {int(size[1])}",
        )


def said(style: WallStyle) -> str:
    """What a composition is told of the wall: that it is, and that it is not the composition's to plan.

    The words a walled town's district is told (``town.district_prompt``), for
    a settlement that is its own town. Part of the request, never of the
    system prompt: a settlement without a wall is asked exactly as before.
    """
    block = style.material.removeprefix("minecraft:").replace("_", " ")
    return (
        f"The settlement's wall ({block}, {style.height} blocks high, with its towers and gates) is planned and"
        " built by code and runs round the whole settlement, along the edge of its ground: plan no wall, wall"
        " tower, gatehouse or other piece of the wall here, and no building that is part of it or leans on it."
        " Every building stands inside it."
    )


def reserved(terrain: Terrain) -> Terrain:
    """The survey of a walled settlement: the ring along its edges nobody's to reshape."""
    return reserve_ground(terrain)


def line_of(terrain: Terrain, style: WallStyle, sides: tuple[str, ...] = SIDES) -> WallLine:
    """The wall round the settlement's ground, which is its survey's rectangle, with a gate on each of ``sides``."""
    rect = Rect(int(terrain.origin[0]), int(terrain.origin[1]), int(terrain.shape[0]), int(terrain.shape[1]))

    def ground(x: int, z: int) -> tuple[int | None, bool]:
        grid = terrain.to_grid((x, z))
        if not terrain.contains(grid) or not bool(terrain.known[grid]):
            return (None, False)
        return (int(terrain.surface[grid]), bool(terrain.water[grid]))

    return lay_wall({OWN: rect}, ground, style, gate_sides=sides)


def keep_room(taken: Occupancy, terrain: Terrain, style: WallStyle, *, way: int, sides: tuple[str, ...] = SIDES) -> None:
    """Before the first building is placed: the border along the edges, and a way in from each gate.

    As a walled district's ground is kept (``towns._place``): buildings stand
    the ring and a lane's width from the edge, so that a street can run along
    the inside of the wall, and none stands between a gate and the middle.
    """
    if min(terrain.shape) > 4 * BORDER:
        taken.taken[:BORDER, :] = True
        taken.taken[-BORDER:, :] = True
        taken.taken[:, :BORDER] = True
        taken.taken[:, -BORDER:] = True
    gates = [(gate.cell, gate.side) for gate in line_of(terrain, style, sides).gates]
    keep_ways(taken, terrain, gates, width=way)


def is_ours(plot: Plot) -> bool:
    """Whether an earlier laying of the wall added this plot: a piece of it, or a gate's street."""
    return plot.kind is PlotKind.WALL or (plot.kind is PlotKind.ROAD and plot.key.startswith(GATE_STREET))


def in_the_line(terrain: Terrain, plots: list[Plot]) -> list[str]:
    """The buildings whose footprint reaches into the wall's ring: planned before the wall was chosen."""
    x0, z0 = int(terrain.origin[0]), int(terrain.origin[1])
    x1, z1 = x0 + int(terrain.shape[0]), z0 + int(terrain.shape[1])
    found: list[str] = []
    for plot in plots:
        if plot.kind is not PlotKind.BUILDING or plot.origin is None:
            continue
        low_x, low_z = int(plot.origin[0]), int(plot.origin[2])
        high_x, high_z = low_x + int(plot.size[0]), low_z + int(plot.size[2])
        if low_x < x0 + RING or low_z < z0 + RING or high_x > x1 - RING or high_z > z1 - RING:
            found.append(plot.key)
    return found


def lay(
    terrain: Terrain, plan: Plan, plots: list[Plot], style: WallStyle, sides: tuple[str, ...] = SIDES
) -> tuple[list[Plot], dict[str, Any]]:
    """The plan's plots with the settlement's wall: a street from each gate, then its towers and stretches.

    ``terrain`` is the settlement's survey with its ring kept. Laid again, what
    an earlier laying added goes first, so the answer does not depend on how
    often it was asked. Returns the plots and what the wall came to (its
    pieces, its gates, and what a person should read).
    """
    kept = [plot for plot in plots if not is_ours(plot)]
    blocked = in_the_line(terrain, kept)
    if blocked:
        raise WallRefused(
            409,
            {
                "error": "wall_line_taken",
                "message": (
                    "these buildings stand in the wall's line, planned before the settlement had a wall:"
                    " compose the plan again, which keeps the border free now"
                ),
                "keys": blocked,
            },
        )
    line = line_of(terrain, style, sides)
    # The line's own notes speak of a town, whose wall this geometry was written for.
    notes = [note.replace("the town", "the settlement") for note in line.notes]
    road: RoadStyle = plan.road_style
    buildings = [p for p in kept if p.kind is PlotKind.BUILDING and p.connect and p.entrance_world is not None]
    added: list[Plot] = []
    gates: list[dict[str, Any]] = []
    for gate in line.gates:
        if not buildings:
            notes.append(f"no street to the {gate.side} gate: the plan has no building a road reaches")
            continue
        streets = open_ground(terrain, [(gate.cell, gate.side)], half=int(road.width) // 2)
        try:
            grown, width = _street(
                streets,
                kept + added,
                [gate.cell, _meets(kept + added, gate.cell, buildings)],
                road,
                f"{GATE_STREET}{gate.side}",
                plan.id,
            )
        except PlanningError as error:
            notes.append(f"no street to the {gate.side} gate ({error}): the wall is closed there")
            continue
        if width != int(road.width):
            notes.append(
                f"the street to the {gate.side} gate is {width} wide, not {int(road.width)}: the ground between"
                " the buildings leaves no room for more"
            )
        added.extend(grown[len(kept) + len(added) :])
        gates.append({"side": gate.side, "cell": [int(gate.cell[0]), int(gate.cell[1])]})
    names = {plot.key for plot in kept} | {plot.key for plot in added}
    pieces = 0
    for piece in line.of(OWN):
        key = piece.key
        while key in names:
            key = f"{key}x"
        names.add(key)
        added.append(_wall_plot(plan.id, key, piece, style, of="the settlement's wall"))
        pieces += 1
    if pieces and not gates:
        notes.append("the wall has no gate with a street through it")
    if not pieces:
        notes.append("no wall could be laid: none of the ground along the settlement's edge is dry and read")
    return kept + added, {"cells": int(line.length), "pieces": pieces, "gates": gates, "notes": notes}


def _meets(plots: list[Plot], gate: tuple[int, int], buildings: list[Plot]) -> tuple[int, int]:
    """Where a gate's street leads: the nearest cell of the plan's roads, else its focal building.

    A town's main streets are its skeleton and lead to the district's
    crossing; a village has lanes from door to door, and a gate needs no more
    than to join them. With no road at all (one building) the street leads to
    the building itself, whose doorway the router takes for its end.
    """
    cells = [
        (int(cell[0]), int(cell[1]))
        for plot in plots
        if plot.kind is PlotKind.ROAD
        for cell in plot.road_cells
    ]
    if not cells:
        return _heart(buildings)
    return min(cells, key=lambda cell: (abs(cell[0] - gate[0]) + abs(cell[1] - gate[1]), cell))


def with_wall(settlement: Settlement, raw: dict[str, Any]) -> Settlement:
    """``settlement`` with that wall chosen (validated by :func:`chosen` before)."""
    return replace(settlement, wall=dict(raw))


__all__ = [
    "GATE_STREET",
    "WallRefused",
    "chosen",
    "gate_sides",
    "in_the_line",
    "is_ours",
    "keep_room",
    "lay",
    "line_of",
    "require_room",
    "reserved",
    "said",
    "style_of",
    "with_wall",
]
