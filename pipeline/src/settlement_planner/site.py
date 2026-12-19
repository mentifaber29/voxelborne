"""The ground a settlement is placed on.

A heightmap plus what is already standing on it. Everything here is
deterministic numpy over a rectangular region -- no Minecraft, no model, no
network -- so the hard part of city planning (does this plot actually fit on
this hillside?) can be developed and tested against synthetic terrain long
before the mod can answer a terrain query.

Coordinates follow the repo convention: world ``x`` east, ``z`` south, ``y``
up. A ``Terrain`` indexes ``[x, z]`` with ``origin`` naming the world position
of index ``(0, 0)``, so grid and world coordinates differ only by a translation
and nothing downstream has to guess which one it holds.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from functools import cached_property

import numpy as np

#: Surface height for a column the terrain query could not resolve (outside
#: the loaded region, or nothing solid at all). Never buildable.
UNKNOWN_SURFACE = -2_147_483_648


def _readonly(array: np.ndarray) -> np.ndarray:
    """A derived mask nobody may write into, so caching it stays honest."""
    array.setflags(write=False)
    return array


@dataclass(frozen=True)
class FoundationProfile:
    """One horizontal build plane for every footprint origin.

    ``ground`` is a weighted median of the surveyed columns, not their
    maximum.  The remaining arrays describe the earthwork needed to meet that
    plane.  Volumes are block columns, depths are worst-case vertical gaps,
    and the two fractions say how much of the footprint lies farther from the
    plane than the blend/seaming depth.
    """

    ground: np.ndarray
    cut_volume: np.ndarray
    fill_volume: np.ndarray
    max_cut_depth: np.ndarray
    max_fill_depth: np.ndarray
    deep_cut_fraction: np.ndarray
    deep_fill_fraction: np.ndarray

    def weighted_earthwork(
        self, *, cut_weight: float = 1.0, fill_weight: float = 1.5
    ) -> np.ndarray:
        """Weighted cut/fill volume; divide by footprint area for a fair score."""
        return (
            float(cut_weight) * self.cut_volume.astype(np.float64)
            + float(fill_weight) * self.fill_volume.astype(np.float64)
        )


@dataclass(frozen=True)
class Terrain:
    """Surface height and water for one rectangular region.

    ``surface[x, z]`` is the y of the highest solid block, i.e. the block a
    building would stand *on* on dry land, or the solid bed beneath a liquid.
    ``water[x, z]`` marks columns containing liquid above that solid surface;
    ``water_surface`` carries the liquid's top for building grading. A bridge
    may cross wet columns, so they stay in the model rather than being folded
    into "unbuildable".
    """

    origin: tuple[int, int]
    surface: np.ndarray
    water: np.ndarray
    #: Columns whose supporting surface is natural terrain and may therefore
    #: be cut or filled for a road. ``None`` is the legacy survey meaning:
    #: every known column is assumed editable.
    editable: np.ndarray | None = None
    #: Liquid surface y for wet columns. Older surveys did not expose this,
    #: so ``None`` deliberately retains their solid-ground behaviour.
    water_surface: np.ndarray | None = None

    def __post_init__(self) -> None:
        if self.surface.shape != self.water.shape:
            raise ValueError(
                f"surface {self.surface.shape} and water {self.water.shape} must have one shape"
            )
        if self.surface.ndim != 2:
            raise ValueError(f"terrain is a 2D heightmap, got {self.surface.ndim} dimensions")
        if self.editable is not None and self.editable.shape != self.surface.shape:
            raise ValueError(
                f"editable {self.editable.shape} and surface {self.surface.shape} must have one shape"
            )
        if self.water_surface is not None and self.water_surface.shape != self.surface.shape:
            raise ValueError(
                f"water_surface {self.water_surface.shape} and surface"
                f" {self.surface.shape} must have one shape"
            )

    @property
    def shape(self) -> tuple[int, int]:
        return (int(self.surface.shape[0]), int(self.surface.shape[1]))

    # Cached, not recomputed. These are whole-region array passes and the
    # road search reads single cells out of them from inside its innermost
    # loop: routing one settlement asked `known` for a fresh 128x128
    # comparison a million times and spent two thirds of its time there,
    # which is the difference between a road network that appears and a
    # request that never comes back. A Terrain is frozen and its arrays are
    # never written to after the survey, so the derived masks cannot go
    # stale; they are marked read-only to keep that true for callers too.
    @cached_property
    def known(self) -> np.ndarray:
        return _readonly(self.surface != UNKNOWN_SURFACE)

    @cached_property
    def road_editable(self) -> np.ndarray:
        """Natural, surveyed ground a deterministic road may reshape."""
        if self.editable is None:
            return self.known
        return _readonly(self.known & self.editable.astype(bool))

    @cached_property
    def building_surface(self) -> np.ndarray:
        """Height a building should meet: land on ground, water at its top.

        ``surface`` intentionally remains the highest solid block because road
        routing and earthworks need the bed beneath liquids. Building grades,
        however, must put a water build on the liquid surface rather than on
        the sea or river bed.
        """
        if self.water_surface is None:
            return self.surface
        usable_water = self.water & (self.water_surface != UNKNOWN_SURFACE)
        return _readonly(np.where(usable_water, self.water_surface, self.surface))

    def to_world(self, cell: tuple[int, int]) -> tuple[int, int]:
        return (self.origin[0] + int(cell[0]), self.origin[1] + int(cell[1]))

    def to_grid(self, world: tuple[int, int]) -> tuple[int, int]:
        return (int(world[0]) - self.origin[0], int(world[1]) - self.origin[1])

    def contains(self, cell: tuple[int, int]) -> bool:
        """Whether a *grid* cell is inside the region."""
        return 0 <= cell[0] < self.shape[0] and 0 <= cell[1] < self.shape[1]

    def contains_world(self, world: tuple[int, int]) -> bool:
        x, z = self.to_grid(world)
        return 0 <= x < self.shape[0] and 0 <= z < self.shape[1]

    # ------------------------------------------------------------- analysis

    def slope(self) -> np.ndarray:
        """Largest height step to a 4-neighbour, per column.

        Unknown neighbours do not create a slope -- a column at the edge of the
        queried region is not a cliff, we simply did not look.
        """
        known = self.known
        height = np.where(known, self.building_surface, 0).astype(np.int64)
        worst = np.zeros(self.shape, dtype=np.int64)
        for axis, delta in ((0, 1), (0, -1), (1, 1), (1, -1)):
            shifted_height = _shift(height, axis, delta, fill=0)
            shifted_known = _shift(known, axis, delta, fill=False)
            step = np.abs(height - shifted_height)
            worst = np.maximum(worst, np.where(shifted_known & known, step, 0))
        return worst

    def roughness(self, radius: int = 4) -> np.ndarray:
        """Mean neighbour step over a square around every column.

        :meth:`slope` is a single step and therefore spiky -- one boulder makes
        its column read like a cliff. Averaged over a building-sized square it
        becomes what a planner means by "flat ground here", which is what the
        abstract planning stage scores zones on. Unlike :meth:`relief` this is
        indexed by the column itself rather than by a footprint corner, so it
        can be compared against other whole-region fields.
        """
        return _box_sum(self.slope(), radius).astype(np.float64) / float((2 * radius + 1) ** 2)

    def near_water(self, radius: int) -> np.ndarray:
        """Whether any column within ``radius`` is liquid.

        The waterfront is a property of dry land, not of the water: a warehouse
        "by the water" stands beside it. Water columns therefore answer ``True``
        here too and are separated out by whoever is scoring.
        """
        if radius < 0:
            raise ValueError(f"radius must not be negative, got {radius}")
        return _box_sum(self.water.astype(np.int64), radius) > 0

    def relief(self, footprint: tuple[int, int]) -> np.ndarray:
        """Height spread under every possible placement of ``footprint``.

        Indexed by the footprint's minimum corner, so the result is
        ``(X - w + 1, Z - d + 1)``. This is the number that decides whether a
        building sits on the ground or hovers over a hollow: the flattest patch
        is the one whose highest and lowest column differ least.

        Columns with unknown height poison their window (relief becomes
        ``UNKNOWN_SURFACE``-large), which keeps them out of every candidate set
        without a second mask to carry around.
        """
        width, depth = int(footprint[0]), int(footprint[1])
        if width < 1 or depth < 1:
            raise ValueError(f"footprint must be positive, got {footprint}")
        if width > self.shape[0] or depth > self.shape[1]:
            return np.zeros((0, 0), dtype=np.int64)
        height = self.building_surface.astype(np.int64)
        low = _window_reduce(height, width, depth, np.min)
        high = _window_reduce(height, width, depth, np.max)
        return high - low

    def ground(self, footprint: tuple[int, int]) -> np.ndarray:
        """Robust horizontal build height for every origin of ``footprint``.

        This deliberately is not the maximum.  One boulder or low hill should
        be cut through, not lift an entire large building into the air.  The
        weighted-median plane makes fill slightly more expensive than cut, so
        it errs toward embedding a build rather than leaving it unsupported.
        Use :meth:`foundation` when the cut/fill diagnostics are also needed.
        """
        return self.foundation(footprint).ground

    def foundation(
        self,
        footprint: tuple[int, int],
        *,
        cut_weight: float = 1.0,
        fill_weight: float = 1.5,
        seam_depth: int = 4,
    ) -> FoundationProfile:
        """Best single build plane plus its cut/fill cost for every origin.

        For a plane ``p`` the objective is ``cut_weight * sum(h-p)`` above the
        plane plus ``fill_weight * sum(p-h)`` below it.  Its minimizer is a
        weighted median (the 40th percentile with the defaults), so an
        isolated high column cannot dictate the height of a 200x200 build.

        The calculation scans distinct Minecraft heights and uses integral
        images for each footprint reduction.  Memory therefore remains
        proportional to the surveyed region instead of materialising an
        ``(X, Z, width, depth)`` window -- important for very large plots.
        """
        width, depth = _validate_footprint(footprint)
        if cut_weight <= 0.0 or fill_weight <= 0.0:
            raise ValueError("cut_weight and fill_weight must be positive")
        if seam_depth < 0:
            raise ValueError(f"seam_depth must not be negative, got {seam_depth}")
        if width > self.shape[0] or depth > self.shape[1]:
            return _empty_foundation((0, 0))

        surveyed = self.surveyed((width, depth))
        shape = surveyed.shape
        known = self.known
        build_surface = self.building_surface
        known_heights = build_surface[known].astype(np.int64)
        if known_heights.size == 0:
            return _empty_foundation(shape)

        height = np.where(known, build_surface, 0).astype(np.int64)
        area = width * depth
        quantile = float(cut_weight) / (float(cut_weight) + float(fill_weight))
        required = max(1, int(np.ceil(quantile * area)))

        ground = np.full(shape, UNKNOWN_SURFACE, dtype=np.int64)
        chosen_count = np.zeros(shape, dtype=np.int64)
        chosen_sum = np.zeros(shape, dtype=np.int64)
        total_sum = _window_sum(height, width, depth)

        for level in np.unique(known_heights):
            at_or_below = known & (height <= int(level))
            count = _window_sum(at_or_below.astype(np.int64), width, depth)
            newly_chosen = surveyed & (ground == UNKNOWN_SURFACE) & (count >= required)
            if not newly_chosen.any():
                continue
            below_sum = _window_sum(
                np.where(at_or_below, height, 0).astype(np.int64), width, depth
            )
            ground[newly_chosen] = int(level)
            chosen_count[newly_chosen] = count[newly_chosen]
            chosen_sum[newly_chosen] = below_sum[newly_chosen]

        valid = surveyed & (ground != UNKNOWN_SURFACE)
        safe_ground = np.where(valid, ground, 0)
        above_count = area - chosen_count
        cut_volume = total_sum - chosen_sum - safe_ground * above_count
        fill_volume = safe_ground * chosen_count - chosen_sum

        low = _window_reduce(height, width, depth, np.min)
        high = _window_reduce(height, width, depth, np.max)
        max_cut_depth = np.maximum(0, high - safe_ground)
        max_fill_depth = np.maximum(0, safe_ground - low)
        deep_cut_fraction = np.zeros(shape, dtype=np.float64)
        deep_fill_fraction = np.zeros(shape, dtype=np.float64)
        for level in np.unique(ground[valid]):
            selected = valid & (ground == int(level))
            deep_cut = _window_sum(
                (known & (height > int(level) + seam_depth)).astype(np.int64), width, depth
            )
            deep_fill = _window_sum(
                (known & (height < int(level) - seam_depth)).astype(np.int64), width, depth
            )
            deep_cut_fraction[selected] = deep_cut[selected] / float(area)
            deep_fill_fraction[selected] = deep_fill[selected] / float(area)

        cut_volume[~valid] = 0
        fill_volume[~valid] = 0
        max_cut_depth[~valid] = 0
        max_fill_depth[~valid] = 0
        return FoundationProfile(
            ground=ground,
            cut_volume=cut_volume,
            fill_volume=fill_volume,
            max_cut_depth=max_cut_depth,
            max_fill_depth=max_fill_depth,
            deep_cut_fraction=deep_cut_fraction,
            deep_fill_fraction=deep_fill_fraction,
        )

    def surveyed(self, footprint: tuple[int, int]) -> np.ndarray:
        """Where every column under ``footprint`` is known.

        Unsurveyed ground is always a hard gate: we cannot describe what we did
        not look at, so a build there would be designed blind. The placement
        stage separately applies its current foundation/seaming safety limits.
        """
        width, depth = int(footprint[0]), int(footprint[1])
        if width > self.shape[0] or depth > self.shape[1]:
            return np.zeros((0, 0), dtype=bool)
        return _window_reduce(self.known.astype(np.int64), width, depth, np.min) > 0

    def natural_ground(self, footprint: tuple[int, int]) -> np.ndarray:
        """Where every column under ``footprint`` stands on natural terrain.

        The survey marks a column whose top is not terrain -- a road, a floor,
        a fence, anything somebody put there -- and the terraformer refuses to
        build over one. A footprint is therefore only offered ground that has
        none, so a site is found beside what stands instead of failing on it
        when the build is already running. A survey without the mask (the
        legacy meaning: all known ground is editable) excludes nothing.
        """
        width, depth = int(footprint[0]), int(footprint[1])
        if width > self.shape[0] or depth > self.shape[1]:
            return np.zeros((0, 0), dtype=bool)
        return _window_reduce(self.road_editable.astype(np.int64), width, depth, np.min) > 0

    def water_fraction(self, footprint: tuple[int, int]) -> np.ndarray:
        """Share of the columns under ``footprint`` that are liquid."""
        width, depth = int(footprint[0]), int(footprint[1])
        if width > self.shape[0] or depth > self.shape[1]:
            return np.zeros((0, 0), dtype=np.float64)
        wet = _window_sum(self.water.astype(np.int64), width, depth)
        return wet.astype(np.float64) / float(width * depth)

    def buildable(
        self,
        footprint: tuple[int, int],
        *,
        max_relief: int | None = 2,
        allow_water: bool = False,
    ) -> np.ndarray:
        """Strict query: surveyed, flat enough, dry.

        The placement solver does **not** use this -- it scores instead, so a
        settlement on rough ground still gets built. Kept because "show me the
        genuinely easy ground" is a useful question for a planner deciding
        where a district should go in the first place.
        """
        allowed = self.surveyed(footprint)
        if allowed.size == 0:
            return allowed
        if max_relief is not None:
            allowed = allowed & (self.relief(footprint) <= int(max_relief))
        if not allow_water:
            allowed = allowed & (self.water_fraction(footprint) == 0.0)
        return allowed

    @classmethod
    def flat(cls, size: tuple[int, int], *, height: int = 64, origin: tuple[int, int] = (0, 0)):
        """A featureless plain -- the baseline the first milestone builds on."""
        return cls(
            origin=origin,
            surface=np.full(size, int(height), dtype=np.int64),
            water=np.zeros(size, dtype=bool),
            editable=np.ones(size, dtype=bool),
        )


@dataclass
class Occupancy:
    """What the ground is already spoken for.

    Kept separate from :class:`Terrain` because terrain is a measurement and
    this is a decision: the planner reserves as it places, and an incremental
    expansion loads the reservations of everything built so far.
    """

    taken: np.ndarray
    labels: dict[str, tuple[int, int, int, int]] = field(default_factory=dict)

    @classmethod
    def empty(cls, shape: tuple[int, int]) -> "Occupancy":
        return cls(taken=np.zeros(shape, dtype=bool))

    @property
    def shape(self) -> tuple[int, int]:
        return (int(self.taken.shape[0]), int(self.taken.shape[1]))

    def reserve(self, key: str, cell: tuple[int, int], footprint: tuple[int, int], *, margin: int = 0) -> None:
        """Mark a footprint plus its margin as used.

        The margin is part of the reservation rather than of the later
        collision test, so two plots keep their gap even when they are placed
        by different passes.
        """
        low_x = max(0, int(cell[0]) - int(margin))
        low_z = max(0, int(cell[1]) - int(margin))
        high_x = min(self.shape[0], int(cell[0]) + int(footprint[0]) + int(margin))
        high_z = min(self.shape[1], int(cell[1]) + int(footprint[1]) + int(margin))
        self.taken[low_x:high_x, low_z:high_z] = True
        self.labels[key] = (int(cell[0]), int(cell[1]), int(footprint[0]), int(footprint[1]))

    def free_for(self, footprint: tuple[int, int]) -> np.ndarray:
        """Origins where ``footprint`` touches nothing already reserved."""
        width, depth = int(footprint[0]), int(footprint[1])
        if width > self.shape[0] or depth > self.shape[1]:
            return np.zeros((0, 0), dtype=bool)
        return _window_reduce(self.taken.astype(np.int64), width, depth, np.max) == 0


# ---------------------------------------------------------------------------
# windowed reductions
# ---------------------------------------------------------------------------
def _window_reduce(values: np.ndarray, width: int, depth: int, reduce) -> np.ndarray:
    """Separable sliding-window reduction over a 2D array.

    ``min``/``max`` are separable, so two 1-D passes replace one pass over a
    ``(X, Z, w, d)`` view -- the difference between megabytes and gigabytes
    once a settlement-sized region meets a building-sized footprint.
    """
    if width > values.shape[0] or depth > values.shape[1]:
        return np.zeros((0, 0), dtype=values.dtype)
    along_x = reduce(np.lib.stride_tricks.sliding_window_view(values, width, axis=0), axis=-1)
    return reduce(np.lib.stride_tricks.sliding_window_view(along_x, depth, axis=1), axis=-1)


def _window_sum(values: np.ndarray, width: int, depth: int) -> np.ndarray:
    """Sliding-window sum via an integral image, independent of window size."""
    if width > values.shape[0] or depth > values.shape[1]:
        return np.zeros((0, 0), dtype=values.dtype)
    integral = np.zeros((values.shape[0] + 1, values.shape[1] + 1), dtype=np.int64)
    integral[1:, 1:] = values.astype(np.int64).cumsum(axis=0).cumsum(axis=1)
    return (
        integral[width:, depth:]
        - integral[:-width, depth:]
        - integral[width:, :-depth]
        + integral[:-width, :-depth]
    )


def _validate_footprint(footprint: tuple[int, int]) -> tuple[int, int]:
    width, depth = int(footprint[0]), int(footprint[1])
    if width < 1 or depth < 1:
        raise ValueError(f"footprint must be positive, got {footprint}")
    return width, depth


def _empty_foundation(shape: tuple[int, int]) -> FoundationProfile:
    return FoundationProfile(
        ground=np.full(shape, UNKNOWN_SURFACE, dtype=np.int64),
        cut_volume=np.zeros(shape, dtype=np.int64),
        fill_volume=np.zeros(shape, dtype=np.int64),
        max_cut_depth=np.zeros(shape, dtype=np.int64),
        max_fill_depth=np.zeros(shape, dtype=np.int64),
        deep_cut_fraction=np.zeros(shape, dtype=np.float64),
        deep_fill_fraction=np.zeros(shape, dtype=np.float64),
    )


def _box_sum(values: np.ndarray, radius: int) -> np.ndarray:
    """Sum over the ``(2*radius+1)``-square centred on every cell.

    Edge-padded rather than shrunk, so the result stays indexed by the column
    it describes and can be compared cell for cell against the heightmap. The
    padding repeats the border, which says "the region continues as it looks"
    -- the same reading of the region edge as :meth:`Terrain.slope`, where an
    unlooked-at neighbour is not a cliff.
    """
    if radius <= 0:
        return values.astype(np.int64)
    window = 2 * radius + 1
    padded = np.pad(values.astype(np.int64), radius, mode="edge")
    return _window_sum(padded, window, window)


def _shift(values: np.ndarray, axis: int, delta: int, fill) -> np.ndarray:
    """Value of the neighbour ``delta`` steps along ``axis``; ``fill`` outside."""
    shifted = np.full_like(values, fill)
    source: list[slice] = [slice(None)] * values.ndim
    target: list[slice] = [slice(None)] * values.ndim
    if delta > 0:
        source[axis] = slice(delta, None)
        target[axis] = slice(None, -delta)
    elif delta < 0:
        source[axis] = slice(None, delta)
        target[axis] = slice(-delta, None)
    shifted[tuple(target)] = values[tuple(source)]
    return shifted


__all__ = ["FoundationProfile", "Occupancy", "Terrain", "UNKNOWN_SURFACE"]
