"""Deterministic terrain preparation for placed buildings.

The planner answers the two-dimensional question -- which surface height each
column should have -- while the compositor answers the three-dimensional one:
which captured blocks have to be removed or added to realise it.  Keeping the
two separate makes placement previews cheap and keeps every world mutation
grounded in the authoritative capture taken immediately before the build.
"""
from __future__ import annotations

from collections import deque
from dataclasses import dataclass
from typing import Iterable, Mapping

import numpy as np

from building_inference.schematic import read_sponge_schematic, write_sponge_schematic
from settlement_planner.site import Terrain, UNKNOWN_SURFACE

AIR = "minecraft:air"
WATER = "minecraft:water[level=0]"
DEFAULT_MAX_SCHEMATIC_BYTES = 64 * 1_024 * 1_024


class TerraformError(ValueError):
    """A site cannot safely be transformed from the available information."""


class TerraformBoundaryError(TerraformError):
    """A removable natural component continues beyond the exact capture."""


@dataclass(frozen=True, slots=True)
class TerraformPolicy:
    """Stable, model-independent limits of the first terraforming stage."""

    transition: int = 8
    cleanup_halo: int = 6
    tree_capture_halo: int = 8
    subsurface_depth: int = 4
    canopy_clearance: int = 48
    smoothing_passes: int = 8
    survey_tolerance: int = 1
    #: Footprint water fraction at or above which the site is a build *on*
    #: the water rather than beside it. Below it the wet columns under the
    #: foundation are graded like any other ground -- a puddle under a house
    #: is drained, not built around. At or above it the water stays and the
    #: draft carries the piles. The orchestrator passes its own
    #: ``OVER_WATER_FRACTION`` so the terrain stage and the brief handed to
    #: the draft stage cannot disagree about what the site is.
    over_water_fraction: float = 0.6

    def __post_init__(self) -> None:
        if self.transition < 1:
            raise ValueError("transition must be at least one block")
        if self.cleanup_halo < 0 or self.tree_capture_halo < 0 or self.subsurface_depth < 1:
            raise ValueError(
                "cleanup_halo and tree_capture_halo must be non-negative and "
                "subsurface_depth positive"
            )
        if self.canopy_clearance < 0 or self.smoothing_passes < 0:
            raise ValueError("canopy_clearance and smoothing_passes must be non-negative")
        if self.survey_tolerance < 0:
            raise ValueError("survey_tolerance must be non-negative")
        if not 0.0 <= self.over_water_fraction <= 1.0:
            raise ValueError("over_water_fraction must be between zero and one")


@dataclass(frozen=True, slots=True)
class TerraformPlan:
    """A target surface over one rectangular world-coordinate envelope."""

    origin: tuple[int, int]
    original: np.ndarray
    target: np.ndarray
    influence: np.ndarray
    footprint_mask: np.ndarray
    cleanup_mask: np.ndarray
    plane_y: int
    draft_box: tuple[tuple[int, int, int], tuple[int, int, int]]
    min_y: int
    max_y: int
    transition: int

    def __post_init__(self) -> None:
        shape = self.original.shape
        if self.original.ndim != 2 or any(
            value.shape != shape
            for value in (self.target, self.influence, self.footprint_mask, self.cleanup_mask)
        ):
            raise ValueError("terraform arrays must be two-dimensional and have one shape")
        if self.min_y > self.max_y:
            raise ValueError("terraform vertical envelope is empty")

    @property
    def shape(self) -> tuple[int, int]:
        return (int(self.original.shape[0]), int(self.original.shape[1]))

    @property
    def apply_box(self) -> tuple[tuple[int, int, int], tuple[int, int, int]]:
        return (
            (self.origin[0], self.min_y, self.origin[1]),
            (
                self.origin[0] + self.shape[0] - 1,
                self.max_y,
                self.origin[1] + self.shape[1] - 1,
            ),
        )

    @property
    def changed_columns(self) -> int:
        return int(np.count_nonzero(self.original != self.target))

    @property
    def cut_volume(self) -> int:
        return int(np.maximum(self.original - self.target, 0).sum())

    @property
    def fill_volume(self) -> int:
        return int(np.maximum(self.target - self.original, 0).sum())

    def describe(self) -> str:
        return (
            f"terraform: {self.changed_columns} columns, "
            f"{self.cut_volume} cut, {self.fill_volume} fill"
        )


@dataclass(frozen=True, slots=True)
class TerraformStats:
    cut_blocks: int
    fill_blocks: int
    vegetation_blocks: int
    changed_blocks: int

    def describe(self) -> str:
        return (
            f"terraform: {self.cut_blocks} cut, {self.fill_blocks} fill, "
            f"{self.vegetation_blocks} vegetation blocks"
        )


#: ct35: what an agent's body builds a tower or a bridge of on its way and may leave behind
#: (the agent repository's src/body/nav.ts: dirt, then cobblestone; netherrack in the Nether).
HELPER_BLOCKS = frozenset(
    {"minecraft:dirt", "minecraft:cobblestone", "minecraft:cobbled_deepslate", "minecraft:netherrack"}
)

#: ct34: in a ground reading, a column whose ground is not terrain (something stands on it) or not in the box.
NO_GROUND = -(2**31)


@dataclass(frozen=True, slots=True)
class TerraformResult:
    schematic: bytes
    stats: TerraformStats
    #: ct34: the ground of every column of the plan after the earthwork, for the survey to follow
    #: (:data:`NO_GROUND` where the top is no terrain). None where it was not worked out.
    ground: np.ndarray | None = None


