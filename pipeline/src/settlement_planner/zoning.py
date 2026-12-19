"""Turning "by the water, just off the market" into a world coordinate.

This is the half of the abstract planning stage that has no LLM in it at all.
:mod:`settlement_planner.program` defines what a model may say; this module is
the only thing that decides what those words mean on a particular hillside, and
it decides it with numpy over a heightmap.

Two passes, in this order:

1. **Zones.** Each zone scores every surveyed column -- how well the ground
   matches its ``feature``, how far it is from the named ``sector``, how far
   from a zone it wants to be ``near`` -- and takes the best cell. Zones that
   reference another zone resolve after it, which the schema already guarantees
   is possible by refusing cycles.
2. **Plots.** Placed one at a time into a shared occupancy, in an order that
   puts a plot after everything it refers to. Its anchor comes from the
   strongest relation it has (``between`` over ``near`` over ``zone``), its
   ``away_from`` becomes a repulsion cost, and the existing greedy solver does
   the actual fitting.

Placing one at a time is not a shortcut around the batch solver -- it is the
only way ``between`` can mean anything. A batch pass would have to know where
the market ended up before it placed the market.

Nothing here refuses on terrain. Slope, water and broken ground are costs,
because the draft prompt is told what the box stands in and the voxel model
generates the slabs that join it to the ground. The only hard refusals are the
solver's own: unsurveyed ground, no free space, or a footprint larger than the
region.
"""
from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np

from settlement_planner.placement import Placement, PlotRequest, Rejection, place_plots
from settlement_planner.program import PlotWish, SettlementProgram, ZoneWish
from settlement_planner.site import Occupancy, Terrain
from settlement_planner.site_summary import (
    UNKNOWN_SCORE,
    feature_is_present,
    feature_score,
    sector_centre,
)

#: How much a zone's terrain preference outweighs the sector it named. A
#: harbour in the wrong third of the map is odd; a harbour on dry land is
#: wrong, so the feature wins.
FEATURE_WEIGHT = 2.0
SECTOR_WEIGHT = 1.0
NEAR_WEIGHT = 1.0

#: A weak pull toward the middle of the region, the same fix
#: :func:`settlement_planner.placement._cost` makes for an unanchored plot and
#: for the same reason. Most feature scores are flat over a wide band -- every
#: cell four blocks from a river is equally "water_edge" -- and a bare argmin
#: over a tie takes whichever cell comes first in row-major order, which is a
#: corner. A harbour in the corner of the map is not a tie broken badly, it is
#: a tie broken by an implementation detail. Small enough that a difference of
#: 0.13 in feature score still wins outright.
CENTRE_WEIGHT = 0.25

#: Target separations for a zone that is ``near`` another, as a fraction of the
#: region's shorter side. "far" is a floor rather than a target: past it the
#: term stops pulling, because "away from the market" does not mean "at a
#: precise distance from the market".
_MEDIUM_FRACTION = 0.20
_FAR_FRACTION = 0.35


@dataclass(frozen=True)
class ResolvedZone:
    """A district turned into one world point everything in it aims at."""

    id: str
    anchor: tuple[int, int]
    feature: str
    sector: str | None
    #: Why the anchor may not be what the name suggests -- "no water in the
    #: surveyed region", say. Surfaced rather than swallowed: a harbour in a
    #: field should be a sentence someone reads, not a surprise on the map.
    note: str = ""


@dataclass
class Resolution:
    """What the deterministic half made of a settlement program."""

    zones: dict[str, ResolvedZone] = field(default_factory=dict)
    placements: list[Placement] = field(default_factory=list)
    rejected: list[Rejection] = field(default_factory=list)
    #: The order plots were placed in, which is the order relations required.
    order: list[str] = field(default_factory=list)
    #: Things a person should know that are not failures.
    notes: list[str] = field(default_factory=list)
    occupancy: Occupancy | None = None
    #: Plot key -> the zone it was placed for, for the map and the plot rows.
    zone_of: dict[str, str] = field(default_factory=dict)
    #: Plot key -> the world points its ``away_from`` actually costed against.
    avoided: dict[str, tuple[tuple[int, int], ...]] = field(default_factory=dict)
    #: Plot key -> the anchor the relations resolved to. Kept because it is the
    #: intent in a form that outlives the program: a plot stored with its anchor
    #: can be re-solved later and still lands where "by the market" meant, while
    #: a plot stored with only coordinates has forgotten why it is there.
    anchors: dict[str, tuple[int, int]] = field(default_factory=dict)

    def placement(self, key: str) -> Placement | None:
        for placement in self.placements:
            if placement.key == key:
                return placement
        return None

    def summary(self) -> str:
        parts = [f"{len(self.placements)} placed"]
        if self.rejected:
            parts.append(f"{len(self.rejected)} unplaced")
        if self.zones:
            parts.append(f"{len(self.zones)} zones")
        return ", ".join(parts)


