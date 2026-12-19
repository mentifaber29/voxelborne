"""The town above the settlements: one prompt, one LLM call, a list of districts.

    "a harbour town of about 160 buildings: a market in the middle, the
     harbour to the south, a craft quarter, and houses up the hill"

goes in; a validated :class:`TownProgram` comes out. It names no building. Each
district is a settlement of a size the composer (:mod:`settlement_planner.composer`)
plans in one answer, and that is the whole reason this stage exists: a town of
a thousand buildings does not fit one answer, twenty-five districts of forty do,
and the list of twenty-five is a small answer of its own.

What makes it one town and not twenty-five villages is carried here and repeated
into every district's composition: the style line, the main road, and which
district lies against which. The model writes no coordinate here either. A
district says which other district it lies against and on which side; the
rectangles are :mod:`settlement_planner.town_layout`'s.

Round ct1 of the agent repository (its ``docs/plans/town-districts.md``).
"""
from __future__ import annotations

import json
import logging
import time
from dataclasses import dataclass, field, replace

from settlement_planner.density import DEFAULT_DENSITY, DENSITIES, density_lines, validate_density
from settlement_planner.llm import LlmError, LlmReply, PlannerLlm, brief, extract_json_object
from settlement_planner.program import (
    MAX_STYLE,
    ProgramError,
    RoadStyle,
    slug,
    validate_road_style,
)
from settlement_planner.town_layout import MAX_PROPORTION
from settlement_planner.town_wall import MAX_HEIGHT, MIN_HEIGHT, WallStyle, validate_wall

LOGGER = logging.getLogger("pipeline.planner.town")

#: The buildings one district holds unless its operator says otherwise: about
#: 8,000 tokens of the composer's answer (half of what the planner allows by
#: default), and a square of about 135 blocks, which one bot standing in its
#: middle has loaded with room to spare.
DISTRICT_PLOTS = 40
#: A district of one building is a building. Two are the least a road joins.
MIN_DISTRICT_PLOTS = 2
#: The town call's own answer has to fit too: 150 tokens a district.
MAX_DISTRICTS = 80
MAX_CHARACTER = 700
MAX_TITLE = 60
SIDES: tuple[str, ...] = ("north", "east", "south", "west")
#: How far the districts' numbers may be off what the description asked for,
#: as a share of it. A model that is asked for 160 and plans 150 has planned
#: the town; one that plans 90 has not.
COUNT_TOLERANCE = 0.1

#: The main road when the town names none: wider than a lane, same family.
MAIN_ROAD_WIDTH = 5


@dataclass(frozen=True)
class DistrictWish:
    """One district, before it has ground.

    ``near`` and ``side`` say where it lies: against that district, on that
    side of it. The first district has neither; it is the heart, and the place
    the town was asked for is its middle.
    """

    key: str
    title: str
    character: str
    buildings: int
    near: str | None = None
    side: str | None = None
    #: ct21: this district's own density where it differs from the town's; None: the town's.
    density: str | None = None
    #: ct22: its ground's shape, east-west to north-south: (1, 1) a square, (2, 1) twice as wide as deep.
    proportion: tuple[int, int] = (1, 1)


@dataclass(frozen=True)
class TownProgram:
    """A validated town: the whole output of the town call."""

    style: str
    districts: tuple[DistrictWish, ...]
    main_road: RoadStyle = field(default_factory=lambda: RoadStyle(width=MAIN_ROAD_WIDTH))
    #: ct19: the wall round the town, when the description asks for one. Its line is code's
    #: (:mod:`settlement_planner.town_wall`); the call decides only that it is, of what and how high.
    wall: WallStyle | None = None
    #: ct21: how close the town's buildings stand (:mod:`settlement_planner.density`).
    density: str = DEFAULT_DENSITY

    @property
    def buildings(self) -> int:
        return sum(district.buildings for district in self.districts)

    def district(self, key: str) -> DistrictWish | None:
        return next((d for d in self.districts if d.key == key), None)