def plan_terraform(
    terrain: Terrain,
    draft_box: tuple[tuple[int, int, int], tuple[int, int, int]],
    *,
    plane_y: int,
    policy: TerraformPolicy | None = None,
    levels: Mapping[tuple[int, int], int] | None = None,
) -> TerraformPlan:
    """Plan a level footprint with a smooth return to the surveyed surface.

    ``levels`` (ct50) names the height of ground that is somebody else's and
    stays as it is: world columns of a neighbour's floor or a lane, with the
    height they have or will have by their plan. The grade heads for that
    height where it comes near such a column, so the strip between two sites
    runs from one floor to the other instead of ending in a step at the
    neighbour's edge. Only for columns this site does not reshape anyway (not
    editable in ``terrain``); the columns themselves stay untouched.
    """
    policy = policy or TerraformPolicy()
    low, high = draft_box
    if any(low[axis] > high[axis] for axis in range(3)):
        raise TerraformError("draft box is empty")

    footprint_low = (int(low[0]), int(low[2]))
    footprint_high = (int(high[0]), int(high[2]))
    envelope_low, envelope_size = required_terrain_region(draft_box, policy=policy)
    envelope_high = (
        envelope_low[0] + envelope_size[0] - 1,
        envelope_low[1] + envelope_size[1] - 1,
    )
    grid_low = terrain.to_grid(envelope_low)
    grid_high = terrain.to_grid(envelope_high)
    if (
        grid_low[0] < 0
        or grid_low[1] < 0
        or grid_high[0] >= terrain.shape[0]
        or grid_high[1] >= terrain.shape[1]
    ):
        raise TerraformError(
            "terraform transition leaves the surveyed region; enlarge or resurvey the site"
        )

    original = np.asarray(
        terrain.surface[
            grid_low[0] : grid_high[0] + 1,
            grid_low[1] : grid_high[1] + 1,
        ],
        dtype=np.int64,
    ).copy()
    water = np.asarray(
        terrain.water[
            grid_low[0] : grid_high[0] + 1,
            grid_low[1] : grid_high[1] + 1,
        ],
        dtype=bool,
    )
    if np.any(original == UNKNOWN_SURFACE):
        raise TerraformError("terraform envelope contains unsurveyed columns")

    local_x0 = footprint_low[0] - envelope_low[0]
    local_z0 = footprint_low[1] - envelope_low[1]
    local_x1 = footprint_high[0] - envelope_low[0]
    local_z1 = footprint_high[1] - envelope_low[1]
    xs = np.arange(original.shape[0], dtype=np.int64)[:, None]
    zs = np.arange(original.shape[1], dtype=np.int64)[None, :]
    dx = np.maximum(np.maximum(local_x0 - xs, 0), xs - local_x1)
    dz = np.maximum(np.maximum(local_z0 - zs, 0), zs - local_z1)
    distance = np.sqrt(dx.astype(np.float64) ** 2 + dz.astype(np.float64) ** 2)
    footprint = (dx == 0) & (dz == 0)
    wet_fraction = float(np.count_nonzero(water & footprint)) / float(
        np.count_nonzero(footprint)
    )
    on_water = wet_fraction >= policy.over_water_fraction
    if np.any(water & footprint & (original > int(plane_y))):
        raise TerraformError("selected foundation plane lies below a wet column's bed")

    # Cubic smoothstep gives a flat tangent at both the foundation and the
    # untouched outer terrain.  That is the visual difference between a ramp
    # pasted onto a hill and a grade that belongs to it.
    t = np.clip(1.0 - distance / float(policy.transition + 1), 0.0, 1.0)
    influence = t * t * (3.0 - 2.0 * t)
    influence[footprint] = 1.0
    blended = influence * float(plane_y) + (1.0 - influence) * original.astype(np.float64)

    # ct50: where the ring comes near ground that is a neighbour's, it heads for that ground's height.
    anchored, anchor_height = _anchors(terrain, levels, envelope_low, original, footprint, grid_low, grid_high)
    if anchored.any():
        _lean_on_neighbours(blended, anchored, anchor_height, influence, distance, footprint, int(plane_y), policy.transition)

    transition_cells = (influence > 0.0) & ~footprint
    for _ in range(policy.smoothing_passes):
        neighbours = _neighbour_average(blended)
        # Smoothing is strongest halfway through the transition and vanishes
        # at its fixed endpoints. Original terrain therefore remains exact at
        # the capture edge and the building remains exactly level.
        strength = 0.35 * (4.0 * influence * (1.0 - influence))
        blended[transition_cells] = (
            (1.0 - strength[transition_cells]) * blended[transition_cells]
            + strength[transition_cells] * neighbours[transition_cells]
        )
        blended[footprint] = float(plane_y)
        blended[influence == 0.0] = original[influence == 0.0]
        blended[anchored] = anchor_height[anchored]

    target = np.rint(blended).astype(np.int64)
    target[footprint] = int(plane_y)
    target[influence == 0.0] = original[influence == 0.0]
    # Water outside the footprint is context and stays put either way:
    # grading a pond bottom without modelling its shoreline would be a
    # surprising side effect. Inside the footprint it depends on what is being
    # built. A puddle or a wet corner under a house is ground the foundation
    # wants, so it is graded and the compositor fills it. A building that
    # stands *on* the water is the opposite case -- filling it would answer "a
    # warehouse over the harbour" with a dirt causeway -- so its water stays
    # and the draft carries the piles, stilts or deck down to the bed, exactly
    # as the over-water brief tells it to.
    keep = water & ~footprint if not on_water else water
    # Ground the survey found built on (a road, a neighbour's floor) is not this site's to
    # grade either. Planning its column unchanged is what lets the grade end at it instead
    # of the compositor refusing the whole site over one kerb in the transition ring.
    if terrain.editable is not None:
        natural = np.asarray(
            terrain.editable[
                grid_low[0] : grid_high[0] + 1,
                grid_low[1] : grid_high[1] + 1,
            ],
            dtype=bool,
        )
        keep = keep | (~natural & ~footprint)
    target[keep] = original[keep]

    changed = target != original
    cleanup = changed | (distance <= float(policy.cleanup_halo))
    minimum_surface = int(np.minimum(original, target).min())
    maximum_surface = int(original.max())
    return TerraformPlan(
        origin=envelope_low,
        original=original,
        target=target,
        influence=influence,
        footprint_mask=footprint,
        cleanup_mask=cleanup,
        plane_y=int(plane_y),
        draft_box=draft_box,
        # A graded draft may deliberately extend farther down than the normal
        # earthwork inspection depth (cellar, crypt, service tunnel). The
        # exact apply/capture box must contain that geometry in full.
        min_y=min(int(low[1]), minimum_surface - policy.subsurface_depth),
        max_y=max(int(high[1]), maximum_surface + policy.canopy_clearance),
        transition=policy.transition,
    )


