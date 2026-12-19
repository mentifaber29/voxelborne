"""The settlement program: what an LLM is allowed to say about a town.

This is the settlement-scale sibling of ``building_inference.draft.dsl``. That
one describes one finished building; this one describes a whole settlement --
and the difference that matters is what it *cannot* express.

**There are no world coordinates in this schema.** A plot says which zone it
belongs to and how it relates to other plots; a zone says which third of the
region and what kind of ground it wants. Every one of those is a closed
vocabulary from :mod:`settlement_planner.site_summary`, resolved against the real
heightmap by :mod:`settlement_planner.zoning`. A model that tried to name a spot
would have nowhere to put the number.

That is not a stylistic preference. An LLM decides well that the smithy belongs
by the market; it does not hold a hundred rectangles, a hillside and a road
network in its head without contradicting itself. Splitting the job at exactly
this line is what lets the greedy solver stay deterministic and reproducible.

Validation is path-precise and repairable, like the draft DSL's: a message
names ``plots[7].size`` so the single repair retry has something to act on.
References and identifiers are **normalised before they are checked** -- a
program whose plot is ``"Market Square"`` and whose reference is
``"market-square"`` is one a person meant to work, and turning that into a paid
retry buys nothing.
"""
from __future__ import annotations

import re
from dataclasses import dataclass, field

from settlement_planner.placement import DEFAULT_CLEARANCE
from settlement_planner.site_summary import FEATURES, SECTORS

#: Bumped when the schema changes meaning. Part of the composition cache key,
#: so a spec change invalidates cached programs rather than replaying one that
#: was written against different rules.
# 4: a plot that names no clearance keeps five free blocks round it, not three.
# 5: a program has a density, and a plot that names no clearance keeps that density's.
PROGRAM_VERSION = 5

MAX_ZONES = 12
#: No ceiling of the planner's own (w14, the owner, 2026-11-30: a town of a
#: thousand buildings is its owner's to ask for, and the ground follows the
#: buildings). The number stands where a number has to stand, far above any
#: settlement; an operator may still bound a composition (max_composed_plots),
#: and a caller its own (max_plots). It was 64.
MAX_PLOTS = 1_000_000
MAX_RELATIONS = 4
MAX_LABELS = 8
MIN_AXIS = 4
MAX_AXIS = 64
#: A draft costs roughly a linear amount in its volume and the inference
#: service has its own ceiling; this one exists so a program cannot ask for a
#: single building that eats the whole budget.
MAX_VOLUME = 64 * 48 * 64
MAX_PROMPT = 1024
MAX_STYLE = 600

#: How far from a referenced zone a zone wants to sit, as a fraction of the
#: region's shorter side. Named rather than numeric for the same reason the
#: sectors are named: a number is a coordinate with extra steps.
DISTANCES: tuple[str, ...] = ("close", "medium", "far")

ROAD_MAX_WIDTH = 7
ROAD_MAX_LAMP_SPACING = 64
#: ct46: the lamps of a road style that says nothing about lamps. The castle
#: town of 2026-12-02 (town3-s7) was planned with no word on them, by the town
#: call and by both districts' calls: "lamp" omitted meant none, and read in
#: the world not one light stood outside its buildings; 359 of 1164 street
#: columns lay at block light 0, where a mob spawns. A street is lit unless
#: its plan says otherwise: an empty ``lamp`` (or ``lamp_spacing`` 0 with no
#: lamp named) is still no lamps, and is the model's or the owner's to say.
#: ct52: a lamp named with a spacing of 0 is lit all the same, every
#: :data:`DEFAULT_ROAD_LAMP_SPACING` (the owner, 2026-12-04, after town6-s7: the
#: town's plan said ``lamp: minecraft:lantern, lamp_spacing: 0`` and not one
#: lamp stood on a street, 96 of 490 street cells at block light 0).
DEFAULT_ROAD_LAMP = "minecraft:lantern"
DEFAULT_ROAD_LAMP_SPACING = 10
ENTRANCE_SIDES: tuple[str, ...] = ("auto", "north", "east", "south", "west")
ENTRANCE_ALIGNMENTS: tuple[str, ...] = ("left", "center", "right")
ROAD_SLOPE_MODES: tuple[str, ...] = ("auto", "blocks")

