"""Fit plots onto real ground, deterministically and without an LLM.

This is the half of city planning that language models are bad at. An LLM can
decide that the smithy belongs near the market and that the district is
timber-and-thatch; it cannot hold a hundred rectangles, a hillside and a road
network in its head and keep them all consistent. So it does not have to: it
emits :class:`PlotRequest` objects in abstract terms -- a size, roughly where,
what it wants to be near -- and this module resolves them against the
heightmap.

The solver is greedy and ordered, not optimal. That is deliberate: a planner
that runs unbounded and extends an existing settlement must place a new plot
without moving the ones already built, which rules out any global optimisation
that could reshuffle. Placing in priority order and reserving as it goes is
exactly the behaviour an incremental planner needs, and it makes the result
reproducible from the request list alone.
"""
from __future__ import annotations

from dataclasses import dataclass, field, replace

import numpy as np

from settlement_planner.site import FoundationProfile, Occupancy, Terrain, UNKNOWN_SURFACE

#: Free blocks kept round a building that names no gap of its own. Five, not
#: the three of before: the stock road is three wide with a kerb each side,
#: and between two buildings three apart its kerb lay on a footprint (the town
#: hall of the settlement run of 2026-11-29, refused over one kerb stone on its
#: retry). Three also read as houses crowding each other.
DEFAULT_CLEARANCE = 5


# First-stage foundation policy. These are intentionally conservative limits
# for the deterministic Terraformer: it performs explicit cut/fill, but does
# not accept arbitrarily deep embankments or landscape-scale excavation as a
# side effect of placing one building.
FOUNDATION_CUT_WEIGHT = 1.0
FOUNDATION_FILL_WEIGHT = 1.5
FOUNDATION_SEAM_DEPTH = 4
MAX_EARTHWORK_PER_BLOCK = 8.0
MAX_FILL_DEPTH = 12
MAX_DEEP_CUT_FRACTION = 0.35
MAX_DEEP_FILL_FRACTION = 0.35


@dataclass(frozen=True)
class PlotRequest:
    """One building the planner wants placed.

    ``size`` is the build box in voxels. ``anchor`` is where the planner would
    like it in world coordinates -- a district centre, a spot beside the market
    -- and is a preference, not a constraint: the solver takes the closest
    position that works. Without an anchor the plot lands wherever the ground
    is best, which is what a "fill the remaining space" pass wants.

    Normal roughness is a preference, not a veto. The deterministic foundation
    stage cuts, fills and grades ordinary dry building sites; specialized 3D
    contacts such as bridges stay on the learned seam path. Profiles beyond
    the first-stage earthwork limits are refused rather than causing an
    unexpectedly huge excavation.
    """

    key: str
    size: tuple[int, int, int]
    #: Local Y of the main walkable floor. Placement still records ``origin``
    #: at the free block above terrain for backwards-compatible map geometry;
    #: the build box uses ``ground - grade_y`` later.
    grade_y: int = 1
    anchor: tuple[int, int] | None = None
    #: Free ground kept around the plot, so buildings do not grow together and
    #: a road has somewhere to run.
    clearance: int = DEFAULT_CLEARANCE
    #: Blocks of drift away from the anchor accepted to avoid one weighted
    #: cut/fill block per footprint column. 0 takes the anchor whenever its
    #: foundation is safe; large values hunt for a cheaper plane. Normalizing
    #: by area keeps the meaning stable for a 10x10 and a 200x200 building.
    flatness_pull: float = 2.0
    #: Same currency, for a footprint that is entirely liquid. Building over
    #: water is legitimate -- on stilts, a pier, a mill -- just rarely the
    #: first choice.
    water_pull: float = 24.0
    #: Absolute refusal, in blocks of relief. ``None`` means never refuse on
    #: terrain, which is the default: a cliff-face plot is a bad plot, not an
    #: impossible one, and the cost above already avoids it wherever it can.
    max_relief: int | None = None
    #: Higher goes first, so a market square is not pushed off its spot by a
    #: shed that happened to be earlier in the list.
    priority: int = 0
    #: Free-form, carried through to the generation request.
    labels: tuple[str, ...] = ()
    #: World ``(x, z)`` points to keep away from -- the tannery a house wants
    #: to be downwind of. An anchor says where to go and cannot say where not
    #: to, so this is a separate term rather than a nudged anchor: nudging
    #: would move the plot even when nothing was in the way.
    avoid: tuple[tuple[int, int], ...] = ()
    #: Blocks of drift accepted per block of shortfall inside ``avoid_radius``,
    #: the same currency as every other weight here.
    avoid_pull: float = 1.0
    #: How close counts as too close. Beyond it the term is exactly zero, so a
    #: plot on the far side of a settlement pays nothing for the relation.
    avoid_radius: int = 24

    @property
    def footprint(self) -> tuple[int, int]:
        return (int(self.size[0]), int(self.size[2]))


