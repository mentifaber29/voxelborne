"""Describing a site to a language model without ever naming a coordinate.

The abstract planning stage asks an LLM where a fishing village's warehouses
belong. To answer that it has to know something about the ground -- but the one
thing it must never learn is how to address it numerically, because a model
that can write ``x=-317`` will write ``x=-317``, and then a hundred rectangles,
a hillside and a road network are its problem instead of the solver's.

So the site arrives as a **closed vocabulary**: nine named sectors (thirds of
the region, ``nw`` through ``se``) and five named terrain features (``flat``,
``high``, ``low``, ``water_edge``, ``any``). Every one of them resolves back to
a concrete cell here, deterministically, against the real heightmap. A zone the
model places at ``water_edge`` in the ``nw`` gets a world anchor; a zone that
tried to name a coordinate does not parse.

The text this module produces is deterministic, which matters twice: it makes
the composition reproducible, and it lets the whole prompt be a cache key.
"""
from __future__ import annotations

from dataclasses import dataclass

import numpy as np

from settlement_planner.site import Terrain

#: Thirds of the region, indexed ``[x band][z band]``. West is -x, north is -z,
#: matching the repo's coordinate convention everywhere else.
_SECTOR_GRID: tuple[tuple[str, str, str], ...] = (
    ("nw", "w", "sw"),
    ("n", "centre", "s"),
    ("ne", "e", "se"),
)

#: Every sector name, in reading order for the prompt.
SECTORS: tuple[str, ...] = (
    "nw", "n", "ne",
    "w", "centre", "e",
    "sw", "s", "se",
)

#: Terrain preferences a zone may express. Deliberately few: each one has to be
#: a thing the heightmap can actually answer, and a vocabulary with twenty
#: near-synonyms only teaches the model to guess.
FEATURES: tuple[str, ...] = ("any", "flat", "high", "low", "water_edge")

#: Mean neighbour step at which the ``flat`` score reaches zero. Three blocks
#: of average step over a building-sized square is already ground you notice.
FLAT_REFERENCE = 3.0

#: How ``water_edge`` falls off: within four blocks is the waterfront, twenty
#: is "you can see it". Water columns themselves score low but not zero -- a
#: pier is a legitimate answer, just not the default one.
_WATER_BANDS: tuple[tuple[int, float], ...] = ((4, 1.0), (10, 0.6), (20, 0.25))
_ON_WATER_SCORE = 0.1

#: Score for a column nobody surveyed. Negative so it loses to every real
#: candidate without needing a second mask threaded through the resolver.
UNKNOWN_SCORE = -1.0

#: Ground one building of typical size and clearance takes up, for the "there
#: is room for about N buildings" line. Approximate on purpose: it exists to
#: stop a model asking for forty houses in a 64x64 clearing, not to budget.
_TYPICAL_PLOT_COLUMNS = 17 * 17


# --------------------------------------------------------------------- sectors


def _bands(length: int) -> tuple[tuple[int, int], ...]:
    """Split an axis into three, tolerating axes too short to split."""
    edges = [round(length * index / 3) for index in range(4)]
    return tuple((edges[index], edges[index + 1]) for index in range(3))


def sector_slices(shape: tuple[int, int], sector: str) -> tuple[slice, slice]:
    """The ``[x, z]`` slice a sector name covers."""
    for x_index, column in enumerate(_SECTOR_GRID):
        for z_index, name in enumerate(column):
            if name != sector:
                continue
            x_low, x_high = _bands(shape[0])[x_index]
            z_low, z_high = _bands(shape[1])[z_index]
            return (slice(x_low, x_high), slice(z_low, z_high))
    raise ValueError(f"unknown sector {sector!r}; expected one of {', '.join(SECTORS)}")


def sector_mask(shape: tuple[int, int], sector: str) -> np.ndarray:
    """Cells belonging to a sector. Empty for a region too small to split."""
    mask = np.zeros(shape, dtype=bool)
    mask[sector_slices(shape, sector)] = True
    return mask