_SLUG_RUN = re.compile(r"[^a-z0-9]+")
_BLOCK_NAME = re.compile(r"^(?:[a-z0-9_]+:)?[a-z0-9_]+$")


class ProgramError(ValueError):
    """An invalid settlement program, with a path a repair retry can act on."""


def slug(text: str) -> str:
    """Normalise an identifier or a reference to one.

    Applied to keys *and* to every reference to one, so the two can never
    disagree about capitalisation or separator. Empty output is a validation
    error at the call site rather than a silent rename.
    """
    return _SLUG_RUN.sub("-", str(text).strip().lower()).strip("-")


@dataclass(frozen=True)
class ZoneWish:
    """A district, placed by description rather than by coordinate.

    ``feature`` and ``sector`` are the two independent things a zone can say
    about the ground: what kind, and roughly where. ``near`` puts it in
    relation to another zone, which is how "the craft quarter is just off the
    market" survives without either of them knowing where it is.
    """

    id: str
    feature: str = "any"
    sector: str | None = None
    near: str | None = None
    distance: str = "close"


@dataclass(frozen=True)
class EntranceIntent:
    """Where a building's one road-facing main entrance belongs.

    The composer may choose a facade and a coarse alignment, never a world
    coordinate. ``auto`` deliberately leaves only the facade to the terrain
    solver; the exact opening is still frozen before generation.
    """

    side: str = "auto"
    alignment: str = "center"


@dataclass(frozen=True)
class PlotWish:
    """One building the settlement wants, before it has a place.

    ``zone`` is the coarse answer and the relations are the fine one, in
    increasing strength: ``between`` beats ``near`` beats ``zone``. Only one of
    them can decide the anchor, so saying which wins is part of the contract
    rather than an implementation detail.
    """

    key: str
    prompt: str
    size: tuple[int, int, int]
    #: Local Y of the main walkable floor. 1 leaves one foundation layer;
    #: larger values reserve real below-grade space for cellars and crypts.
    grade_y: int = 1
    entrance: EntranceIntent = field(default_factory=EntranceIntent)
    #: Whether this building joins the road network. False is for the things a
    #: path cannot reach and should not try to: a moored boat, an airship, a
    #: lighthouse on its own rock. Such a plot leaves the road graph entirely
    #: and stops having to prove its door is reachable, which is what let it
    #: block a release before this existed. Default True, because a building
    #: nobody can walk to is the exception.
    connect: bool = True
    zone: str | None = None
    near: tuple[str, ...] = ()
    away_from: tuple[str, ...] = ()
    between: tuple[str, str] | None = None
    priority: int = 0
    clearance: int = DEFAULT_CLEARANCE
    labels: tuple[str, ...] = ()


#: Material value meaning "match the ground this road is laid on".
#:
#: Resolved in :func:`settlement_planner.paving.resolve_road_style`, because the
#: paver is the only stage holding real blocks: the survey carries heights,
#: water and editability and has never seen a block id. A style may mix the
#: two freely -- an explicit surface with automatic slabs is a legal answer.
AUTO = "auto"