class TownFailed(ProgramError):
    """The model answered twice and neither answer was a town; with what it cost."""

    def __init__(self, reason: str, *, model: str = "", input_tokens: int = 0, output_tokens: int = 0, attempts: int = 0) -> None:
        super().__init__(reason)
        self.reason = reason
        self.model = model
        self.input_tokens = int(input_tokens)
        self.output_tokens = int(output_tokens)
        self.attempts = int(attempts)


@dataclass(frozen=True)
class TownComposition:
    """One run of the town call, with what explains it and what it cost."""

    program: TownProgram
    system_prompt: str
    user_prompt: str
    raw: dict = field(default_factory=dict)
    model: str = ""
    input_tokens: int = 0
    output_tokens: int = 0
    attempts: int = 1
    repaired: bool = False
    repair_reason: str = ""


# ------------------------------------------------------------------ validation


def validate_town(
    raw: object,
    *,
    buildings: int | None = None,
    district_plots: int = DISTRICT_PLOTS,
) -> TownProgram:
    """Turn a parsed reply into a town, or say precisely what is wrong.

    ``buildings`` is what the description asked for in all; the districts'
    numbers have to come to it within :data:`COUNT_TOLERANCE`. ``district_plots``
    is the most one district may hold.
    """
    if not isinstance(raw, dict):
        raise ProgramError(f"town must be a JSON object, got {type(raw).__name__}")
    unknown = sorted(set(raw) - {"style", "density", "main_road", "wall", "districts"})
    if unknown:
        raise ProgramError(
            f"town has unknown field(s): {', '.join(unknown)}; allowed are style, density, main_road, wall, districts"
        )
    density = validate_density(raw.get("density"), "density") or DEFAULT_DENSITY
    style = raw.get("style", "")
    if not isinstance(style, str) or not style.strip():
        raise ProgramError("style: one sentence on the town's shared look is required")
    if len(style) > MAX_STYLE:
        raise ProgramError(f"style: at most {MAX_STYLE} characters, got {len(style)}")

    try:
        main_road = validate_road_style(raw.get("main_road"))
    except ProgramError as invalid:
        raise ProgramError(str(invalid).replace("roads", "main_road")) from invalid
    if "main_road" not in raw or not isinstance(raw.get("main_road"), dict) or "width" not in raw["main_road"]:
        main_road = replace(main_road, width=MAIN_ROAD_WIDTH)

    wall = validate_wall(raw.get("wall"))

    entries = raw.get("districts")
    if not isinstance(entries, list) or not entries:
        raise ProgramError("districts: a list of one or more districts is required")
    if len(entries) > MAX_DISTRICTS:
        raise ProgramError(f"districts: at most {MAX_DISTRICTS}, got {len(entries)}")

    districts: list[DistrictWish] = []
    seen: set[str] = set()
    for index, entry in enumerate(entries):
        path = f"districts[{index}]"
        if not isinstance(entry, dict):
            raise ProgramError(f"{path}: must be an object")
        extra = sorted(set(entry) - {"key", "title", "character", "buildings", "near", "side", "density", "proportion"})
        if extra:
            raise ProgramError(
                f"{path}: unknown field(s) {', '.join(extra)}; allowed are key, title, character, buildings, near,"
                " side, density, proportion"
            )
        key = slug(entry.get("key", ""))
        if not key or len(key) > 40:
            raise ProgramError(f"{path}.key: a short slug is required, e.g. \"harbour\"")
        if key in seen:
            raise ProgramError(f"{path}.key: {key!r} is used twice")
        seen.add(key)
        title = entry.get("title", key)
        if not isinstance(title, str) or not title.strip() or len(title) > MAX_TITLE:
            raise ProgramError(f"{path}.title: a name of at most {MAX_TITLE} characters")
        character = entry.get("character", "")
        if not isinstance(character, str) or len(character.strip()) < 20:
            raise ProgramError(
                f"{path}.character: say what stands in this district and how it differs, in two or three sentences"
            )
        if len(character) > MAX_CHARACTER:
            raise ProgramError(f"{path}.character: at most {MAX_CHARACTER} characters, got {len(character)}")
        count = entry.get("buildings")
        if isinstance(count, bool) or not isinstance(count, int):
            raise ProgramError(f"{path}.buildings: a whole number is required")
        if count < MIN_DISTRICT_PLOTS or count > district_plots:
            raise ProgramError(
                f"{path}.buildings: {MIN_DISTRICT_PLOTS}..{district_plots} buildings in one district, got {count};"
                " split a larger district in two that lie against each other"
            )
        near = entry.get("near")
        side = entry.get("side")
        if index == 0:
            if near is not None or side is not None:
                raise ProgramError(f"{path}: the first district is the town's heart and has no near and no side")
        else:
            if not isinstance(near, str) or not slug(near):
                raise ProgramError(f"{path}.near: the key of the district it lies against is required")
            near = slug(near)
            if near not in seen or near == key:
                raise ProgramError(
                    f"{path}.near: {near!r} is not a district listed before this one"
                    f" (listed so far: {', '.join(k for k in seen if k != key)})"
                )
            if side not in SIDES:
                raise ProgramError(f"{path}.side: one of {', '.join(SIDES)} is required, got {side!r}")
        districts.append(
            DistrictWish(
                key=key,
                title=title.strip(),
                character=character.strip(),
                buildings=int(count),
                near=near if index else None,
                side=side if index else None,
                density=validate_density(entry.get("density"), f"{path}.density"),
                proportion=_proportion(entry.get("proportion"), f"{path}.proportion"),
            )
        )

    total = sum(d.buildings for d in districts)
    if buildings is not None:
        slack = max(2, round(buildings * COUNT_TOLERANCE))
        if abs(total - buildings) > slack:
            raise ProgramError(
                f"districts: their buildings come to {total}, the town was asked for {buildings};"
                f" change the districts' numbers, or add or drop a district, to come within {slack} of it"
            )
    return TownProgram(
        style=style.strip(), districts=tuple(districts), main_road=main_road, wall=wall, density=density
    )