@dataclass(frozen=True)
class TerrainFit:
    """What the ground under a placement actually does.

    This records the accepted foundation profile after the safety gate. The
    deterministic path uses it to size its transition and realize the chosen
    plane; specialized model-seam paths also include it in the draft prompt.
    The measurement exists before capture, while the exact capture remains the
    authority for which 3D blocks may actually be changed.
    """

    ground: int
    lowest: int
    relief: int
    water_fraction: float
    cut_volume: int = 0
    fill_volume: int = 0
    earthwork_per_block: float = 0.0
    max_cut_depth: int = 0
    max_fill_depth: int = 0
    deep_cut_fraction: float = 0.0
    deep_fill_fraction: float = 0.0

    @classmethod
    def from_foundation(
        cls,
        foundation: FoundationProfile,
        cell: tuple[int, int],
        *,
        area: int,
        water_fraction: float,
    ) -> "TerrainFit":
        ground = int(foundation.ground[cell])
        max_cut = int(foundation.max_cut_depth[cell])
        max_fill = int(foundation.max_fill_depth[cell])
        weighted = float(
            foundation.weighted_earthwork(
                cut_weight=FOUNDATION_CUT_WEIGHT,
                fill_weight=FOUNDATION_FILL_WEIGHT,
            )[cell]
        )
        return cls(
            ground=ground,
            lowest=ground - max_fill,
            relief=max_cut + max_fill,
            water_fraction=float(water_fraction),
            cut_volume=int(foundation.cut_volume[cell]),
            fill_volume=int(foundation.fill_volume[cell]),
            earthwork_per_block=weighted / float(area),
            max_cut_depth=max_cut,
            max_fill_depth=max_fill,
            deep_cut_fraction=float(foundation.deep_cut_fraction[cell]),
            deep_fill_fraction=float(foundation.deep_fill_fraction[cell]),
        )

    @property
    def highest(self) -> int:
        return self.ground + self.max_cut_depth

    @property
    def descriptor(self) -> str:
        """A short label for the site, for prompts and logs."""
        if self.water_fraction >= 0.6:
            return "over water"
        if self.relief >= 8:
            return "on steep ground"
        if self.relief >= 3:
            return "on a slope"
        if self.water_fraction > 0.0:
            return "at the waterline"
        return "on level ground"


@dataclass(frozen=True)
class Placement:
    """A plot resolved to a concrete build box in world coordinates."""

    key: str
    origin: tuple[int, int, int]
    size: tuple[int, int, int]
    ground: int
    labels: tuple[str, ...] = ()
    fit: TerrainFit | None = None

    @property
    def footprint(self) -> tuple[int, int]:
        return (int(self.size[0]), int(self.size[2]))

    @property
    def centre(self) -> tuple[int, int]:
        return (
            self.origin[0] + int(self.size[0]) // 2,
            self.origin[2] + int(self.size[2]) // 2,
        )


@dataclass(frozen=True)
class Rejection:
    """A plot that did not fit, and why -- so the planner can react."""

    key: str
    reason: str


