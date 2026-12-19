"""The abstract planning stage: one settlement prompt, one LLM call, a program.

    "a fishing village, about twenty buildings, market in the middle,
     warehouses by the water"

goes in; a validated :class:`~settlement_planner.program.SettlementProgram` comes
out, and :mod:`settlement_planner.zoning` turns it into coordinates. This module
is the seam between them: it builds the prompt, makes the call, validates the
reply, and buys one repair retry before giving up.

**The model is never shown a coordinate and has nowhere to write one.** The
site arrives as nine named sectors and five named terrain features; the schema
has no numeric position field at all. That is the design and not a guardrail
bolted on afterwards -- a model that could write ``x=-317`` would be asked to
keep a hundred rectangles, a hillside and a road network consistent, which is
the one thing it is worse at than the greedy solver downstream.

**Every plot prompt has to stand alone.** The build stage that turns a plot
into blocks is a separate service and a separate LLM call; it never sees this
program, its zones or its style line. A prompt that says "same materials as the
others" describes something the reader cannot see, so the directives ask for
the style to be repeated into each one. That costs a few hundred output tokens
and removes a whole class of buildings that do not match their village.
"""
from __future__ import annotations

import json
import logging
import time
from dataclasses import dataclass, field

from settlement_planner.llm import (
    LlmError,
    LlmReply,
    PlannerLlm,
    brief,
    extract_json_object,
)
from building_inference.draft.block_policy import composer_directive
from settlement_planner.density import DENSITIES, density_lines, density_of
from settlement_planner.placement import DEFAULT_CLEARANCE
from settlement_planner.program import (
    DISTANCES,
    ENTRANCE_ALIGNMENTS,
    ENTRANCE_SIDES,
    MAX_PLOTS,
    MAX_ZONES,
    MAX_AXIS,
    MIN_AXIS,
    PROGRAM_VERSION,
    ProgramError,
    SettlementProgram,
    validate_program,
)
from settlement_planner.site import Terrain
from settlement_planner.site_summary import FEATURES, SECTORS, SiteSummary

LOGGER = logging.getLogger("pipeline.planner.composer")


#: A complete program using every field, printed into the system prompt.
#: Kept as data rather than as prose so a test can validate the example the
#: model is shown: an example that does not parse teaches the wrong schema, and
#: counting braces is not the same as checking.
EXAMPLE_PROGRAM: dict = {
    "style": "Weathered spruce and thatch, cobble footings, small shuttered windows.",
    "zones": [
        {"id": "harbour", "feature": "water_edge"},
        {"id": "market", "feature": "flat", "sector": "centre"},
        {"id": "outskirts", "feature": "any", "near": "market", "distance": "far"},
    ],
    "plots": [
        {
            "key": "market-square",
            "prompt": (
                "An open market square: a flat cobble plaza with a spruce well head in "
                "the middle, four thatched market stalls of weathered spruce with open "
                "fronts, hanging lanterns, crates and barrels."
            ),
            "size": [18, 6, 18],
            "grade_y": 1,
            "entrance": {"side": "south", "alignment": "center"},
            "zone": "market",
            "priority": 10,
            "clearance": 7,
            "labels": ["market", "public"],
        },
        {
            "key": "net-loft",
            "prompt": (
                "A long fishing warehouse on the waterfront, one room from end to end: "
                "weathered spruce walls on a cobble footing, wide plank doors in the "
                "long side facing the water, thatched roof, hanging nets and stacked "
                "barrels inside."
            ),
            "size": [11, 10, 26],
            "zone": "harbour",
            "priority": 6,
            "labels": ["warehouse"],
        },
        {
            "key": "smithy",
            "prompt": (
                "A village smithy of weathered spruce over cobble, one open forge bay "
                "with a chimney of stone bricks, an anvil, a slack tub and a lean-to "
                "roof of thatch over the fuel store."
            ),
            "size": [11, 8, 11],
            "zone": "market",
            "near": ["market-square"],
            "priority": 5,
        },
        {
            "key": "tannery",
            "prompt": (
                "An L-shaped tannery of weathered spruce: the workshop along the north "
                "side, a low wing down the west side, and in the corner between them "
                "an open yard with drying racks and cobble vats sunk into the ground. "
                "Low thatched roofs, slatted walls."
            ),
            "size": [16, 7, 13],
            "zone": "outskirts",
            "away_from": ["market-square"],
            "priority": 4,
        },
        {
            "key": "cottage-1",
            "prompt": (
                "A small fisher's cottage: weathered spruce walls on a cobble footing, "
                "a steep thatched roof, one shuttered window, a plank door and a "
                "boat hook by the step."
            ),
            "size": [8, 7, 9],
            "between": ["market-square", "net-loft"],
            "priority": 1,
            "labels": ["house"],
        },
    ],
    "roads": {
        "surface": "minecraft:gravel",
        "edge": "minecraft:cobblestone",
        "width": 3,
        "lamp": "minecraft:lantern",
        "lamp_spacing": 12,
    },
}