def _proportion(raw: object, path: str) -> tuple[int, int]:
    """A district's ``proportion``: two whole numbers 1..MAX_PROPORTION, east-west then north-south."""
    if raw is None:
        return (1, 1)
    numbers = list(raw) if isinstance(raw, (list, tuple)) else []
    if len(numbers) != 2 or any(
        isinstance(n, bool) or not isinstance(n, int) or not 1 <= n <= MAX_PROPORTION for n in numbers
    ):
        raise ProgramError(
            f"{path}: two whole numbers 1..{MAX_PROPORTION} are required, east-west then north-south"
            f" (e.g. [2, 1] for a district twice as wide as it is deep), got {raw!r}"
        )
    return (int(numbers[0]), int(numbers[1]))


# -------------------------------------------------------------------- the call


def compose_town(
    llm: PlannerLlm,
    prompt: str,
    *,
    buildings: int | None = None,
    district_plots: int = DISTRICT_PLOTS,
    materials: str = "any",
    ground: str = "",
) -> TownComposition:
    """Ask for a town's districts and return a validated program; one repair retry.

    ``ground`` is what is known of the ground round the town's place
    (:func:`ground_text`), or "" where nothing is.
    """
    system = build_town_system_prompt(buildings=buildings, district_plots=district_plots, materials=materials, ground=ground)
    user = build_town_user_prompt(prompt, buildings)
    started = time.monotonic()
    LOGGER.info("planning a town: %r, %s buildings, at most %s a district", brief(prompt, 160), buildings, district_plots)

    def attempt(reply: LlmReply) -> tuple[TownProgram | None, dict, str | None]:
        try:
            raw = extract_json_object(reply.text)
        except LlmError as error:
            return None, {}, str(error)
        try:
            return validate_town(raw, buildings=buildings, district_plots=district_plots), raw, None
        except ProgramError as invalid:
            return None, raw, str(invalid)

    reply = llm.complete(system=system, user=user)
    program, raw, error = attempt(reply)
    replies = [reply]
    reason = ""
    if program is None:
        LOGGER.warning("town rejected, repairing once: %s", brief(error, 300))
        reason = error or ""
        repair = llm.complete(system=system, user=user, previous_response=reply.text, previous_error=error)
        replies.append(repair)
        program, raw, error = attempt(repair)
        if program is None:
            raise TownFailed(
                f"town invalid after one repair: {error}",
                model=repair.model or reply.model,
                input_tokens=sum(r.input_tokens for r in replies),
                output_tokens=sum(r.output_tokens for r in replies),
                attempts=len(replies),
            )
    LOGGER.info(
        "a town of %s buildings in %s districts, %s tokens, %.1fs",
        program.buildings,
        len(program.districts),
        sum(r.total_tokens for r in replies),
        time.monotonic() - started,
    )
    return TownComposition(
        program=program,
        system_prompt=system,
        user_prompt=user,
        raw=raw,
        model=replies[-1].model,
        input_tokens=sum(r.input_tokens for r in replies),
        output_tokens=sum(r.output_tokens for r in replies),
        attempts=len(replies),
        repaired=len(replies) > 1,
        repair_reason=reason,
    )