@dataclass
class PlacementResult:
    placements: list[Placement] = field(default_factory=list)
    rejected: list[Rejection] = field(default_factory=list)
    occupancy: Occupancy | None = None

    @property
    def placed_keys(self) -> set[str]:
        return {placement.key for placement in self.placements}

    def summary(self) -> str:
        parts = [f"{len(self.placements)} placed"]
        if self.rejected:
            parts.append(f"{len(self.rejected)} rejected ({self.rejected[0].reason})")
        return ", ".join(parts)


def place_plots(
    terrain: Terrain,
    requests: list[PlotRequest],
    *,
    occupancy: Occupancy | None = None,
) -> PlacementResult:
    """Resolve every request against the terrain, highest priority first.

    Reserving after each placement is what makes this usable for an
    open-ended planner: the result of placing A then B is the same whether
    they arrive together or in two runs a week apart, as long as A's
    reservation is loaded.
    """
    reserved = occupancy if occupancy is not None else Occupancy.empty(terrain.shape)
    if reserved.shape != terrain.shape:
        raise ValueError(f"occupancy {reserved.shape} does not match terrain {terrain.shape}")

    result = PlacementResult(occupancy=reserved)
    foundations: dict[tuple[int, int], FoundationProfile] = {}
    # Stable within a priority: the request order is the planner's own
    # tiebreak, and reproducibility matters more than cleverness here.
    ordered = sorted(enumerate(requests), key=lambda item: (-item[1].priority, item[0]))
    for _, request in ordered:
        placement, reason = _place_one(terrain, request, reserved, foundations)
        if placement is None:
            result.rejected.append(Rejection(key=request.key, reason=reason))
            continue
        result.placements.append(placement)
        reserved.reserve(
            request.key,
            terrain.to_grid((placement.origin[0], placement.origin[2])),
            request.footprint,
            margin=request.clearance,
        )
    return result