@dataclass(frozen=True)
class RoadStyle:
    """What paths are made of. Route and width are geometry, this is taste.

    The route of a road is not something to invent -- it follows from where the
    buildings ended up and what the ground does between them. What it is *made*
    of is exactly the kind of decision a model should make, so it is the only
    part of a road the program carries.

    A material may also be :data:`AUTO`, which defers the decision to the one
    stage that can see blocks. Gravel is a fine forest path and a poor desert
    one; the survey knows heights and water and nothing about sand, so the
    paver resolves it against the ground each segment is actually laid on.
    That is the default, because a settlement whose roads match the ground
    they cross is the answer more often than any single block is.
    """

    surface: str = AUTO
    edge: str = ""
    width: int = 3
    lamp: str = ""
    lamp_spacing: int = 0
    #: ``auto`` smooths isolated one-block transitions with slabs and longer
    #: runs with stairs. ``blocks`` keeps ordinary jumpable one-block steps.
    slope_mode: str = "auto"
    slab: str = AUTO
    stairs: str = AUTO


@dataclass(frozen=True)
class SettlementProgram:
    """A validated settlement program: the whole output of the abstract stage."""

    style: str = ""
    zones: tuple[ZoneWish, ...] = ()
    plots: tuple[PlotWish, ...] = ()
    roads: RoadStyle = field(default_factory=RoadStyle)
    #: ct21: how close its buildings stand (:mod:`settlement_planner.density`): the
    #: composition's own choice, or what its caller gave it (a town's district).
    density: str = "normal"

    @property
    def zone_ids(self) -> tuple[str, ...]:
        return tuple(zone.id for zone in self.zones)

    @property
    def plot_keys(self) -> tuple[str, ...]:
        return tuple(plot.key for plot in self.plots)


# ------------------------------------------------------------------ validation


def validate_program(
    raw: object,
    *,
    max_plots: int = MAX_PLOTS,
    external_keys: frozenset[str] = frozenset(),
    density: str | None = None,
) -> SettlementProgram:
    """Turn a parsed LLM reply into a program, or say precisely what is wrong.

    ``density`` is the level the caller decided (a town's district); None
    leaves it to the reply's own ``density``, and to normal where it names
    none. A plot that names no ``clearance`` keeps that level's.

    ``max_plots`` is the caller's ceiling on top of :data:`MAX_PLOTS`; a
    settlement is a real amount of money and the operator gets to bound it.

    ``external_keys`` are buildings that already stand. A relation may name
    one -- "the new warehouse next to the old mill" is what extending a
    settlement *means*, and the system prompt offers it, so refusing it here
    would be the schema breaking a promise the prompt made and charging a
    repair retry for it. They are not nodes in the cycle check because they
    cannot depend on anything: they exist.
    """
    if not isinstance(raw, dict):
        raise ProgramError(f"program must be a JSON object, got {type(raw).__name__}")

    from settlement_planner.density import density_of, validate_density

    style = _string(raw.get("style", ""), "style", limit=MAX_STYLE, allow_empty=True)
    # The caller's level stands whatever the reply says: a district is planned on
    # ground that was sized for it.
    level = density_of(density or validate_density(raw.get("density"), "density"))
    zones = _zones(raw.get("zones", []))
    known_zones = {zone.id for zone in zones}
    plots = _plots(
        raw.get("plots"), known_zones, max_plots=max_plots, external_keys=external_keys,
        clearance=level.clearance,
    )
    roads = validate_road_style(raw.get("roads"))

    unknown = sorted(set(raw) - {"style", "density", "zones", "plots", "roads"})
    if unknown:
        raise ProgramError(
            f"program has unknown field(s): {', '.join(unknown)};"
            " allowed are style, density, zones, plots, roads"
        )
    return SettlementProgram(style=style, zones=zones, plots=plots, roads=roads, density=level.name)