class ComposeFailed(ProgramError):
    """The model answered twice and neither answer was a settlement.

    Carries what the attempts cost, which is the whole reason it exists rather
    than a bare ``ProgramError``. The tokens were spent before anyone knew the
    reply was unusable, and a budget that only learned about successful calls
    could be overrun indefinitely by a model that kept failing. Same rule the
    inference service learned the hard way for the draft stage: report spend
    when it happens, not when it works out.
    """

    def __init__(
        self,
        reason: str,
        *,
        model: str = "",
        input_tokens: int = 0,
        output_tokens: int = 0,
        attempts: int = 0,
    ) -> None:
        super().__init__(reason)
        self.reason = reason
        self.model = model
        self.input_tokens = int(input_tokens)
        self.output_tokens = int(output_tokens)
        self.attempts = int(attempts)

    @property
    def total_tokens(self) -> int:
        return self.input_tokens + self.output_tokens


@dataclass(frozen=True)
class Composition:
    """One run of the abstract stage, with everything needed to explain it.

    The prompts are kept because a composition that produced a strange town is
    a thing someone will want to read afterwards, and because they carry no
    secret: keys live in the provider and never reach here.
    """

    program: SettlementProgram
    system_prompt: str
    user_prompt: str
    raw: dict = field(default_factory=dict)
    model: str = ""
    input_tokens: int = 0
    output_tokens: int = 0
    attempts: int = 1
    repaired: bool = False
    #: The validator message the repair retry was asked to fix, if there was one.
    repair_reason: str = ""

    @property
    def total_tokens(self) -> int:
        return int(self.input_tokens) + int(self.output_tokens)


def compose_settlement(
    llm: PlannerLlm,
    terrain: Terrain,
    prompt: str,
    *,
    max_plots: int = MAX_PLOTS,
    existing_keys: tuple[str, ...] = (),
    materials: str = "any",
    area_follows: bool = False,
    density: str | None = None,
) -> Composition:
    """Ask for a settlement program and return a validated one.

    ``density`` (ct21) is how close the buildings stand when the caller has
    decided it (a town's district, an area sized for it); None leaves the
    choice to this call's own answer.

    One repair retry, exactly as the draft stage does: the rejected reply and
    the validator's message go back as a continued conversation. A second
    failure raises -- there is no partial settlement worth salvaging the way a
    building with one broken decoration is worth salvaging, because a program
    with a broken plot is a town missing a building, and asking again is
    cheap next to generating one.
    """
    summary = SiteSummary.of(terrain)
    system = build_system_prompt(
        summary, max_plots=max_plots, existing_keys=existing_keys, materials=materials,
        area_follows=area_follows, density=density,
    )
    user = build_user_prompt(prompt)
    # The prompt offers these as things a relation may point at, so the
    # validator has to accept them. A schema that refused what the prompt just
    # promised would charge a repair retry for following instructions.
    external = frozenset(existing_keys)

    started = time.monotonic()
    LOGGER.info(
        "composing a settlement: %r, at most %s buildings, %s standing, site %sx%s",
        brief(prompt, 160),
        max_plots,
        len(existing_keys),
        *summary.shape,
    )

    reply = llm.complete(system=system, user=user)
    raw, error = _parse(reply)
    if error is None:
        try:
            program = validate_program(raw, max_plots=max_plots, external_keys=external, density=density)
        except ProgramError as invalid:
            error = str(invalid)
        else:
            LOGGER.info(
                "composed %s buildings in %s zones, %s tokens, %.1fs",
                len(program.plots),
                len(program.zones),
                reply.total_tokens,
                time.monotonic() - started,
            )
            return _composition(program, system, user, raw, [reply])

    # Path-precise and therefore actionable, which is the whole reason the
    # validator reports a path: `plots[7].size` says what to look at.
    LOGGER.warning("settlement program rejected, repairing once: %s", brief(error, 300))
    repair = llm.complete(
        system=system, user=user, previous_response=reply.text, previous_error=error
    )
    replies = [reply, repair]
    repaired_raw, repair_error = _parse(repair)
    if repair_error is None:
        try:
            # ct1: with the buildings that stand, as the first answer was held to. Without
            # them a repaired program that pointed at one (as the prompt offers) was refused.
            program = validate_program(repaired_raw, max_plots=max_plots, external_keys=external, density=density)
        except ProgramError as invalid:
            repair_error = str(invalid)
        else:
            LOGGER.info(
                "composed %s buildings in %s zones after one repair, %s tokens, %.1fs",
                len(program.plots),
                len(program.zones),
                sum(item.total_tokens for item in replies),
                time.monotonic() - started,
            )
            return _composition(
                program, system, user, repaired_raw, replies, repair_reason=error or ""
            )
    # The tokens are gone whether or not the answer was usable, so the cost is
    # part of the failure rather than a separate discovery.
    LOGGER.error(
        "settlement program still invalid after one repair, %s tokens spent for nothing: %s",
        sum(item.total_tokens for item in replies),
        brief(repair_error, 300),
    )
    raise ComposeFailed(
        f"settlement program invalid after one repair: {repair_error}",
        model=repair.model or reply.model,
        input_tokens=sum(item.input_tokens for item in replies),
        output_tokens=sum(item.output_tokens for item in replies),
        attempts=len(replies),
    )