#: A complete town, printed into the system prompt and validated by a test:
#: an example that does not parse teaches the wrong schema.
EXAMPLE_TOWN: dict = {
    "style": "Weathered spruce and cobblestone, steep roofs of dark planks, lanterns on fence posts.",
    "main_road": {
        "surface": "minecraft:cobblestone",
        "edge": "minecraft:stone_bricks",
        "width": 5,
        "lamp": "minecraft:lantern",
        "lamp_spacing": 10,
    },
    "districts": [
        {
            "key": "market",
            "title": "Market quarter",
            "buildings": 14,
            "character": (
                "The town's heart: an open market square with stalls and a well, the town hall,"
                " an inn, and shops with living rooms above them. The densest and tallest part."
            ),
        },
        {
            "key": "harbour",
            "title": "Harbour",
            "buildings": 18,
            "near": "market",
            "side": "south",
            "character": (
                "Warehouses, net lofts, a fish market, boat sheds and low fishers' cottages along"
                " the water. Rougher than the market: more cobblestone, plain plank walls."
            ),
        },
        {
            "key": "craft",
            "title": "Craft quarter",
            "buildings": 16,
            "near": "market",
            "side": "east",
            "character": (
                "A smithy, a tannery, a cooper, a potter, workshops with yards behind them and"
                " the workers' houses between. Chimneys of stone bricks."
            ),
        },
    ],
}


def build_town_user_prompt(prompt: str, buildings: int | None) -> str:
    text = str(prompt).strip()
    if not text:
        raise ValueError("a town needs a description to be planned from")
    asked = f"\nIt is to have {buildings} buildings in all." if buildings else ""
    return f"Plan this town's districts:\n{text}{asked}"


def ground_text(summary) -> str:
    """The ground round a town's place for the town call: nine thirds by name, what each is like.

    The site summary's own sectors (:mod:`settlement_planner.site_summary`): the
    heart lies in the centre third, a district to the north of it in ``n``. No
    coordinate, as everywhere.
    """
    lines = [
        "GROUND -- what is known of the ground round the town's place, in thirds",
        "(centre: where the heart lies; n, e, s, w and the corners: round it).",
    ]
    for report in summary.sectors:
        lines.append(f"  {report.name:<7}{report.character:<18}water {report.water_fraction:.0%}  surveyed {report.known_fraction:.0%}")
    return "\n".join(lines)