def _anchors(
    terrain: Terrain,
    levels: Mapping[tuple[int, int], int] | None,
    envelope_low: tuple[int, int],
    original: np.ndarray,
    footprint: np.ndarray,
    grid_low: tuple[int, int],
    grid_high: tuple[int, int],
) -> tuple[np.ndarray, np.ndarray]:
    """The columns of the envelope whose height is a neighbour's, and that height (ct50).

    A column named in ``levels`` that this site may not reshape and that is
    not under the building itself. A column the survey calls built on with no
    level named is no anchor: its surveyed height may be a roof's.
    """
    anchored = np.zeros(original.shape, dtype=bool)
    height = original.astype(np.float64)
    if not levels or terrain.editable is None:
        return anchored, height
    natural = np.asarray(
        terrain.editable[grid_low[0] : grid_high[0] + 1, grid_low[1] : grid_high[1] + 1], dtype=bool
    )
    for (x, z), level in levels.items():
        ix, iz = int(x) - envelope_low[0], int(z) - envelope_low[1]
        if 0 <= ix < original.shape[0] and 0 <= iz < original.shape[1] and not natural[ix, iz] and not footprint[ix, iz]:
            anchored[ix, iz] = True
            height[ix, iz] = float(level)
    return anchored, height


def _lean_on_neighbours(
    blended: np.ndarray,
    anchored: np.ndarray,
    anchor_height: np.ndarray,
    influence: np.ndarray,
    distance: np.ndarray,
    footprint: np.ndarray,
    plane_y: int,
    transition: int,
) -> None:
    """Grade the strip between this site and a neighbour from one height to the other, in place (ct50).

    A column of the ring that lies between the building and a neighbour's
    ground (on the straight way from one to the other) takes the height on
    the line from this floor to the neighbour's, by its distance from each:
    three columns between two floors four apart are one, two and three above
    the lower. That height is the same whichever of the two sites works it
    out, on whatever ground the other left, so the strip does not depend on
    the order of the builds, and grading it a second time changes nothing.

    How much of that a column takes: all of it where the strip is no wider
    than this site's own transition, less where it is wider (none from twice
    the transition on: there each site grades its own side and the ground
    between is the ground), and none where the column is not between the two
    (beside the strip, or behind the neighbour): there it keeps this site's
    own surface, as before.
    """
    ring = (influence > 0.0) & ~footprint & ~anchored
    if not ring.any():
        return
    rx, rz = np.nonzero(ring)
    ax, az = np.nonzero(anchored)
    heights = anchor_height[ax, az]
    # How far each neighbour's column is from this building.
    off = distance[ax, az]
    span = float(transition + 1)
    for start in range(0, len(rx), 512):
        x, z = rx[start : start + 512], rz[start : start + 512]
        apart = np.hypot((x[:, None] - ax[None, :]).astype(np.float64), (z[:, None] - az[None, :]).astype(np.float64))
        nearest = apart.argmin(axis=1)
        near = apart[np.arange(len(x)), nearest]
        own = distance[x, z]
        strip = own + near
        between = np.clip(1.0 - (strip - off[nearest]) / 1.5, 0.0, 1.0)
        narrow = np.clip(2.0 - strip / span, 0.0, 1.0)
        line = (float(plane_y) * near + heights[nearest] * own) / strip
        blended[x, z] += between * narrow * (line - blended[x, z])
    blended[anchored] = anchor_height[anchored]


def required_terrain_region(
    draft_box: tuple[tuple[int, int, int], tuple[int, int, int]],
    *,
    policy: TerraformPolicy | None = None,
) -> tuple[tuple[int, int], tuple[int, int]]:
    """Return the 2D survey origin/size needed for one Terraform plan."""
    policy = policy or TerraformPolicy()
    low, high = draft_box
    if any(low[axis] > high[axis] for axis in range(3)):
        raise TerraformError("draft box is empty")
    # ``cleanup_halo`` chooses which nearby plants/trees belong to this site.
    # ``tree_capture_halo`` is read-only safety context around those seeds, so
    # a complete trunk and crown can be proven before anything is erased.
    radius = policy.transition + policy.cleanup_halo + policy.tree_capture_halo
    origin = (int(low[0]) - radius, int(low[2]) - radius)
    size = (
        int(high[0]) - int(low[0]) + 1 + 2 * radius,
        int(high[2]) - int(low[2]) + 1 + 2 * radius,
    )
    return origin, size


def compose_terraform(
    capture_schematic: bytes,
    draft_schematic: bytes,
    plan: TerraformPlan,
    *,
    survey_tolerance: int = 1,
    max_schematic_bytes: int = DEFAULT_MAX_SCHEMATIC_BYTES,
) -> TerraformResult:
    """Apply ``plan`` to a capture and overlay only the inner building draft."""
    world = _Volume.decode(capture_schematic, plan.apply_box[0], max_schematic_bytes)
    draft = _Volume.decode(draft_schematic, plan.apply_box[0], max_schematic_bytes)
    expected_size = _expected_capture_size(plan)
    if world.size != expected_size or draft.size != expected_size:
        raise TerraformError(
            f"exact capture and draft must both be {expected_size}, got {world.size} and {draft.size}"
        )
    if world.data_version != draft.data_version:
        raise TerraformError("capture and draft use different Minecraft data versions")

    before = world.blocks.copy()
    actual, surface_blocks, subsurface_blocks, vegetation_removed, foreign = _prepare_terraform_world(
        world, plan, survey_tolerance=survey_tolerance
    )
    cut_blocks, fill_blocks = _apply_earthwork(
        world, plan, actual, surface_blocks, subsurface_blocks, foreign
    )

    _overlay_box(world, draft, plan.draft_box)
    changed_blocks = int(np.count_nonzero(world.blocks != before))
    return TerraformResult(
        schematic=world.encode(),
        stats=TerraformStats(
            cut_blocks=cut_blocks,
            fill_blocks=fill_blocks,
            vegetation_blocks=vegetation_removed,
            changed_blocks=changed_blocks,
        ),
    )


def prepare_terraform_capture(
    capture_schematic: bytes,
    plan: TerraformPlan,
    *,
    survey_tolerance: int = 1,
    max_schematic_bytes: int = DEFAULT_MAX_SCHEMATIC_BYTES,
) -> TerraformResult:
    """Return the captured world after deterministic cleanup and earthwork.

    This is the context the building drafter must see. In particular, a draft
    box that extends below grade now contains the prepared soil/foundation
    plane rather than the stale pre-terraform hill. The final compositor still
    repeats the same operation against the original capture so terrain and
    building remain one atomic apply/undo record.
    """
    world = _Volume.decode(capture_schematic, plan.apply_box[0], max_schematic_bytes)
    expected_size = _expected_capture_size(plan)
    if world.size != expected_size:
        raise TerraformError(f"exact capture must be {expected_size}, got {world.size}")
    before = world.blocks.copy()
    actual, surface_blocks, subsurface_blocks, vegetation_removed, foreign = _prepare_terraform_world(
        world, plan, survey_tolerance=survey_tolerance
    )
    cut_blocks, fill_blocks = _apply_earthwork(
        world, plan, actual, surface_blocks, subsurface_blocks, foreign
    )
    return TerraformResult(
        schematic=world.encode(),
        stats=TerraformStats(
            cut_blocks=cut_blocks,
            fill_blocks=fill_blocks,
            vegetation_blocks=vegetation_removed,
            changed_blocks=int(np.count_nonzero(world.blocks != before)),
        ),
        ground=_terrain_ground(world, plan),
    )