def _parse(reply: LlmReply) -> tuple[dict, str | None]:
    try:
        return extract_json_object(reply.text), None
    except LlmError as error:
        return {}, str(error)


def _composition(
    program: SettlementProgram,
    system: str,
    user: str,
    raw: dict,
    replies: list[LlmReply],
    *,
    repair_reason: str = "",
) -> Composition:
    return Composition(
        program=program,
        system_prompt=system,
        user_prompt=user,
        raw=raw,
        # The last reply names the model that actually answered; the counts sum
        # over every call, because a repair retry is spent money too.
        model=replies[-1].model,
        input_tokens=sum(reply.input_tokens for reply in replies),
        output_tokens=sum(reply.output_tokens for reply in replies),
        attempts=len(replies),
        repaired=len(replies) > 1,
        repair_reason=repair_reason,
    )


# ---------------------------------------------------------------------- prompt


def build_user_prompt(prompt: str) -> str:
    text = str(prompt).strip()
    if not text:
        raise ValueError("a settlement needs a prompt to be planned from")
    return f"Plan this settlement:\n{text}"


def build_system_prompt(
    summary: SiteSummary,
    *,
    max_plots: int = MAX_PLOTS,
    existing_keys: tuple[str, ...] = (),
    materials: str = "any",
    area_follows: bool = False,
    density: str | None = None,
) -> str:
    """The whole contract, deterministic from the site, the materials level and the density.

    The level goes to this model too, not only to the drafter: it writes the
    buildings' prompts, and a prompt that asks for coral trim leaves the
    drafter to choose between the request and the rule.
    """
    ceiling = min(int(max_plots), MAX_PLOTS)
    parts = [
        _ROLE,
        summary.text(),
        _schema_section(ceiling, density),
        "EXAMPLE -- a complete, valid program:",
        json.dumps(EXAMPLE_PROGRAM, indent=2),
        _directives(summary, ceiling, area_follows),
    ]
    limits = composer_directive(materials)
    if limits:
        parts.append("11. " + limits)
    if existing_keys:
        parts.append(
            "ALREADY STANDING -- these buildings exist and keep their ground.\n"
            "Do not re-plan them and do not reuse their keys. You may point at\n"
            "them with near/away_from/between exactly as you would your own.\n"
            "  " + ", ".join(sorted(existing_keys))
        )
    parts.append(_OUTPUT_CONTRACT)
    return "\n\n".join(parts)


_ROLE = """\
You are the settlement planner for a Minecraft world. You decide WHAT gets
built and roughly WHERE it belongs. You do not decide exact positions, and you
cannot: there is no coordinate field in the schema below, and a separate
deterministic solver fits every building onto the real heightmap afterwards.

You are good at deciding that the smithy belongs by the market and that a
fishing village needs net lofts on the waterfront. You are bad at holding a
hundred rectangles, a hillside and a road network in your head at once. The
split below is drawn exactly along that line, so describe intent and let the
solver do the geometry."""


def _density_field(density: str | None) -> str:
    """The schema's word on density: the choice, or what was chosen for this settlement."""
    if density is None:
        return f"""\
density (one of: {', '.join(DENSITIES)}; optional, default normal)
        How close the buildings stand. It sets the free blocks kept round
        every plot that names no clearance of its own. Take it from what the
        description asks for; where it says nothing, normal.
{density_lines().replace('             ', '          ')}"""
    level = density_of(density)
    return f"""\
density This settlement is planned {level.name}, and that is decided: {level.look}.
        A plot that names no clearance keeps {level.clearance} free blocks round it."""