def sector_centre(shape: tuple[int, int], sector: str) -> tuple[int, int]:
    """Middle cell of a sector, clamped into the region.

    A degenerate band (a region under three columns wide) still answers, with
    the nearest real cell: refusing would make a tiny test region unusable for
    a reason that has nothing to do with what is being tested.
    """
    x_slice, z_slice = sector_slices(shape, sector)
    x = (x_slice.start + x_slice.stop - 1) // 2 if x_slice.stop > x_slice.start else x_slice.start
    z = (z_slice.start + z_slice.stop - 1) // 2 if z_slice.stop > z_slice.start else z_slice.start
    return (min(max(x, 0), shape[0] - 1), min(max(z, 0), shape[1] - 1))


# -------------------------------------------------------------------- features


def feature_score(terrain: Terrain, feature: str) -> np.ndarray:
    """How well every column answers a terrain preference, in ``0..1``.

    Unsurveyed columns get :data:`UNKNOWN_SCORE` so they lose to everything
    real. The scores are relative to *this region*: the "high ground" of a
    valley floor is still the high ground of the valley floor, and a settlement
    is placed within the region it was surveyed for.
    """
    if feature not in FEATURES:
        raise ValueError(f"unknown feature {feature!r}; expected one of {', '.join(FEATURES)}")
    known = terrain.known
    score = np.zeros(terrain.shape, dtype=np.float64)

    if feature == "any":
        score[:] = 1.0
    elif feature == "flat":
        score = 1.0 - np.clip(terrain.roughness() / FLAT_REFERENCE, 0.0, 1.0)
    elif feature in {"high", "low"}:
        heights = terrain.surface[known]
        if heights.size == 0:
            score[:] = 0.0
        else:
            low, high = float(heights.min()), float(heights.max())
            span = high - low
            if span <= 0:
                # A perfectly level region has no high ground and no low
                # ground. Saying "everywhere equally" beats inventing a slope.
                score[:] = 0.5
            else:
                normalised = (terrain.surface.astype(np.float64) - low) / span
                score = normalised if feature == "high" else 1.0 - normalised
    elif feature == "water_edge":
        for radius, value in _WATER_BANDS:
            score = np.where((score == 0.0) & terrain.near_water(radius), value, score)
        score = np.where(terrain.water, _ON_WATER_SCORE, score)

    return np.where(known, np.clip(score, 0.0, 1.0), UNKNOWN_SCORE)


def feature_is_present(terrain: Terrain, feature: str) -> bool:
    """Whether the region actually offers this feature at all.

    ``water_edge`` in a region with no water resolves to *something* -- the
    resolver never refuses on terrain -- but the caller should be able to say
    so rather than quietly putting the harbour in a field.
    """
    if feature in {"any", "flat", "high", "low"}:
        return bool(terrain.known.any())
    return bool(terrain.water.any() and terrain.known.any())


# --------------------------------------------------------------------- summary


@dataclass(frozen=True)
class SectorReport:
    """What one ninth of the region looks like."""

    name: str
    columns: int
    known_fraction: float
    water_fraction: float
    height_low: int
    height_high: int
    roughness: float

    @property
    def character(self) -> str:
        """One word for the ground, so nine lines stay readable."""
        if self.known_fraction < 0.5:
            return "mostly unsurveyed"
        if self.water_fraction >= 0.5:
            return "open water"
        if self.roughness >= 2.0:
            return "steep"
        if self.roughness >= 0.8:
            return "rolling"
        return "flat"