def capture_ground(
    capture_schematic: bytes,
    plan: TerraformPlan,
    *,
    max_schematic_bytes: int = DEFAULT_MAX_SCHEMATIC_BYTES,
) -> np.ndarray:
    """The ground of every column of ``plan`` as an exact capture of its box has it (ct34).

    What the stale-survey check compares the survey with, as an array: the
    height of the top block of each column that is terrain, and
    :data:`NO_GROUND` for a column something stands on (a road, a wall: not
    this site's ground, and the survey's word stays) or with no ground in the
    box. A plan is solved again on it when the survey is found stale: the
    castle town of 2026-12-01 failed a building four times with "terrain
    changed at (527, -1059): survey y=75, capture y=70; resurvey and solve",
    where a neighbour's foundation, three blocks away, had cut the hill; the
    capture that showed the cut was the ground to solve on.
    """
    world = _Volume.decode(capture_schematic, plan.apply_box[0], max_schematic_bytes)
    expected_size = _expected_capture_size(plan)
    if world.size != expected_size:
        raise TerraformError(f"exact capture must be {expected_size}, got {world.size}")
    return _terrain_ground(world, plan)


def _terrain_ground(world: _Volume, plan: TerraformPlan) -> np.ndarray:
    ground = np.full(plan.shape, NO_GROUND, dtype=np.int64)
    for ix in range(plan.shape[0]):
        for iz in range(plan.shape[1]):
            x, z = plan.origin[0] + ix, plan.origin[1] + iz
            top = world.ground_at(x, z)
            if top is not None and is_natural_terrain(world.get(x, top, z)):
                ground[ix, iz] = top
    return ground


def preflight_terraform_capture(
    capture_schematic: bytes,
    plan: TerraformPlan,
    *,
    survey_tolerance: int = 1,
    max_schematic_bytes: int = DEFAULT_MAX_SCHEMATIC_BYTES,
) -> TerraformStats:
    """Prove that a captured site is safe before paying for its draft.

    This executes the same deterministic cleanup and earthwork as the final
    compositor on a decoded in-memory copy. It deliberately stops before the
    building overlay and encoding, so an incomplete tree, a stale survey or a
    protected structure fails before the inference request is submitted.
    """
    return prepare_terraform_capture(
        capture_schematic,
        plan,
        survey_tolerance=survey_tolerance,
        max_schematic_bytes=max_schematic_bytes,
    ).stats


def _expected_capture_size(plan: TerraformPlan) -> tuple[int, int, int]:
    return tuple(
        plan.apply_box[1][axis] - plan.apply_box[0][axis] + 1 for axis in range(3)
    )


def _prepare_terraform_world(
    world: _Volume,
    plan: TerraformPlan,
    *,
    survey_tolerance: int,
) -> tuple[np.ndarray, np.ndarray, np.ndarray, int, np.ndarray]:
    actual = np.empty(plan.shape, dtype=np.int64)
    surface_blocks = np.empty(plan.shape, dtype=object)
    subsurface_blocks = np.empty(plan.shape, dtype=object)
    # Columns of the transition ring that something stands on: left exactly as captured.
    foreign = np.zeros(plan.shape, dtype=bool)
    planned_earthwork = plan.target != plan.original
    protected_site = planned_earthwork | plan.footprint_mask
    # ct36: what a builder left standing on the site goes before its ground is read.
    _remove_left_behind(world, plan)
    for ix in range(plan.shape[0]):
        for iz in range(plan.shape[1]):
            x, z = plan.origin[0] + ix, plan.origin[1] + iz
            ground = world.ground_at(x, z)
            if ground is None:
                raise TerraformError(f"capture has no solid ground at ({x}, {z})")
            expected = int(plan.original[ix, iz])
            actual[ix, iz] = ground
            top = world.get(x, ground, z)
            surface_blocks[ix, iz] = top
            subsurface_blocks[ix, iz] = _subsurface_material(world, x, ground, z, top)
            if not protected_site[ix, iz]:
                continue
            natural = is_natural_terrain(top)
            if not natural and not plan.footprint_mask[ix, iz]:
                # The outer exact envelope may legitimately contain a road or a
                # neighbouring build created after the settlement survey. It is
                # context, not ours to rewrite: where the grade meant to reshape
                # such a column, the column stays as it stands and the grade ends
                # at it. Refusing the site over it failed a building for a kerb
                # eight blocks from its wall.
                foreign[ix, iz] = True
                continue
            # Staleness remains fatal anywhere the foundation or grade actually
            # owns the column, and so does a structure under the building itself.
            if abs(ground - expected) > int(survey_tolerance):
                raise TerraformError(
                    f"terrain changed at ({x}, {z}): survey y={expected}, capture y={ground}; resurvey and solve"
                )
            if not natural:
                raise TerraformError(
                    f"non-terrain block {base_block(top)} occupies the ground at ({x}, {ground}, {z})"
                )

    vegetation_removed, unremovable = _remove_trees_and_plants(world, plan, actual)
    _validate_draft_clearance(world, plan, unremovable)
    return actual, surface_blocks, subsurface_blocks, vegetation_removed, foreign


def _remove_left_behind(world: _Volume, plan: TerraformPlan) -> int:
    """Clear the helper blocks a builder left on a site: free-standing towers and lone blocks (ct36).

    The rule a road's paving reads the ground by (``paving.Canvas._left_behind``,
    ct35), for a building's site: a block of what a body builds its way of
    (:data:`HELPER_BLOCKS`) with nothing solid beside it on any of its four
    sides, taken from the top of each column down until one has a neighbour.
    A tower of cobblestone on a footprint was "terrain changed" and then
    "non-terrain block ... occupies the ground" for ever: it is no terrain, so
    solving on the capture (ct34) could not take it for ground to cut. A
    column at the box's edge is not judged: what is beside it is not known.
    """
    size = world.size
    removed = 0
    for ix in range(1, size[0] - 1):
        for iz in range(1, size[2] - 1):
            for iy in range(size[1] - 1, -1, -1):
                block = str(world.blocks[ix, iy, iz])
                if is_air(block) or is_vegetation(block) or is_water(block):
                    continue
                sides = [str(world.blocks[ix + dx, iy, iz + dz]) for dx, dz in ((1, 0), (-1, 0), (0, 1), (0, -1))]
                # A tower's foot against a slope only under the building itself: in the ring a
                # block that is no terrain is left as captured anyway, and may be a road's kerb.
                x, z = world.origin[0] + ix - plan.origin[0], world.origin[2] + iz - plan.origin[1]
                on_site = 0 <= x < plan.shape[0] and 0 <= z < plan.shape[1] and bool(plan.footprint_mask[x, z])
                if not left_behind(block, sides, footing=on_site):
                    break
                world.blocks[ix, iy, iz] = AIR
                removed += 1
    return removed