def _schema_section(max_plots: int, density: str | None = None) -> str:
    clearance = density_of(density).clearance if density else DEFAULT_CLEARANCE
    default = (
        f"default {clearance}"
        if density
        else "default by the density (" + ", ".join(f"{d.name} {d.clearance}" for d in DENSITIES.values()) + ")"
    )
    return f"""\
SCHEMA -- one JSON object with these fields.

style   (string, optional)
        The shared look of the settlement in one sentence. See the note under
        DIRECTIVES: this string is for you, not for the build stage.

{_density_field(density)}

zones   (list, at most {MAX_ZONES}, optional)
        Districts. Each is placed by description, never by position.
          id        short slug, unique                  e.g. "harbour"
          feature   one of: {', '.join(FEATURES)}
          sector    one of: {', '.join(SECTORS)}        optional
          near      the id of another zone              optional
          distance  one of: {', '.join(DISTANCES)}      default "close"
        Zone references must not form a cycle.

plots   (list, {_plot_count(max_plots)}, required)
        One entry per building.
          key         short slug, unique                e.g. "net-loft"
          prompt      one finished building, described in full (see DIRECTIVES)
          size        [x, y, z] in blocks, each {MIN_AXIS}..{MAX_AXIS}; x runs east-west, z
                      north-south, y includes the roof. The box round the
                      whole building: x and z need not be alike
          grade_y     local y of the main walkable floor; default 1
                      use 1 for a footing, 4..8 for a cellar/crypt
          entrance    the main road-facing opening; optional object:
                        side       one of: {', '.join(ENTRANCE_SIDES)}
                        alignment  one of: {', '.join(ENTRANCE_ALIGNMENTS)}
                      use auto when terrain and the road network should choose
          zone        id of one of your zones           optional
          near        up to 4 other plot keys           optional
          away_from   up to 4 other plot keys           optional
          between     exactly 2 other plot keys         optional
          connect     true/false; default true. false takes the building out
                      of the road network entirely -- use it for something a
                      path cannot reach and should not try to: a moored boat,
                      an anchored airship, a rock with a beacon on it
          priority    -100..100, higher gets the better ground; default 0
          clearance   free blocks kept around it, 0..64; {default}.
                      A lane needs 3 to pass, a road with its kerbs {DEFAULT_CLEARANCE}; go
                      below 3 only for buildings meant to stand wall to wall,
                      above the default for a square or a hall that wants room
          labels      up to 8 short words               optional
        A plot's position comes from the STRONGEST relation it gives:
        between beats near beats zone. Giving all three says only the first.
        near/between must not form a cycle; away_from may.

roads   (object, optional)
        What paths are made of. Their route is geometry and is computed, not
        chosen -- this is only the material.
          surface       block id, e.g. "minecraft:gravel"
          edge          block id for the kerb, or omit
          width         1..7; default 3
          lamp          block id placed along the road; default minecraft:lantern,
                        "" for a road with no lamps
          lamp_spacing  blocks between lamps; default 10
          slope_mode    "auto" for slabs/stairs, "blocks" for jumpable steps
          slab           slab block used for isolated one-block transitions
          stairs         stair block used for consecutive height changes"""


def _plot_count(max_plots: int) -> str:
    """"1..12" under a caller's ceiling, "1 or more" where there is none."""
    return f"1..{max_plots}" if max_plots < MAX_PLOTS else "1 or more"


def _room_directive(room: int, max_plots: int, area_follows: bool) -> str:
    """Directive 5: what the ground holds, and whose problem that is.

    Where the area is fixed (a plan drawn in the dashboard), more buildings
    than it holds stay unplaced, so the composer is told the room. Where the
    ground follows the buildings (w14: an agent's settlement, whose area is
    made larger for what finds no place), it plans what was asked for.
    """
    most = f" You may use at most {max_plots}." if max_plots < MAX_PLOTS else ""
    if area_follows:
        return (
            "5.  Plan every building the description asks for, each at its proper size:\n"
            "    the ground follows the buildings here. The area surveyed now is only a\n"
            "    first guess and is made larger for what finds no place, so never leave a\n"
            f"    building out and never make one smaller for want of room.{most}"
        )
    limit = f", and you may use\n    at most {max_plots}" if max_plots < MAX_PLOTS else ""
    return (
        f"5.  There is room here for roughly {room} ordinary buildings{limit}. Asking for\n"
        "    more than the ground holds leaves the surplus unplaced and the plan unable\n"
        "    to start."
    )