@dataclass(frozen=True)
class SiteSummary:
    """Everything the composer tells an LLM about the ground.

    Deterministic from the terrain alone, which is what lets the whole system
    prompt take part in a cache key and what makes a composition reproducible
    from the survey.
    """

    shape: tuple[int, int]
    known_fraction: float
    water_fraction: float
    height_low: int
    height_high: int
    height_median: int
    roughness_median: float
    roughness_worst: int
    sectors: tuple[SectorReport, ...]
    features_present: tuple[str, ...]

    @property
    def room_for_buildings(self) -> int:
        """Roughly how many ordinary buildings the surveyed ground holds."""
        surveyed = self.known_fraction * self.shape[0] * self.shape[1]
        return max(0, int(surveyed // _TYPICAL_PLOT_COLUMNS))

    @classmethod
    def of(cls, terrain: Terrain) -> "SiteSummary":
        known = terrain.known
        heights = terrain.surface[known]
        rough = terrain.roughness()
        slope = terrain.slope()
        return cls(
            shape=terrain.shape,
            known_fraction=float(known.mean()) if known.size else 0.0,
            water_fraction=float(terrain.water.mean()) if terrain.water.size else 0.0,
            height_low=int(heights.min()) if heights.size else 0,
            height_high=int(heights.max()) if heights.size else 0,
            height_median=int(np.median(heights)) if heights.size else 0,
            roughness_median=float(np.median(rough[known])) if heights.size else 0.0,
            roughness_worst=int(slope[known].max()) if heights.size else 0,
            sectors=tuple(_sector_report(terrain, name) for name in SECTORS),
            features_present=tuple(
                name for name in FEATURES if feature_is_present(terrain, name)
            ),
        )

    def text(self) -> str:
        """The prompt section. No coordinates anywhere in it, by construction."""
        lines = [
            "SITE",
            f"  region      {self.shape[0]} x {self.shape[1]} blocks (x by z)",
            f"  surveyed    {self.known_fraction:.0%} of columns"
            " -- unsurveyed ground is never buildable",
            f"  height      {self.height_low}..{self.height_high}"
            f" (median {self.height_median})",
            f"  water       {self.water_fraction:.0%} of columns",
            f"  ground      typical step {self.roughness_median:.1f} blocks,"
            f" worst {self.roughness_worst}",
            f"  room for    roughly {self.room_for_buildings} ordinary buildings",
            "",
            "SECTORS -- thirds of the region. Name one to say roughly where.",
        ]
        for report in self.sectors:
            lines.append(
                f"  {report.name:<7}{report.character:<18}"
                f"height {report.height_low}..{report.height_high}"
                f"  water {report.water_fraction:.0%}"
                f"  surveyed {report.known_fraction:.0%}"
            )
        lines.extend(["", "TERRAIN FEATURES -- name one to say what kind of ground."])
        for feature in FEATURES:
            note = "" if feature in self.features_present else "   (NOT PRESENT in this region)"
            lines.append(f"  {feature:<12}{_FEATURE_DOC[feature]}{note}")
        return "\n".join(lines)


_FEATURE_DOC = {
    "any": "no preference; put it where the relations say",
    "flat": "the most level ground in the region",
    "high": "the highest ground in the region",
    "low": "the lowest ground in the region",
    "water_edge": "dry ground within a few blocks of water",
}


def _sector_report(terrain: Terrain, name: str) -> SectorReport:
    x_slice, z_slice = sector_slices(terrain.shape, name)
    known = terrain.known[x_slice, z_slice]
    surface = terrain.surface[x_slice, z_slice]
    water = terrain.water[x_slice, z_slice]
    rough = terrain.roughness()[x_slice, z_slice]
    heights = surface[known]
    return SectorReport(
        name=name,
        columns=int(known.size),
        known_fraction=float(known.mean()) if known.size else 0.0,
        water_fraction=float(water.mean()) if water.size else 0.0,
        height_low=int(heights.min()) if heights.size else 0,
        height_high=int(heights.max()) if heights.size else 0,
        roughness=float(rough[known].mean()) if heights.size else 0.0,
    )


__all__ = [
    "FEATURES",
    "SECTORS",
    "UNKNOWN_SCORE",
    "SectorReport",
    "SiteSummary",
    "feature_is_present",
    "feature_score",
    "sector_centre",
    "sector_mask",
    "sector_slices",
]