def _zones(raw: object) -> tuple[ZoneWish, ...]:
    if raw is None:
        return ()
    if not isinstance(raw, list):
        raise ProgramError(f"zones must be a list, got {type(raw).__name__}")
    if len(raw) > MAX_ZONES:
        raise ProgramError(f"zones: at most {MAX_ZONES} zones, got {len(raw)}")

    zones: list[ZoneWish] = []
    seen: set[str] = set()
    for index, entry in enumerate(raw):
        path = f"zones[{index}]"
        if not isinstance(entry, dict):
            raise ProgramError(f"{path} must be an object, got {type(entry).__name__}")
        identifier = slug(_string(entry.get("id"), f"{path}.id", limit=64))
        if not identifier:
            raise ProgramError(f"{path}.id must contain letters or digits")
        if identifier in seen:
            raise ProgramError(f"{path}.id: duplicate zone id {identifier!r}")
        seen.add(identifier)

        feature = _choice(entry.get("feature", "any"), f"{path}.feature", FEATURES)
        sector_raw = entry.get("sector")
        sector = (
            None
            if sector_raw in (None, "", "any")
            else _choice(sector_raw, f"{path}.sector", SECTORS)
        )
        near_raw = entry.get("near")
        near = None if near_raw in (None, "") else slug(_string(near_raw, f"{path}.near", limit=64))
        distance = _choice(entry.get("distance", "close"), f"{path}.distance", DISTANCES)
        # The agent repository's round znote1: a zone had a free "note" for the model's own reasoning, at most 200
        # characters. Nothing read it but the dashboard's Program tab, and on 2026-12-15 every one of ten
        # compositions was asked twice because a note ran longer (228 to 378 characters, the limit never told).
        # The field is no longer offered; a note the model writes all the same, and the ones in stored programs,
        # are let through and dropped, whatever their length or type.
        _reject_unknown(entry, path, {"id", "feature", "sector", "near", "distance", "note"})
        zones.append(
            ZoneWish(
                id=identifier,
                feature=feature,
                sector=sector,
                near=near,
                distance=distance,
            )
        )

    for index, zone in enumerate(zones):
        if zone.near is None:
            continue
        if zone.near not in seen:
            raise ProgramError(
                f"zones[{index}].near: no zone {zone.near!r};"
                f" known zones are {', '.join(sorted(seen)) or '(none)'}"
            )
        if zone.near == zone.id:
            raise ProgramError(f"zones[{index}].near: a zone cannot be near itself")
    cycle = _find_cycle({zone.id: (zone.near,) if zone.near else () for zone in zones})
    if cycle:
        raise ProgramError(
            f"zones: near forms a cycle ({' -> '.join(cycle)});"
            " a zone chain has to end at one that stands on its own"
        )
    return tuple(zones)