def build_town_system_prompt(*, buildings: int | None, district_plots: int = DISTRICT_PLOTS, materials: str = "any", ground: str = "") -> str:
    """The whole contract of the town call, deterministic from its three numbers."""
    from building_inference.draft.block_policy import composer_directive

    total = (
        f"3.  The districts' buildings have to come to {buildings} in all, the number the town was asked for."
        if buildings
        else "3.  Give every district the number of buildings its character needs."
    )
    parts = [
        _TOWN_ROLE,
        _town_schema(district_plots),
        "EXAMPLE -- a complete, valid town:",
        json.dumps(EXAMPLE_TOWN, indent=2),
        f"""\
DIRECTIVES

1.  Name NO building and NO coordinate. A district's character says what kind
    of buildings stand there and what sets it apart; the buildings themselves
    are planned afterwards, district by district, by a planner that reads
    your style line and that district's character and nothing else of yours.

2.  A district holds {MIN_DISTRICT_PLOTS} to {district_plots} buildings. What is larger becomes two
    districts that lie against each other ("Old town" and "New town",
    "Upper harbour" and "Lower harbour"), each with a character of its own.

{total}

4.  The first district is the heart: the town's place is its middle. Every
    other district lies against one listed before it (near) on one side of
    that one (side: north is -z, east is +x). Put next to each other what
    belongs together, and keep the town compact: a district on each side of
    the heart before a second ring.

5.  One style line holds the town together: the materials, the roofs, the
    one or two details every building shares. A district's character may
    shift it (rougher, richer, lower, more stone), not replace it.

6.  The main road is the town's: every district's main streets are made of
    it, and they meet at the districts' edges. Choose blocks a builder comes
    by in quantity (cobblestone, stone bricks, gravel, planks).""",
        _TOWN_WALL,
    ]
    if composer_directive(materials):
        # The level of the plan (survival where agents build by hand), in this call's own
        # words: the composer's directive speaks of plot prompts, and there are none here.
        parts.append(
            "8.  MATERIALS: the town is put up by hand in survival. In the style, the main road and\n"
            "    a wall name only blocks a player gathers, crafts or smelts with ordinary tools (wood and\n"
            "    planks, stone and its bricks, cobblestone, sandstone, bricks, terracotta, wool,\n"
            "    glass), nothing that takes silk touch or costs a boss or a monument."
        )
    if ground:
        number = 9 if composer_directive(materials) else 8
        parts.append(
            ground
            + "\n\n"
            + f"{number}.  Lay the districts out for this ground. A district lies in the third on its side\n"
            "    of the heart (side north: n). What belongs by the water (a harbour, boat sheds,\n"
            "    mills) goes to a third with water; houses, workshops and farms go to dry ground,\n"
            "    never into a third that is open water. Where the description asks for something\n"
            "    the ground does not have, keep to the ground. \"mostly unsurveyed\" is ground\n"
            "    nobody has seen: prefer the thirds that are known."
        )
    parts.append(_TOWN_OUTPUT)
    return "\n\n".join(parts)


_TOWN_ROLE = """\
You are the town planner for a Minecraft world. You decide which DISTRICTS a
town has, what each is like, how many buildings each holds and which lies
against which. You do not plan buildings and you do not place anything: every
district is planned in detail afterwards by a settlement planner, and code
lays the districts out side by side on the real ground and joins their main
streets at the edges they share."""


_TOWN_WALL = """\
7.  A town wall is one thing round the whole town, and code builds it: one
    closed wall along the town's outer edge, a tower at each corner, a gate
    where a main street leaves. Give the town `wall` when the description
    asks for a wall, ramparts or fortifications round it, and only then. No
    district's character names a town wall, a wall tower or a gatehouse, and
    no district plans a piece of it: pieces planned by districts do not meet."""


def _town_schema(district_plots: int) -> str:
    return f"""\
SCHEMA -- one JSON object with these fields.

style      (string, required)
           The shared look of the whole town in one sentence. It is repeated
           into every district's plan, so name materials and roofs.

density    (one of: {', '.join(DENSITIES)}; optional, default normal)
           How close the buildings stand: the ground a district is given and
           the room between its buildings. From the description, else normal.
{density_lines()}

main_road  (object, optional)
           What the main streets are made of.
             surface       block id, e.g. "minecraft:cobblestone"
             edge          block id for the kerb, or omit
             width         3..7; default {MAIN_ROAD_WIDTH}
             lamp          block id placed along the road; default minecraft:lantern,
                           "" for a road with no lamps
             lamp_spacing  blocks between lamps; default 10

wall       (object, optional)
           Only for a town that is to have a wall round it.
             material      block id of a full block, e.g. "minecraft:stone_bricks"
             height        {MIN_HEIGHT}..{MAX_HEIGHT}: blocks from the ground to the wall walk

districts  (list, 1..{MAX_DISTRICTS}, required)
           The heart first, then outward.
             key        short slug, unique                 e.g. "harbour"
             title      its name                           e.g. "Harbour"
             buildings  {MIN_DISTRICT_PLOTS}..{district_plots}
             character  two or three sentences: what stands here, what it is
                        for, how it differs from the rest of the town
             near       key of a district listed before it   (not the first)
             side       one of: {', '.join(SIDES)}           (not the first)
             density    this district's own, only where it differs from the
                        town's (a dense old town with loose outskirts)
             proportion [east-west, north-south], whole numbers 1..{MAX_PROPORTION}; default
                        [1, 1], a square. [2, 1] is twice as wide as deep,
                        [1, 3] a strip running north-south: for what is long
                        by nature (a quay, a street of workshops)"""


