"""How close a settlement's buildings stand: three levels, chosen when it is planned (ct21).

The owner, 2026-12-01, of the three towns built that day: the buildings stand
far apart. Two numbers made that so and neither was anybody's decision: the
ground a district was given for each building (21 by 21 blocks, whatever stood
there) and the free blocks kept round every plot (five). They are a level now,
and the model that plans the town or the settlement names it from what was
asked for; code keeps to it.

A level is three numbers, and each is used in exactly one place:

``ground``
    The side of the square of ground one building is given for a settlement's
    *first* area, before any building is planned (the layout's
    ``size_for_count``, the agent's ``squareFor``).
``clearance``
    The free blocks kept round a plot that names none of its own. A plot's own
    ``clearance`` always wins: a square that wants room, two houses that are
    to stand wall to wall.
``gap``
    What a planned building takes besides its footprint on each ground axis
    when the area is set anew for the buildings that were planned
    (``size_for_sizes``, the agent's ``sideFor``): its clearance and a way past.

Why these three sets:

``normal``
    21, 5, 6: the numbers of every settlement built before this round, kept as
    they were and the default when nothing is said. Five is the room a stock
    road three wide needs with a kerb each side.
``dense``
    16, 3, 4. Three is the narrowest gap a lane three wide passes through (the
    router keeps a road's whole width off every footprint), so a dense quarter
    is still one a person and a road get through; under it the buildings
    would have to be planned as rows, which nothing here does. A building of
    nine by nine then covers a third of its ground, where normal gives it a
    fifth.
``loose``
    27, 8, 9: room for a garden or a yard between two houses, and for a main
    street five wide with its kerbs anywhere between them.

The agent's side holds the same table (``DENSITIES`` in its
``src/build/packageTools.ts``); a test on each side holds the numbers.
"""
from __future__ import annotations

from dataclasses import dataclass

from settlement_planner.placement import DEFAULT_CLEARANCE


@dataclass(frozen=True)
class Density:
    name: str
    ground: int
    clearance: int
    gap: int
    #: What it looks like, for the models that choose it and are told it.
    look: str


DENSITIES: dict[str, Density] = {
    "dense": Density(
        "dense", 16, 3, 4,
        "buildings three blocks apart, lanes between them: an old town, a castle's bailey, a harbour front",
    ),
    "normal": Density(
        "normal", 21, DEFAULT_CLEARANCE, DEFAULT_CLEARANCE + 1,
        "five blocks apart, room for a road with its kerbs: a village",
    ),
    "loose": Density(
        "loose", 27, 8, 9,
        "eight blocks apart and more, gardens and yards between: farms, villas, outskirts",
    ),
}
DEFAULT_DENSITY = "normal"
#: A building of ordinary size (the composer's workshop), for "room for about N buildings".
ORDINARY_FOOTPRINT = 11


def density_of(name: str | None) -> Density:
    """The level by name; the default for none or for a name nobody knows (a row of an older planner)."""
    return DENSITIES.get(str(name or DEFAULT_DENSITY), DENSITIES[DEFAULT_DENSITY])


def validate_density(raw: object, path: str) -> str | None:
    """A model's or a caller's ``density``: None when it names none, else one of the three."""
    from settlement_planner.program import ProgramError

    if raw is None or raw == "":
        return None
    if not isinstance(raw, str) or raw.strip().lower() not in DENSITIES:
        raise ProgramError(f"{path}: one of {', '.join(DENSITIES)} is required, got {raw!r}")
    return raw.strip().lower()


def density_lines() -> str:
    """The three levels, one line each, for a prompt that offers the choice."""
    return "\n".join(f"             {d.name:<7}{d.look}" for d in DENSITIES.values())


__all__ = [
    "DEFAULT_DENSITY",
    "DENSITIES",
    "ORDINARY_FOOTPRINT",
    "Density",
    "density_lines",
    "density_of",
    "validate_density",
]