def _plots(
    raw: object,
    known_zones: set[str],
    *,
    max_plots: int,
    external_keys: frozenset[str] = frozenset(),
    clearance: int = DEFAULT_CLEARANCE,
) -> tuple[PlotWish, ...]:
    if not isinstance(raw, list) or not raw:
        raise ProgramError("plots must be a non-empty list of buildings")
    ceiling = min(int(max_plots), MAX_PLOTS)
    if len(raw) > ceiling:
        raise ProgramError(f"plots: at most {ceiling} buildings, got {len(raw)}")

    plots: list[PlotWish] = []
    seen: set[str] = set()
    for index, entry in enumerate(raw):
        path = f"plots[{index}]"
        if not isinstance(entry, dict):
            raise ProgramError(f"{path} must be an object, got {type(entry).__name__}")
        key = slug(_string(entry.get("key"), f"{path}.key", limit=64))
        if not key:
            raise ProgramError(f"{path}.key must contain letters or digits")
        if key in seen:
            raise ProgramError(f"{path}.key: duplicate plot key {key!r}")
        seen.add(key)

        zone_raw = entry.get("zone")
        zone = None if zone_raw in (None, "") else slug(_string(zone_raw, f"{path}.zone", limit=64))
        if zone is not None and zone not in known_zones:
            raise ProgramError(
                f"{path}.zone: no zone {zone!r};"
                f" declare it in zones or drop the field"
                f" (known: {', '.join(sorted(known_zones)) or 'none'})"
            )
        between_raw = entry.get("between")
        between: tuple[str, str] | None = None
        if between_raw not in (None, [], ()):
            names = _references(between_raw, f"{path}.between", limit=2)
            if len(names) != 2:
                raise ProgramError(
                    f"{path}.between: needs exactly two plot keys, got {len(names)}"
                )
            between = (names[0], names[1])

        _reject_unknown(
            entry,
            path,
            {
                "key", "prompt", "size", "zone", "near", "away_from", "between",
                "priority", "clearance", "labels", "grade_y", "entrance", "connect",
            },
        )
        size = _size(entry.get("size"), f"{path}.size")
        grade_y = _integer(entry.get("grade_y", 1), f"{path}.grade_y", 0, size[1] - 3)
        plots.append(
            PlotWish(
                key=key,
                prompt=_string(entry.get("prompt"), f"{path}.prompt", limit=MAX_PROMPT),
                size=size,
                grade_y=grade_y,
                entrance=_entrance(entry.get("entrance"), f"{path}.entrance"),
                zone=zone,
                near=_references(entry.get("near"), f"{path}.near", limit=MAX_RELATIONS),
                away_from=_references(
                    entry.get("away_from"), f"{path}.away_from", limit=MAX_RELATIONS
                ),
                between=between,
                priority=_integer(entry.get("priority", 0), f"{path}.priority", -100, 100),
                clearance=_integer(entry.get("clearance", clearance), f"{path}.clearance", 0, 64),
                connect=_flag(entry.get("connect", True), f"{path}.connect"),
                labels=_labels(entry.get("labels"), f"{path}.labels"),
            )
        )

    reachable = seen | set(external_keys)
    for index, plot in enumerate(plots):
        for field_name, references in (
            ("near", plot.near),
            ("away_from", plot.away_from),
            ("between", plot.between or ()),
        ):
            for reference in references:
                if reference == plot.key:
                    raise ProgramError(
                        f"plots[{index}].{field_name}: a building cannot reference itself"
                    )
                if reference not in reachable:
                    known = ", ".join(sorted(reachable))
                    raise ProgramError(
                        f"plots[{index}].{field_name}: no building {reference!r};"
                        f" known are {known}"
                    )
    # Only the anchor-deciding relations can deadlock, and only within this
    # program: a plot placed "between" two others needs both of them to exist
    # first, while a building that already stands is never waiting on anything.
    # `away_from` is a cost rather than an anchor, so a mutual pair of them is
    # resolvable and is left alone.
    cycle = _find_cycle(
        {plot.key: tuple(plot.near) + tuple(plot.between or ()) for plot in plots}
    )
    if cycle:
        raise ProgramError(
            f"plots: near/between form a cycle ({' -> '.join(cycle)});"
            " at least one building in a chain has to stand on its zone alone"
        )
    return tuple(plots)


def _flag(raw: object, path: str) -> bool:
    """A strict boolean. ``"true"`` is a string and a model that wrote one has
    guessed at the schema rather than read it, so say so instead of coercing."""
    if isinstance(raw, bool):
        return raw
    raise ProgramError(f"{path} must be true or false, got {type(raw).__name__}")


def _entrance(raw: object, path: str) -> EntranceIntent:
    if raw is None:
        return EntranceIntent()
    if isinstance(raw, str):
        return EntranceIntent(side=_choice(raw, path, ENTRANCE_SIDES))
    if not isinstance(raw, dict):
        raise ProgramError(f"{path} must be an object, got {type(raw).__name__}")
    _reject_unknown(raw, path, {"side", "alignment"})
    return EntranceIntent(
        side=_choice(raw.get("side", "auto"), f"{path}.side", ENTRANCE_SIDES),
        alignment=_choice(
            raw.get("alignment", "center"),
            f"{path}.alignment",
            ENTRANCE_ALIGNMENTS,
        ),
    )