_TOWN_OUTPUT = """\
OUTPUT

Reply with EXACTLY one JSON object and nothing else -- no prose before it, no
explanation after it, no code fence. Every field you use must be one of those
listed above; an unknown field is rejected."""


def district_prompt(
    program: TownProgram,
    key: str,
    *,
    town_name: str,
    gates: dict[str, str] | None = None,
    wall_sides: list[str] | None = None,
) -> str:
    """What the settlement composer is asked for one district.

    Made by code from the town: the composer's contract is unchanged, and the
    district's plan reads as a settlement's does. ``gates`` are the sides the
    main streets enter on, by the neighbour's title ("south": "Market quarter"),
    in the composer's own vocabulary of sectors; no coordinate leaves here.
    ``wall_sides`` are the sides that are the town's edge as the districts lie
    (ct19), told only for a town with a wall.
    """
    district = program.district(key)
    if district is None:
        raise KeyError(key)
    others = [d.title for d in program.districts if d.key != key]
    lines = [
        f"{district.title}, a district of the town {town_name}: {district.buildings} buildings.",
        district.character,
        f"The town's shared style, which every building here keeps: {program.style}",
    ]
    if others:
        lines.append(
            f"The town's other districts ({', '.join(others[:12])}) are planned separately: plan only this district's"
            " own buildings, and nothing that belongs to another."
        )
    for side, neighbour in (gates or {}).items():
        lines.append(
            f"A main street enters in the middle of the {side} edge, from {neighbour}: what trades with the rest of"
            f" the town or welcomes travellers belongs towards that side (sector {_SECTOR_OF_SIDE.get(side, 'centre')})."
        )
    if program.wall is not None:
        sides = list(wall_sides or [])
        where = (
            f"along this district's {_listed(sides)} edge{'s' if len(sides) > 1 else ''}"
            if sides
            else "past this district, which lies inside it"
        )
        lines.append(
            f"The town wall ({program.wall.material.removeprefix('minecraft:').replace('_', ' ')},"
            f" {program.wall.height} blocks high, with its towers and gates) is planned and built for the whole town"
            f" by code and runs {where}: plan no wall, wall tower, gatehouse or other piece of the town wall here,"
            f" and no building that is part of it or leans on it. All {district.buildings} buildings stand inside it."
        )
    lines.append(
        "Give the district's focal building (its square, hall or largest workshop) the highest priority: the main"
        " streets lead to it."
    )
    return "\n".join(lines)


_SECTOR_OF_SIDE = {"north": "n", "east": "e", "south": "s", "west": "w"}


def _listed(words: list[str]) -> str:
    return words[0] if len(words) == 1 else f"{', '.join(words[:-1])} and {words[-1]}"


__all__ = [
    "COUNT_TOLERANCE",
    "DISTRICT_PLOTS",
    "EXAMPLE_TOWN",
    "MAX_DISTRICTS",
    "SIDES",
    "DistrictWish",
    "TownComposition",
    "TownFailed",
    "TownProgram",
    "build_town_system_prompt",
    "build_town_user_prompt",
    "compose_town",
    "district_prompt",
    "ground_text",
    "validate_town",
]