def _place_one(
    terrain: Terrain,
    request: PlotRequest,
    reserved: Occupancy,
    foundations: dict[tuple[int, int], FoundationProfile],
) -> tuple[Placement | None, str]:
    footprint = request.footprint
    if footprint[0] > terrain.shape[0] or footprint[1] > terrain.shape[1]:
        return None, "footprint larger than the surveyed region"

    # Unsurveyed and occupied ground is impossible. Normal slope, water and
    # broken ground are costs; terrain beyond the conservative first-stage
    # earthwork envelope remains withheld.
    candidates = terrain.surveyed(footprint)
    if not candidates.any():
        return None, "region not surveyed (fly through it once)"
    if request.max_relief is not None:
        candidates = candidates & (terrain.relief(footprint) <= int(request.max_relief))
        if not candidates.any():
            return None, f"no ground within max_relief={request.max_relief}"
    candidates = candidates & reserved.free_for(footprint)
    if not candidates.any():
        return None, "no free ground left"
    # Ground something already stands on is as impossible as occupied ground:
    # the terraformer protects it, so a plot solved onto it only fails later,
    # with its neighbours built and its road laid. Here it just lands beside it.
    candidates = candidates & terrain.natural_ground(footprint)
    if not candidates.any():
        return None, "no free ground without something built on it"

    foundation = foundations.get(footprint)
    if foundation is None:
        foundation = foundation_profile(terrain, footprint)
        foundations[footprint] = foundation
    candidates = candidates & foundation_candidates(
        foundation, footprint=footprint, building_height=int(request.size[1])
    )
    if not candidates.any():
        return None, "no free surveyed ground within foundation earthwork limits"

    cost = _cost(terrain, request, footprint, candidates, foundation)
    flat = np.flatnonzero(candidates.reshape(-1))
    best = flat[np.argmin(cost.reshape(-1)[flat])]
    cell = (int(best // candidates.shape[1]), int(best % candidates.shape[1]))

    water_fraction = float(terrain.water_fraction(footprint)[cell])
    fit = TerrainFit.from_foundation(
        foundation,
        cell,
        area=footprint[0] * footprint[1],
        water_fraction=water_fraction,
    )
    ground = fit.ground
    world_x, world_z = terrain.to_world(cell)
    return (
        Placement(
            key=request.key,
            # The build starts on the selected horizontal foundation plane.
            # High columns are cut into the target instead of lifting all low
            # columns into the air.
            origin=(world_x, ground + 1, world_z),
            size=tuple(int(value) for value in request.size),
            ground=ground,
            labels=request.labels,
            fit=fit,
        ),
        "",
    )


def _cost(
    terrain: Terrain,
    request: PlotRequest,
    footprint: tuple[int, int],
    candidates: np.ndarray,
    foundation: FoundationProfile,
) -> np.ndarray:
    """Lower is better, measured in blocks of drift from the anchor.

    Putting every term in one unit is what makes the weights meaningful:
    ``flatness_pull=2`` says "one weighted cut/fill block per footprint column
    is worth two blocks of walking", and a reader can decide whether they
    agree. A plot that lands
    twenty blocks from where the planner wanted it because the ground there
    was one block flatter has followed the letter of the request and broken
    its intent -- the weights are what keep that from happening.
    """
    if request.anchor is None:
        # No preference: settle toward the region's middle so an unanchored
        # pass does not string everything along one edge.
        anchor_cell = ((candidates.shape[0] - 1) / 2.0, (candidates.shape[1] - 1) / 2.0)
    else:
        anchor_x, anchor_z = terrain.to_grid(request.anchor)
        # The anchor names where the plot's CENTRE should be, which is what a
        # planner means by "at the market"; convert to a minimum corner.
        anchor_cell = (anchor_x - footprint[0] / 2.0, anchor_z - footprint[1] / 2.0)

    xs = np.arange(candidates.shape[0], dtype=np.float64)[:, None]
    zs = np.arange(candidates.shape[1], dtype=np.float64)[None, :]
    distance = np.hypot(xs - anchor_cell[0], zs - anchor_cell[1])
    area = float(footprint[0] * footprint[1])
    earthwork_per_block = foundation.weighted_earthwork(
        cut_weight=FOUNDATION_CUT_WEIGHT,
        fill_weight=FOUNDATION_FILL_WEIGHT,
    ) / area
    cost = (
        distance
        + float(request.flatness_pull) * earthwork_per_block
        + float(request.water_pull) * terrain.water_fraction(footprint)
    )
    for point in request.avoid:
        # Measured centre to centre, like the anchor, so "away from" and
        # "near" are the same distance read in opposite directions.
        avoid_x, avoid_z = terrain.to_grid(point)
        gap = np.hypot(
            xs + footprint[0] / 2.0 - avoid_x, zs + footprint[1] / 2.0 - avoid_z
        )
        cost = cost + float(request.avoid_pull) * np.maximum(
            0.0, float(request.avoid_radius) - gap
        )
    return cost


def foundation_candidates(
    foundation: FoundationProfile,
    *,
    footprint: tuple[int, int],
    building_height: int,
) -> np.ndarray:
    """Where the first deterministic Terraformer can safely use one plane.

    Normal cut/fill remains a cost. These limits catch very deep fill, broad
    deep cut/fill, excessive normalized earthwork, or a peak extending beyond
    the captured building volume. More ambitious retaining walls, piles and
    cliff excavation remain future policies rather than implicit mutations.
    """
    area = float(int(footprint[0]) * int(footprint[1]))
    earthwork_per_block = foundation.weighted_earthwork(
        cut_weight=FOUNDATION_CUT_WEIGHT,
        fill_weight=FOUNDATION_FILL_WEIGHT,
    ) / area
    max_cut_depth = max(12, int(building_height) + FOUNDATION_SEAM_DEPTH)
    return (
        (foundation.ground != UNKNOWN_SURFACE)
        & (earthwork_per_block <= MAX_EARTHWORK_PER_BLOCK)
        & (foundation.max_cut_depth <= max_cut_depth)
        & (foundation.max_fill_depth <= MAX_FILL_DEPTH)
        & (foundation.deep_cut_fraction <= MAX_DEEP_CUT_FRACTION)
        & (foundation.deep_fill_fraction <= MAX_DEEP_FILL_FRACTION)
    )


def foundation_profile(
    terrain: Terrain, footprint: tuple[int, int]
) -> FoundationProfile:
    """Apply the shared first-stage foundation policy to one footprint."""
    return terrain.foundation(
        footprint,
        cut_weight=FOUNDATION_CUT_WEIGHT,
        fill_weight=FOUNDATION_FILL_WEIGHT,
        seam_depth=FOUNDATION_SEAM_DEPTH,
    )


def recommended_blend_margin(
    size: tuple[int, int, int],
    fit: TerrainFit | None,
    *,
    maximum: int = 8,
) -> int:
    """Choose a deterministic per-plot world-contact seam depth.

    ``maximum`` is the plan-level safety/cost cap.  The footprint controls the
    baseline -- a 200-block facade needs a wider transition than a cottage --
    while the accepted foundation profile can raise it when the selected
    plane cuts into or fills below a slope.  Flat small plots therefore spend
    only one or two blocks on the seam; large or steep plots can use six to
    eight without making every request pay that volume.
    """
    cap = max(0, min(16, int(maximum)))
    if cap == 0:
        return 0

    longest = max(int(size[0]), int(size[2]))
    thresholds = (16, 32, 48, 64, 96, 128, 192)
    footprint_depth = 1 + sum(longest > threshold for threshold in thresholds)

    terrain_depth = 1
    if fit is not None:
        deepest = max(int(fit.max_cut_depth), int(fit.max_fill_depth))
        # Two blocks of vertical correction per seam block is a useful first
        # stage: enough room for stairs/retaining transitions without making a
        # single noisy terrain column dictate the whole apply box.
        terrain_depth = max(
            1,
            (deepest + 1) // 2,
            (int(fit.relief) + 2) // 3,
        )
    return min(cap, max(footprint_depth, terrain_depth))


def road_graph(placements: list[Placement]) -> list[tuple[str, str]]:
    """Minimum spanning tree over plot centres: which plots a road connects.

    A spanning tree, not a grid: it is the shortest network that leaves no
    building unreachable, and it follows wherever the placement solver put
    things instead of imposing a raster on them. Rasterizing these edges into
    actual paths is a later stage's job -- this only decides the topology.
    """
    if len(placements) < 2:
        return []
    remaining = list(range(1, len(placements)))
    connected = [0]
    edges: list[tuple[str, str]] = []
    while remaining:
        best = None
        for inside in connected:
            for outside in remaining:
                distance = _centre_distance(placements[inside], placements[outside])
                # Stable tiebreak on the index pair, so equal distances -- very
                # common on a grid-ish layout -- do not depend on set order.
                candidate = (distance, inside, outside)
                if best is None or candidate < best:
                    best = candidate
        _, inside, outside = best
        edges.append((placements[inside].key, placements[outside].key))
        connected.append(outside)
        remaining.remove(outside)
    return edges


def _centre_distance(first: Placement, second: Placement) -> float:
    ax, az = first.centre
    bx, bz = second.centre
    return float(np.hypot(ax - bx, az - bz))


def with_margin(placement: Placement, margin: int) -> Placement:
    """Grow a build box on all sides -- the apply box around a draft box."""
    return replace(
        placement,
        origin=(
            placement.origin[0] - margin,
            placement.origin[1] - margin,
            placement.origin[2] - margin,
        ),
        size=(
            placement.size[0] + 2 * margin,
            placement.size[1] + 2 * margin,
            placement.size[2] + 2 * margin,
        ),
    )


__all__ = [
    "DEFAULT_CLEARANCE",
    "Placement",
    "TerrainFit",
    "foundation_candidates",
    "foundation_profile",
    "recommended_blend_margin",
    "PlacementResult",
    "PlotRequest",
    "Rejection",
    "place_plots",
    "road_graph",
    "with_margin",
]