def validate_road_style(raw: object) -> RoadStyle:
    """Validate one road style, wherever it came from.

    Public because it has two callers with the same rules and no reason to
    have two implementations of them: the composer's program, and a style
    edited by hand in the planner UI. A block typed into a form is held to
    exactly what a model's is -- a namespaced id or :data:`AUTO`, never prose.
    """
    if raw is None:
        return RoadStyle(lamp=DEFAULT_ROAD_LAMP, lamp_spacing=DEFAULT_ROAD_LAMP_SPACING)
    if not isinstance(raw, dict):
        raise ProgramError(f"roads must be an object, got {type(raw).__name__}")
    _reject_unknown(
        raw,
        "roads",
        {
            "surface", "edge", "width", "lamp", "lamp_spacing",
            "slope_mode", "slab", "stairs",
        },
    )
    # ct46: what is left out is the default, a lit street; what is said holds
    # (an empty lamp: none; a spacing of 0 with no lamp named: none). One of the
    # two said and the other left out: the other follows it.
    lamp = _block(
        raw.get("lamp", "" if raw.get("lamp_spacing", None) == 0 else DEFAULT_ROAD_LAMP),
        "roads.lamp",
        allow_empty=True,
    )
    lamp_spacing = _integer(
        raw.get("lamp_spacing", 0 if raw.get("lamp", None) == "" else DEFAULT_ROAD_LAMP_SPACING),
        "roads.lamp_spacing",
        0,
        ROAD_MAX_LAMP_SPACING,
    )
    if lamp and lamp_spacing == 0:
        # ct52: a lamp named is a lamp wanted; a spacing of 0 beside it is no spacing said.
        lamp_spacing = DEFAULT_ROAD_LAMP_SPACING
    return RoadStyle(
        surface=_block(raw.get("surface", AUTO), "roads.surface", allow_auto=True),
        edge=_block(raw.get("edge", ""), "roads.edge", allow_empty=True, allow_auto=True),
        width=_integer(raw.get("width", 3), "roads.width", 1, ROAD_MAX_WIDTH),
        lamp=lamp,
        lamp_spacing=lamp_spacing,
        slope_mode=_choice(
            raw.get("slope_mode", "auto"), "roads.slope_mode", ROAD_SLOPE_MODES
        ),
        slab=_block(raw.get("slab", AUTO), "roads.slab", allow_auto=True),
        stairs=_block(raw.get("stairs", AUTO), "roads.stairs", allow_auto=True),
    )


# --------------------------------------------------------------------- pieces


def _string(value: object, path: str, *, limit: int, allow_empty: bool = False) -> str:
    if value is None and allow_empty:
        return ""
    if not isinstance(value, str):
        raise ProgramError(f"{path} must be a string, got {type(value).__name__}")
    text = value.strip()
    if not text and not allow_empty:
        raise ProgramError(f"{path} must not be empty")
    if len(text) > limit:
        raise ProgramError(f"{path} is {len(text)} characters, at most {limit} allowed")
    return text


def _choice(value: object, path: str, allowed) -> str:
    text = str(value).strip().lower()
    if text not in allowed:
        raise ProgramError(f"{path}: {value!r} is not one of {', '.join(allowed)}")
    return text


def _integer(value: object, path: str, low: int, high: int) -> int:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise ProgramError(f"{path} must be a number, got {type(value).__name__}")
    if isinstance(value, float) and value != int(value):
        raise ProgramError(f"{path} must be a whole number, got {value}")
    number = int(value)
    if not low <= number <= high:
        raise ProgramError(f"{path} must be {low}..{high}, got {number}")
    return number


def _size(value: object, path: str) -> tuple[int, int, int]:
    if not isinstance(value, (list, tuple)) or len(value) != 3:
        raise ProgramError(f"{path} must be [x, y, z] in blocks")
    axes = tuple(_integer(item, f"{path}[{axis}]", MIN_AXIS, MAX_AXIS) for axis, item in enumerate(value))
    volume = axes[0] * axes[1] * axes[2]
    if volume > MAX_VOLUME:
        raise ProgramError(
            f"{path}: {axes[0]}x{axes[1]}x{axes[2]} is {volume} blocks,"
            f" at most {MAX_VOLUME} allowed"
        )
    return axes  # type: ignore[return-value]