def _directives(summary: SiteSummary, max_plots: int, area_follows: bool = False) -> str:
    room = summary.room_for_buildings
    room_directive = _room_directive(room, max_plots, area_follows)
    return f"""\
DIRECTIVES

1.  NEVER write a coordinate. There is no field for one. Say "water_edge",
    "sector: nw", "near the market" -- the solver resolves all of it against
    the real ground.

2.  Every plot prompt must STAND ALONE. A separate build stage (json dsl) turns it into
    blocks and never sees this program, this style line, or the other plots.
    "in the same style as the others" describes nothing it can read. Write the
    materials, the roof, the openings and the interior into each prompt, every
    time. Two or three sentences each.

3.  Repeat the shared style in every prompt. That is what makes a village look
    like one village rather than a sample catalogue.

4.  Size things honestly. A cottage is around 8x7x9, a workshop 11x8x11, a
    hall 16x12x14, a warehouse 11x10x26. The y axis is total height including
    everything below and above grade. `grade_y` is the local Y of the solid
    entrance/main-floor layer: use 1 for an ordinary building (local y=0 is
    its footing), and 4..8 only when the prompt explicitly asks for a cellar,
    crypt or other underground level. Include that depth in size Y and leave
    at least 3 blocks above grade for a player to walk.

    Size a building by what the description asks of it, never by how much
    ground is left. Where it names no size, a building a player lives or works
    in takes one of the sizes above; "hut" and "small" then mean the low end
    of them (7x6x7 to 9x7x9: the walls take two blocks of every side, and a
    room under five across holds a door and little else). Something smaller,
    a shed, a stall, a one-room hut of four or five blocks, is right when the
    description asks for something that small, and only then. When the ground
    has no room for every building at its size, keep the sizes: what finds no
    place is reported and the area can be made larger.

    Give every building the footprint of what it is, not a square of one
    size. x and z are free of each other. Much is long and narrow: a
    warehouse, a barn, a longhouse, a stable, a ropewalk, a row of stalls
    (9x7x24, 7x6x30). Some is broad: a hall, a church with its nave. A tower
    is small and tall (7x18x7). A building with a wing, an L or a U, or with
    a yard of its own takes the box round all of it and SAYS its shape in
    its prompt ("L-shaped: the main range along the north side, a wing down
    the west side, a walled yard in the corner between them"): the build
    stage draws any shape inside its box and reads nothing but the prompt.
    Choose which way a long building lies (x east-west, z north-south):
    along the water or the street it belongs to, and not all the same way.

    Every building has exactly one main entrance. Use `entrance.side` when its
    facade matters to the design, otherwise use `auto`. The separate build
    stage receives the resolved exact opening and must keep it walkable.

{room_directive}

6.  Give the settlement's focal building the highest priority. Priority is
    what decides who gets the good flat ground when two buildings want it.

7.  Use zones for districts and relations for individual buildings. A zone is
    worth declaring when several buildings share a reason to be somewhere; a
    single smithy by the market is just `near: ["market-square"]`.

8.  Rough and sloping ground is fine and needs no avoiding. The build stage is
    told what the box is standing in and the model blends it into the ground.
    Unsurveyed ground is the one exception and the solver refuses it outright,
    so prefer sectors that are actually surveyed.

9.  Water is buildable ground, not a wall. The SECTORS table above says how
    wet each third of the region is; a sector at "open water" can carry a
    stilt house, a boathouse, a pier or a mill, and the solver will put a
    building there when that is what the relations ask for. When you mean a
    building to stand on water, write that into its prompt -- piles or stilts,
    a deck, a plank walkway, no cellar and no stone plinth -- because the
    build stage designs from the prompt and the water will otherwise get a
    farmhouse foundation dropped into it. A building at the shore reaches the
    road on its landward side by itself; one out in the water is reached by a
    bridge the planner sites and builds for you.

10. Vary the buildings. Twenty entries with the same prompt produce twenty
    identical houses, which is what a street should not look like."""


_OUTPUT_CONTRACT = """\
OUTPUT

Reply with EXACTLY one JSON object and nothing else -- no prose before it, no
explanation after it, no code fence. Every field you use must be one of those
listed above; an unknown field is rejected."""


__all__ = [
    "EXAMPLE_PROGRAM",
    "PROGRAM_VERSION",
    "ComposeFailed",
    "Composition",
    "build_system_prompt",
    "build_user_prompt",
    "compose_settlement",
]