def left_behind(block: str, sides: Iterable[str], *, footing: bool = False) -> bool:
    """Whether a block is a helper block somebody left, by what stands on its four sides (ct35, ct36).

    A block of a helper's material (:data:`HELPER_BLOCKS`) that stands free:
    nothing solid beside it. That is the lone block left hanging, and every
    level of a one-wide tower.

    With ``footing`` (a building's own site) also the foot of a tower against
    a slope: a block of a material that is no terrain itself (cobblestone)
    with open air on one side at least and nothing but earth on the others.
    A block set *into* the ground (earth on all four sides: a kerb, a path)
    is not one, dirt beside earth is the ground, and anything beside a block
    somebody built is theirs.
    """
    name = base_block(block)
    if name not in HELPER_BLOCKS:
        return False
    beside = [str(side) for side in sides]

    def nothing(side: str) -> bool:
        return is_air(side) or is_water(side) or is_vegetation(side)

    if all(nothing(side) for side in beside):
        return True
    if not footing or is_natural_terrain(name) or not any(nothing(side) for side in beside):
        return False
    return all(nothing(side) or is_natural_terrain(side) for side in beside)


def _apply_earthwork(
    world: _Volume,
    plan: TerraformPlan,
    actual: np.ndarray,
    surface_blocks: np.ndarray,
    subsurface_blocks: np.ndarray,
    foreign: np.ndarray | None = None,
) -> tuple[int, int]:
    planned_earthwork = plan.target != plan.original
    if foreign is not None:
        planned_earthwork = planned_earthwork & ~foreign
    cut_blocks = 0
    fill_blocks = 0
    for ix in range(plan.shape[0]):
        for iz in range(plan.shape[1]):
            # Columns outside the rounded 2D grade stay byte-for-byte as
            # captured. In particular, an unrelated structure in the cleanup
            # halo must not be cut down to an older survey height.
            if not planned_earthwork[ix, iz]:
                continue
            x, z = plan.origin[0] + ix, plan.origin[1] + iz
            ground = int(actual[ix, iz])
            target = int(plan.target[ix, iz])
            if target < ground:
                for y in range(target + 1, ground + 1):
                    block = world.get(x, y, z)
                    if not (
                        is_air(block)
                        or is_water(block)
                        or is_vegetation(block)
                        or is_natural_terrain(block)
                    ):
                        raise TerraformError(
                            f"cut at ({x}, {y}, {z}) would remove {base_block(block)}"
                        )
                    if world.set(x, y, z, AIR):
                        cut_blocks += 1
                if world.set(x, target, z, str(surface_blocks[ix, iz])):
                    cut_blocks += 1
            elif target > ground:
                for y in range(ground + 1, target + 1):
                    material = (
                        str(surface_blocks[ix, iz])
                        if y == target
                        else str(subsurface_blocks[ix, iz])
                    )
                    if world.set(x, y, z, material):
                        fill_blocks += 1
    return cut_blocks, fill_blocks


def base_block(block: str) -> str:
    return str(block).split("[", 1)[0]


def is_air(block: str) -> bool:
    return base_block(block) in {"minecraft:air", "minecraft:cave_air", "minecraft:void_air"}


def is_water(block: str) -> bool:
    return base_block(block) in {"minecraft:water", "minecraft:bubble_column"}


def is_log(block: str) -> bool:
    name = base_block(block)
    return name.endswith(("_log", "_wood", "_stem", "_hyphae")) and name != "minecraft:mushroom_stem"


def is_natural_log(block: str) -> bool:
    """Logs worldgen may use for trees, excluding deliberately worked wood."""
    name = base_block(block)
    path = name.split(":", 1)[-1]
    return is_log(name) and not path.startswith("stripped_")


def is_leaf(block: str) -> bool:
    return base_block(block).endswith("_leaves")


def is_natural_leaf(block: str) -> bool:
    """Leaves eligible for automatic tree cleanup.

    Vanilla worldgen leaves are non-persistent. Player-placed leaf decoration
    is normally persistent and must never turn an adjacent log structure into
    a tree the Terraformer is allowed to erase.
    """
    return is_leaf(block) and "persistent=true" not in str(block)


def is_vegetation(block: str) -> bool:
    name = base_block(block)
    # Names such as grass_block and moss_block contain vegetation words but
    # are the load-bearing terrain, not the plant growing on it.
    if is_natural_terrain(name):
        return False
    if is_log(name) or is_leaf(name):
        return True
    if name in {
        "minecraft:vine", "minecraft:cocoa", "minecraft:bamboo", "minecraft:bamboo_sapling",
        "minecraft:cactus", "minecraft:sugar_cane", "minecraft:moss_carpet",
        "minecraft:glow_lichen", "minecraft:azalea", "minecraft:flowering_azalea",
        "minecraft:mangrove_roots", "minecraft:muddy_mangrove_roots",
        "minecraft:bee_nest", "minecraft:beehive",
        "minecraft:kelp", "minecraft:kelp_plant", "minecraft:seagrass",
        "minecraft:tall_seagrass", "minecraft:sea_pickle", "minecraft:lily_pad",
        # Plants with no word below in their name, and those 1.21 added: a
        # bush on a plains start was refused as "non-terrain" (agent repo w5b).
        "minecraft:bush", "minecraft:firefly_bush", "minecraft:dead_bush",
        "minecraft:leaf_litter", "minecraft:wildflowers", "minecraft:torchflower",
        "minecraft:sunflower", "minecraft:pitcher_plant", "minecraft:lily_of_the_valley",
        "minecraft:wither_rose", "minecraft:open_eyeblossom", "minecraft:closed_eyeblossom",
        "minecraft:pale_moss_carpet", "minecraft:pale_hanging_moss", "minecraft:spore_blossom",
        "minecraft:snow", "minecraft:pumpkin", "minecraft:melon",
    }:
        return True
    return name.endswith(("_sapling", "_flower", "_tulip", "_mushroom", "_roots")) or any(
        word in name
        for word in ("grass", "fern", "orchid", "poppy", "dandelion", "allium", "bluet", "daisy", "cornflower", "lilac", "peony", "rose_bush", "dripleaf", "lichen", "petals", "berry_bush")
    )