def _references(value: object, path: str, *, limit: int) -> tuple[str, ...]:
    if value in (None, "", [], ()):
        return ()
    if isinstance(value, str):
        value = [value]
    if not isinstance(value, (list, tuple)):
        raise ProgramError(f"{path} must be a list of building keys")
    if len(value) > limit:
        raise ProgramError(f"{path}: at most {limit} references, got {len(value)}")
    names: list[str] = []
    for index, item in enumerate(value):
        name = slug(_string(item, f"{path}[{index}]", limit=64))
        if not name:
            raise ProgramError(f"{path}[{index}] must contain letters or digits")
        if name not in names:
            names.append(name)
    return tuple(names)


def _labels(value: object, path: str) -> tuple[str, ...]:
    if value in (None, "", [], ()):
        return ()
    if isinstance(value, str):
        value = [value]
    if not isinstance(value, (list, tuple)):
        raise ProgramError(f"{path} must be a list of short words")
    if len(value) > MAX_LABELS:
        raise ProgramError(f"{path}: at most {MAX_LABELS} labels, got {len(value)}")
    return tuple(
        _string(item, f"{path}[{index}]", limit=48) for index, item in enumerate(value)
    )


def _block(
    value: object, path: str, *, allow_empty: bool = False, allow_auto: bool = False
) -> str:
    text = _string(value, path, limit=64, allow_empty=allow_empty)
    if not text:
        return ""
    lowered = text.lower()
    if allow_auto and lowered == AUTO:
        # Deliberately before the namespace rule: `auto` is not a block and
        # `minecraft:auto` is not one either.
        return AUTO
    if not _BLOCK_NAME.match(lowered):
        raise ProgramError(
            f"{path}: {text!r} is not a block id;"
            " use a plain name like 'gravel' or 'minecraft:gravel'"
        )
    return lowered if ":" in lowered else f"minecraft:{lowered}"


def _reject_unknown(entry: dict, path: str, allowed: set[str]) -> None:
    unknown = sorted(set(entry) - allowed)
    if unknown:
        raise ProgramError(
            f"{path} has unknown field(s): {', '.join(unknown)};"
            f" allowed are {', '.join(sorted(allowed))}"
        )


def _find_cycle(edges: dict[str, tuple[str, ...]]) -> list[str] | None:
    """A cycle in a reference graph, named in order, or ``None``.

    Reported rather than merely detected: "near/between form a cycle" is not
    something a repair retry can fix, but "market -> smithy -> market" is.
    """
    colour: dict[str, int] = {}
    stack: list[str] = []

    def walk(node: str) -> list[str] | None:
        colour[node] = 1
        stack.append(node)
        for neighbour in edges.get(node, ()):
            if neighbour not in edges:
                continue
            if colour.get(neighbour, 0) == 1:
                return stack[stack.index(neighbour):] + [neighbour]
            if colour.get(neighbour, 0) == 0:
                found = walk(neighbour)
                if found:
                    return found
        stack.pop()
        colour[node] = 2
        return None

    for node in edges:
        if colour.get(node, 0) == 0:
            found = walk(node)
            if found:
                return found
    return None


__all__ = [
    "validate_road_style",
    "DISTANCES",
    "ENTRANCE_ALIGNMENTS",
    "ENTRANCE_SIDES",
    "MAX_PLOTS",
    "MAX_ZONES",
    "PROGRAM_VERSION",
    "PlotWish",
    "EntranceIntent",
    "ProgramError",
    "RoadStyle",
    "ROAD_SLOPE_MODES",
    "SettlementProgram",
    "ZoneWish",
    "slug",
    "validate_program",
]