# ----------------------------------------------------------------------- zones


def resolve_zones(terrain: Terrain, zones: tuple[ZoneWish, ...]) -> dict[str, ResolvedZone]:
    """Give every zone one world anchor, resolving references first."""
    resolved: dict[str, ResolvedZone] = {}
    for wish in _zone_order(zones):
        resolved[wish.id] = _resolve_zone(terrain, wish, resolved)
    return resolved


def _zone_order(zones: tuple[ZoneWish, ...]) -> list[ZoneWish]:
    """Referenced zones first. The schema has already refused cycles."""
    by_id = {zone.id: zone for zone in zones}
    ordered: list[ZoneWish] = []
    done: set[str] = set()

    def visit(zone: ZoneWish) -> None:
        if zone.id in done:
            return
        done.add(zone.id)
        if zone.near and zone.near in by_id:
            visit(by_id[zone.near])
        ordered.append(zone)

    for zone in zones:
        visit(zone)
    return ordered


def _resolve_zone(
    terrain: Terrain, wish: ZoneWish, resolved: dict[str, ResolvedZone]
) -> ResolvedZone:
    known = terrain.known
    if not known.any():
        raise ValueError("cannot resolve zones against a region with no surveyed ground")

    score = feature_score(terrain, wish.feature)
    cost = FEATURE_WEIGHT * (1.0 - np.clip(score, 0.0, 1.0))
    span = float(max(1, min(terrain.shape)))
    xs, zs = _cell_grid(terrain.shape)

    middle = ((terrain.shape[0] - 1) / 2.0, (terrain.shape[1] - 1) / 2.0)
    cost = cost + CENTRE_WEIGHT * (np.hypot(xs - middle[0], zs - middle[1]) / span)

    if wish.sector is not None:
        centre = sector_centre(terrain.shape, wish.sector)
        cost = cost + SECTOR_WEIGHT * (
            np.hypot(xs - centre[0], zs - centre[1]) / span
        )

    note = ""
    if wish.near and wish.near in resolved:
        target = terrain.to_grid(resolved[wish.near].anchor)
        gap = np.hypot(xs - target[0], zs - target[1]) / span
        if wish.distance == "close":
            band = gap
        elif wish.distance == "medium":
            band = np.abs(gap - _MEDIUM_FRACTION)
        else:
            band = np.maximum(0.0, _FAR_FRACTION - gap)
        cost = cost + NEAR_WEIGHT * band

    if not feature_is_present(terrain, wish.feature):
        note = (
            f"no {wish.feature.replace('_', ' ')} in the surveyed region;"
            f" zone {wish.id!r} was placed on the closest thing to it"
        )

    # Unsurveyed ground is the one thing that is never an answer: a build there
    # would have to be designed for ground nobody looked at.
    cost = np.where(score <= UNKNOWN_SCORE, np.inf, cost)
    flat = int(np.argmin(cost))
    cell = (flat // terrain.shape[1], flat % terrain.shape[1])
    return ResolvedZone(
        id=wish.id,
        anchor=terrain.to_world(cell),
        feature=wish.feature,
        sector=wish.sector,
        note=note,
    )


def _cell_grid(shape: tuple[int, int]) -> tuple[np.ndarray, np.ndarray]:
    xs = np.arange(shape[0], dtype=np.float64)[:, None]
    zs = np.arange(shape[1], dtype=np.float64)[None, :]
    return xs, zs


# ----------------------------------------------------------------------- plots


def resolve_program(
    terrain: Terrain,
    program: SettlementProgram,
    *,
    occupancy: Occupancy | None = None,
    standing: dict[str, Placement] | None = None,
) -> Resolution:
    """Resolve a whole program against real ground.

    ``occupancy`` lets a composition extend a settlement that already exists:
    the reservations of everything standing go in, and nothing already there
    moves. That is the same incremental path the solver takes for a hand-added
    building, and it is why a settlement can grow without being re-planned.

    ``standing`` are those existing buildings by key, so a relation can name
    one. "The new warehouse next to the old mill" is what extending a
    settlement means; without this the reference would resolve to nothing and
    the new building would drift back to its zone as if the mill were not
    there. They seed the lookup but never enter ``placements`` -- nothing here
    placed them.
    """
    reserved = occupancy if occupancy is not None else Occupancy.empty(terrain.shape)
    if reserved.shape != terrain.shape:
        raise ValueError(f"occupancy {reserved.shape} does not match terrain {terrain.shape}")

    result = Resolution(occupancy=reserved)
    result.zones = resolve_zones(terrain, program.zones)
    result.notes.extend(zone.note for zone in result.zones.values() if zone.note)

    by_key = {plot.key: plot for plot in program.plots}
    placed: dict[str, Placement] = dict(standing or {})
    for key in _plot_order(program.plots):
        wish = by_key[key]
        result.order.append(key)
        if wish.zone:
            result.zone_of[key] = wish.zone

        anchor, missing = _anchor_for(terrain, wish, result.zones, placed)
        result.anchors[key] = anchor
        for name in missing:
            result.notes.append(
                f"{key}: {name!r} has no place, so it could not be used to position this one"
            )
        avoid = tuple(placed[name].centre for name in wish.away_from if name in placed)
        result.avoided[key] = avoid
        skipped = [name for name in wish.away_from if name not in placed]
        if skipped:
            result.notes.append(
                f"{key}: away_from {', '.join(skipped)} was not applied"
                " -- those are placed after it"
            )

        outcome = place_plots(
            terrain,
            [
                PlotRequest(
                    key=wish.key,
                    size=wish.size,
                    grade_y=wish.grade_y,
                    anchor=anchor,
                    clearance=wish.clearance,
                    priority=wish.priority,
                    labels=wish.labels,
                    avoid=avoid,
                )
            ],
            occupancy=reserved,
        )
        if outcome.placements:
            placement = outcome.placements[0]
            placed[key] = placement
            result.placements.append(placement)
        else:
            result.rejected.extend(outcome.rejected or [Rejection(key=key, reason="no position found")])
    return result


def _plot_order(plots: tuple[PlotWish, ...]) -> list[str]:
    """Placement order: after everything a plot refers to, then by priority.

    ``near`` and ``between`` are hard edges -- an anchor cannot be derived from
    a building that has no place yet, and the schema has already refused a
    cycle in them. ``away_from`` is a soft preference on the same order: among
    plots that are ready, one whose avoided neighbours are all standing goes
    first, so "downwind of the tannery" usually works out without being able to
    deadlock. Everything else is priority, then declaration order, so the
    result is reproducible from the program alone.
    """
    by_key = {plot.key: plot for plot in plots}
    index_of = {plot.key: index for index, plot in enumerate(plots)}
    waiting = {
        plot.key: {
            name
            for name in tuple(plot.near) + tuple(plot.between or ())
            if name in by_key and name != plot.key
        }
        for plot in plots
    }

    order: list[str] = []
    placed: set[str] = set()
    while len(order) < len(plots):
        ready = [key for key in by_key if key not in placed and not waiting[key] - placed]
        if not ready:
            # Unreachable while validation refuses cycles, but a resolver that
            # silently dropped buildings would be worse than one that placed
            # them in a slightly odd order.
            ready = [key for key in by_key if key not in placed]
        ready.sort(
            key=lambda key: (
                # Prefer a plot whose avoided neighbours already exist, so the
                # repulsion has something to push against.
                0 if all(name in placed for name in by_key[key].away_from) else 1,
                -by_key[key].priority,
                index_of[key],
            )
        )
        chosen = ready[0]
        order.append(chosen)
        placed.add(chosen)
    return order


def _anchor_for(
    terrain: Terrain,
    wish: PlotWish,
    zones: dict[str, ResolvedZone],
    placed: dict[str, Placement],
) -> tuple[tuple[int, int], list[str]]:
    """Where this plot would like to be, and which references were unusable.

    Strongest relation wins, and the order is part of the contract rather than
    an accident: ``between`` names two buildings and a line between them,
    ``near`` names a neighbour, ``zone`` names a district. A plot that says all
    three has said the first one.
    """
    missing: list[str] = []

    if wish.between:
        first, second = wish.between
        ends = [placed[name].centre for name in (first, second) if name in placed]
        missing.extend(name for name in (first, second) if name not in placed)
        if len(ends) == 2:
            return (
                (ends[0][0] + ends[1][0]) // 2,
                (ends[0][1] + ends[1][1]) // 2,
            ), missing
        if len(ends) == 1:
            return ends[0], missing

    if wish.near:
        centres = [placed[name].centre for name in wish.near if name in placed]
        missing.extend(name for name in wish.near if name not in placed)
        if centres:
            # The mean of the neighbours, not a point beside them: the solver
            # already refuses overlap and takes the nearest free spot, so
            # aiming at the neighbour and being pushed out is both simpler and
            # tighter than guessing an offset that the clearance then fights.
            return (
                sum(centre[0] for centre in centres) // len(centres),
                sum(centre[1] for centre in centres) // len(centres),
            ), missing

    if wish.zone and wish.zone in zones:
        return zones[wish.zone].anchor, missing

    centre_cell = (terrain.shape[0] // 2, terrain.shape[1] // 2)
    return terrain.to_world(centre_cell), missing


__all__ = [
    "FEATURE_WEIGHT",
    "NEAR_WEIGHT",
    "SECTOR_WEIGHT",
    "Resolution",
    "ResolvedZone",
    "resolve_program",
    "resolve_zones",
]