def is_natural_terrain(block: str) -> bool:
    """Conservative terrain classification; unknown solids protect structures."""
    name = base_block(block)
    if name.endswith("_ore") or "infested_" in name:
        return True
    if name.endswith("_terracotta"):
        return True
    exact = {
        "minecraft:bedrock", "minecraft:stone", "minecraft:granite", "minecraft:diorite",
        "minecraft:andesite", "minecraft:deepslate", "minecraft:tuff", "minecraft:calcite",
        "minecraft:dirt", "minecraft:coarse_dirt", "minecraft:rooted_dirt",
        "minecraft:grass_block", "minecraft:podzol", "minecraft:mycelium",
        "minecraft:mud", "minecraft:packed_mud", "minecraft:clay",
        "minecraft:sand", "minecraft:red_sand", "minecraft:gravel", "minecraft:sandstone",
        "minecraft:red_sandstone", "minecraft:netherrack", "minecraft:crimson_nylium",
        "minecraft:warped_nylium", "minecraft:soul_sand", "minecraft:soul_soil",
        "minecraft:end_stone", "minecraft:dripstone_block", "minecraft:magma_block",
        "minecraft:snow_block", "minecraft:ice", "minecraft:packed_ice", "minecraft:blue_ice",
        "minecraft:moss_block",
    }
    return name in exact


def _neighbour_average(values: np.ndarray) -> np.ndarray:
    padded = np.pad(values, 1, mode="edge")
    return (
        padded[:-2, 1:-1]
        + padded[2:, 1:-1]
        + padded[1:-1, :-2]
        + padded[1:-1, 2:]
    ) / 4.0


@dataclass
class _Volume:
    origin: tuple[int, int, int]
    blocks: np.ndarray
    data_version: int

    @property
    def size(self) -> tuple[int, int, int]:
        return tuple(int(value) for value in self.blocks.shape)  # type: ignore[return-value]

    @classmethod
    def decode(cls, payload: bytes, origin: tuple[int, int, int], max_bytes: int) -> "_Volume":
        schematic = read_sponge_schematic(payload, max_bytes)
        flat = np.asarray(schematic.block_data, dtype=np.int64)
        palette = np.asarray(schematic.palette, dtype=object)
        yzx = palette[flat.reshape(schematic.height, schematic.length, schematic.width)]
        return cls(origin, np.ascontiguousarray(yzx.transpose(2, 0, 1)), schematic.data_version)

    def encode(self) -> bytes:
        names = sorted({str(value) for value in np.unique(self.blocks)})
        ids = {name: index for index, name in enumerate(names)}
        flat = self.blocks.transpose(1, 2, 0).reshape(-1)
        return write_sponge_schematic(
            self.size[0], self.size[1], self.size[2], self.data_version,
            names, [ids[str(value)] for value in flat],
        )

    def get(self, x: int, y: int, z: int) -> str:
        return str(self.blocks[x - self.origin[0], y - self.origin[1], z - self.origin[2]])

    def set(self, x: int, y: int, z: int, block: str) -> bool:
        cell = (x - self.origin[0], y - self.origin[1], z - self.origin[2])
        if str(self.blocks[cell]) == block:
            return False
        self.blocks[cell] = block
        return True

    def ground_at(self, x: int, z: int) -> int | None:
        ix, iz = x - self.origin[0], z - self.origin[2]
        for iy in range(self.size[1] - 1, -1, -1):
            block = str(self.blocks[ix, iy, iz])
            if is_air(block) or is_vegetation(block) or base_block(block) in {
                "minecraft:water", "minecraft:lava", "minecraft:snow", "minecraft:powder_snow"
            }:
                continue
            return self.origin[1] + iy
        return None


def _subsurface_material(world: _Volume, x: int, ground: int, z: int, surface: str) -> str:
    for y in range(ground - 1, max(world.origin[1] - 1, ground - 4), -1):
        block = world.get(x, y, z)
        if is_natural_terrain(block):
            return block
    name = base_block(surface)
    if name in {"minecraft:sand", "minecraft:red_sand", "minecraft:gravel"}:
        return surface
    if name in {"minecraft:stone", "minecraft:deepslate", "minecraft:netherrack", "minecraft:end_stone"}:
        return surface
    return "minecraft:dirt"


def _overlay_box(
    world: _Volume,
    draft: _Volume,
    box: tuple[tuple[int, int, int], tuple[int, int, int]],
) -> None:
    low, high = box
    world_low = tuple(low[axis] - world.origin[axis] for axis in range(3))
    draft_low = tuple(low[axis] - draft.origin[axis] for axis in range(3))
    size = tuple(high[axis] - low[axis] + 1 for axis in range(3))
    world.blocks[
        world_low[0] : world_low[0] + size[0],
        world_low[1] : world_low[1] + size[1],
        world_low[2] : world_low[2] + size[2],
    ] = draft.blocks[
        draft_low[0] : draft_low[0] + size[0],
        draft_low[1] : draft_low[1] + size[1],
        draft_low[2] : draft_low[2] + size[2],
    ]


def _remove_trees_and_plants(
    world: _Volume, plan: TerraformPlan, actual: np.ndarray
) -> tuple[int, set[tuple[int, int, int]]]:
    """Clear this site's vegetation, and report what could not be cleared.

    A plant that continues past the exact capture cannot be proven complete,
    so felling it would leave a mutilated one standing just outside where
    nothing can reach it. Out in the halo that is scenery and the site is
    better off with the tree than with a failed build, so those cells are left
    alone and returned. Inside the building box the same tree really is in the
    way, and `_validate_draft_clearance` refuses there -- with the remedy in
    the message, because that is the one case a bigger halo actually fixes.
    """
    # Classify the palette, not millions of voxels one Python call at a time.
    # Captures normally contain tens of block states even when they contain
    # several million blocks.
    unique, inverse = np.unique(world.blocks, return_inverse=True)
    logs = np.asarray(
        [is_natural_log(str(value)) for value in unique], dtype=bool
    )[inverse].reshape(world.blocks.shape)
    all_logs = np.asarray(
        [is_log(str(value)) for value in unique], dtype=bool
    )[inverse].reshape(world.blocks.shape)
    leaves = np.asarray([is_natural_leaf(str(value)) for value in unique], dtype=bool)[inverse].reshape(
        world.blocks.shape
    )
    # Classified before anything is erased, so one removal cannot change what
    # the next one reads. Kelp, seagrass and lily pads are vegetation like any
    # other, but clearing them to air would drill a dry shaft through the
    # harbour; they have to leave the water they stood in behind.
    waters = np.asarray([_holds_water(str(value)) for value in unique], dtype=bool)[inverse].reshape(
        world.blocks.shape
    )
    removed: set[tuple[int, int, int]] = set()
    unremovable: set[tuple[int, int, int]] = set()

    log_positions = {tuple(int(v) for v in position) for position in np.argwhere(logs)}
    leaf_positions = {tuple(int(v) for v in position) for position in np.argwhere(leaves)}
    visited: set[tuple[int, int, int]] = set()
    for start in sorted(log_positions):
        if start in visited:
            continue
        component: set[tuple[int, int, int]] = set()
        queue = deque([start])
        visited.add(start)
        while queue:
            cell = queue.popleft()
            component.add(cell)
            # Large-oak branches connect diagonally. Worked/stripped logs are
            # excluded from ``log_positions`` above, so this broader natural
            # connectivity cannot absorb the nearby timber construction.
            for neighbour in _all_neighbours(cell, world.size):
                if neighbour in log_positions and neighbour not in visited:
                    visited.add(neighbour)
                    queue.append(neighbour)

        anchored = any(
            0 < world.origin[1] + cell[1] - int(actual[cell[0], cell[2]]) <= 2
            for cell in component
        )
        component_leaves = _reachable_leaves(
            component, leaf_positions, world.size, limit=8
        )
        touches_cleanup = any(
            plan.cleanup_mask[cell[0], cell[2]]
            for cell in component | component_leaves
        )
        # w13: a trunk cut from below still hangs there with its crown. An agent
        # that gathers wood at the site chops the logs it reaches and leaves the
        # rest in the air, three or more blocks over the ground: not "anchored",
        # so the tree rule passed it by, and the building box refused the town
        # hall over ``birch_log`` eighty seconds into the village run of
        # 2026-11-30. What is left of a tree is one straight run of natural logs
        # that touches nothing built, the test deadwood meets; leaves may hang on it.
        hangs = not anchored and _is_deadwood(component, world)
        if not (anchored or hangs) or not touches_cleanup:
            continue
        if not component_leaves and not _is_deadwood(component, world):
            continue
        if any(_on_boundary(cell, world.size) for cell in component):
            # Whole tree, crown included: half a felled trunk is worse than an
            # untouched one, and this component is only a candidate because
            # its canopy overhangs the site -- the trunk itself may stand well
            # outside it.
            unremovable.update(component)
            unremovable.update(component_leaves)
            continue
        removed.update(component)

    for cell in removed:
        world.blocks[cell] = _drained(waters, cell)

    candidates = _reachable_leaves(removed, leaf_positions, world.size, limit=8)
    all_log_positions = {
        tuple(int(v) for v in position) for position in np.argwhere(all_logs)
    }
    remaining_logs = all_log_positions - removed
    supported = _reachable_leaves(remaining_logs, leaf_positions, world.size, limit=6)
    # Natural orphan leaves can remain after worldgen/player edits and have no
    # log component from which the traversal could start. Inside the owned
    # cleanup area they are vegetation debris too.
    cleanup_leaves = {
        cell for cell in leaf_positions if plan.cleanup_mask[cell[0], cell[2]]
    }
    # Shared forest canopies often connect the selected tree to another trunk.
    # Support from that neighbour protects leaves outside our site, but it
    # cannot keep a leaf inside the foundation/cleanup mask itself: leaving it
    # there would either collide with the building or float after placement.
    to_remove = (candidates - supported) | cleanup_leaves
    for cell in to_remove:
        if _on_boundary(cell, world.size):
            # What stays behind is non-persistent leaf whose log is gone, so
            # the game decays it within a few random ticks anyway. Erasing it
            # buys those ticks; failing the build over it costs the build.
            unremovable.add(cell)
            continue
        world.blocks[cell] = _drained(waters, cell)
        removed.add(cell)

    # Ground cover has no component semantics. Clear it only where the
    # foundation changes or directly around the building, never across the
    # whole forest envelope.
    for ix in range(plan.shape[0]):
        for iz in range(plan.shape[1]):
            if not plan.cleanup_mask[ix, iz]:
                continue
            first_y = min(int(actual[ix, iz]), int(plan.target[ix, iz])) + 1
            for y in range(max(first_y, world.origin[1]), world.origin[1] + world.size[1]):
                cell = (ix, y - world.origin[1], iz)
                block = str(world.blocks[cell])
                if is_vegetation(block) and not is_log(block) and not is_leaf(block):
                    world.blocks[cell] = _drained(waters, cell)
                    removed.add(cell)
    return len(removed), unremovable


#: The longest bare run of logs taken for deadwood: a fallen trunk, or one whose crown is gone.
DEADWOOD_MAX_LENGTH = 16


def _is_deadwood(component: set[tuple[int, int, int]], world: _Volume) -> bool:
    """Whether a leafless log component is wood the world left lying, not a build.

    Worldgen makes trees without a leaf on them: since 1.21.5 a fallen tree is a
    one-block stump and a trunk lying beside it, and a birch forest is full of
    them. A crown can also be gone for other reasons (decayed, burnt, cleared
    for the neighbour's site). None of them has a leaf to prove it natural, so
    the tree rule passed them by and the building box then refused the site over
    a single stump (the town hall of the settlement run of 2026-11-29).

    Leaves were the proof that a log is not somebody's timber; without them the
    shape and the company have to be. Deadwood is one straight run of natural
    logs, no longer than a trunk, that touches nothing built: every block round
    it is air, water, natural ground or a plant. A post with a torch on it, a
    beam against a wall, a frame of four logs are none of that and stay.
    """
    if len(component) > DEADWOOD_MAX_LENGTH:
        return False
    cells = sorted(component)
    varying = [axis for axis in range(3) if len({cell[axis] for cell in cells}) > 1]
    if len(varying) > 1:
        return False
    for cell in cells:
        for neighbour in _all_neighbours(cell, world.size):
            if neighbour in component:
                continue
            if not _natural_company(str(world.blocks[neighbour])):
                return False
    return True


def _natural_company(block: str) -> bool:
    """What may stand beside deadwood without making it part of a build."""
    if is_air(block) or is_water(block) or is_natural_terrain(block):
        return True
    if is_log(block):
        return is_natural_log(block)
    if is_leaf(block):
        return is_natural_leaf(block)
    return is_vegetation(block)


#: Plants that only grow in water and hold it in their own cell: dug, they leave a water source.
SUBMERGED_PLANTS = frozenset(
    {"minecraft:seagrass", "minecraft:tall_seagrass", "minecraft:kelp", "minecraft:kelp_plant"}
)


def _holds_water(block: str) -> bool:
    """Water, or a block standing in water: a submerged plant, anything waterlogged."""
    return is_water(block) or base_block(block) in SUBMERGED_PLANTS or "waterlogged=true" in block


def _drained(waters: np.ndarray, cell: tuple[int, int, int]) -> str:
    """What a removed plant leaves behind: water if it stood in it, else air.

    A seagrass or kelp holds water in its own cell (``waters`` marks it), so it
    leaves water whatever is round it: a tall seagrass in a meadow of seagrass
    has no water beside it on any axis (w5c run 5: one was cleared to air on a
    lake's bed, and the hands would have drained the lake there). Any other
    plant's submersion is read from its neighbours. That covers the awkward
    ends too: the top of a kelp stalk has air above it but water all around,
    and a lily pad has water only below.
    """
    if waters[cell]:
        return WATER
    for neighbour in _axis_neighbours(cell, tuple(int(v) for v in waters.shape)):
        if waters[neighbour]:
            return WATER
    return AIR


def _validate_draft_clearance(
    world: _Volume,
    plan: TerraformPlan,
    unremovable: set[tuple[int, int, int]] | None = None,
) -> None:
    """Refuse to overwrite a non-terrain structure inside the building box.

    Terrain and ordinary plants are legitimate foundation material. Logs and
    leaves are only legitimate after they were proven to be one complete,
    naturally generated tree and removed above. Anything else is somebody's
    build (or an unknown solid) and is protected by failing the placement.

    ``unremovable`` is what the vegetation pass had to leave standing because
    it continued past the exact capture. Out in the halo that was fine; a cell
    of it *here* is the one case where a larger tree capture halo is the
    actual remedy, so it gets said.
    """
    unremovable = unremovable or set()
    low, high = plan.draft_box
    local_low = tuple(low[axis] - world.origin[axis] for axis in range(3))
    local_high = tuple(high[axis] - world.origin[axis] + 1 for axis in range(3))
    region = world.blocks[
        local_low[0] : local_high[0],
        local_low[1] : local_high[1],
        local_low[2] : local_high[2],
    ]
    unique, inverse = np.unique(region, return_inverse=True)
    invalid_palette = np.asarray(
        [
            not is_air(str(value))
            and not is_water(str(value))
            and not is_natural_terrain(str(value))
            and (not is_vegetation(str(value)) or is_log(str(value)) or is_leaf(str(value)))
            for value in unique
        ],
        dtype=bool,
    )
    invalid = invalid_palette[inverse].reshape(region.shape)
    if not invalid.any():
        return
    offending = [tuple(int(value) for value in cell) for cell in np.argwhere(invalid)]
    # An unfellable tree is the more actionable of the two diagnoses, so it
    # wins when the box happens to contain both it and a foreign structure.
    blocked = [
        cell
        for cell in offending
        if tuple(local_low[axis] + cell[axis] for axis in range(3)) in unremovable
    ]
    first = (blocked or offending)[0]
    world_position = tuple(low[axis] + first[axis] for axis in range(3))
    block = str(region[first])
    if blocked:
        raise TerraformBoundaryError(
            f"{base_block(block)} at {world_position} belongs to a plant that continues "
            "past the exact capture, so it could not be proven complete and was left "
            "standing -- and it stands inside the building box; increase the tree "
            "capture halo so the whole plant is captured"
        )
    raise TerraformError(
        f"building box contains protected block {base_block(block)} at {world_position}"
    )


def _axis_neighbours(cell: tuple[int, int, int], size: tuple[int, int, int]):
    for axis in range(3):
        for delta in (-1, 1):
            neighbour = list(cell)
            neighbour[axis] += delta
            result = tuple(neighbour)
            if all(0 <= result[index] < size[index] for index in range(3)):
                yield result


def _all_neighbours(cell: tuple[int, int, int], size: tuple[int, int, int]):
    x, y, z = cell
    for dx in (-1, 0, 1):
        for dy in (-1, 0, 1):
            for dz in (-1, 0, 1):
                if dx == dy == dz == 0:
                    continue
                result = (x + dx, y + dy, z + dz)
                if all(0 <= result[index] < size[index] for index in range(3)):
                    yield result


def _component_has_leaves(component: set[tuple[int, int, int]], leaves: np.ndarray) -> bool:
    size = tuple(int(value) for value in leaves.shape)
    return any(leaves[neighbour] for cell in component for neighbour in _all_neighbours(cell, size))


def _reachable_leaves(
    sources: set[tuple[int, int, int]],
    leaves: set[tuple[int, int, int]],
    size: tuple[int, int, int],
    *,
    limit: int,
) -> set[tuple[int, int, int]]:
    reached: set[tuple[int, int, int]] = set()
    queue: deque[tuple[tuple[int, int, int], int]] = deque()
    for source in sources:
        for neighbour in _all_neighbours(source, size):
            if neighbour in leaves and neighbour not in reached:
                reached.add(neighbour)
                queue.append((neighbour, 1))
    while queue:
        cell, distance = queue.popleft()
        if distance >= limit:
            continue
        for neighbour in _all_neighbours(cell, size):
            if neighbour in leaves and neighbour not in reached:
                reached.add(neighbour)
                queue.append((neighbour, distance + 1))
    return reached


def _on_boundary(cell: tuple[int, int, int], size: tuple[int, int, int]) -> bool:
    return any(cell[axis] in (0, size[axis] - 1) for axis in range(3))


__all__ = [
    "TerraformBoundaryError",
    "TerraformError",
    "TerraformPlan",
    "TerraformPolicy",
    "TerraformResult",
    "TerraformStats",
    "compose_terraform",
    "prepare_terraform_capture",
    "plan_terraform",
    "preflight_terraform_capture",
    "required_terrain_region",
]
