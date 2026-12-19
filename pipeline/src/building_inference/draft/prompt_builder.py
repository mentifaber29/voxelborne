"""Builds the system/user prompts for the LLM drafter.

The system prompt is ordered for provider-side prompt caching: everything that
is identical across requests comes FIRST (the role header, the DSL spec with
one mini example per op, the unrestricted Minecraft-id contract and the build
directives), and only then the per-request tail (the box contract with the
actual size and grade, the world context, the entrance the road planner fixed).
:class:`SystemPrompt` keeps the two apart so a provider can put its cache
breakpoint exactly on that boundary -- which is why the box contract sits at
the END of the prompt rather than where a reader would expect it. It is still
stated before the model answers, and recency arguably helps it.

The user message is the raw build prompt from the manifest plus its labels.
Offline candidate generation may append a semantics-neutral, stable diversity
nonce and trusted inference-safe revision guidance; nothing model- or
token-specific ever leaks into it.

The drafter writes the **finished** build, not a massing sketch. Downstream,
deterministic code composes it with terrain and fixes placements; nothing adds
detail or substitutes materials after this prompt.
"""
from __future__ import annotations

import hashlib
import json
from dataclasses import dataclass
from typing import Sequence

from building_inference.draft.block_policy import materials_directive
from building_inference.draft.dsl import MAX_PLACE_CELLS, MAX_ROLES, MIN_ROLES

_DSL_SPEC = """\
## Output format (strict)
Reply with EXACTLY one JSON object and nothing else: no prose, no markdown
fences, no comments, no trailing text. Top level:

{{"name": "<short title>",
 "size": [<X>, <Y>, <Z>],
 "grade_y": <only when the Box contract states one>,
 "palette_roles": {{"<role>": "<block name>", ...}},
 "ops": [ ... ]}}

- "size" must repeat the build box size from the "## Box contract" section at
  the very end of this prompt, exactly as it is written there.
- "grade_y" is required only when that same section states one; then it must
  be exactly the value given there. Omit the key otherwise.
- "palette_roles" declares {min_roles}-{max_roles} roles; every "block" (and scatter "on")
  value in ops names one of your roles, or "air" (always allowed, never declared).

## Ops (applied in order; later ops overwrite earlier ones)
- {{"type": "fill_box", "min": [1,0,1], "max": [6,3,6], "block": "wall"}}
  Fills the whole box (min/max inclusive).
- {{"type": "hollow_box", "min": [1,0,1], "max": [10,6,10], "block": "wall", "wall_thickness": 1}}
  Walls, floor and ceiling of that thickness; the interior becomes air.
- {{"type": "frame_box", "min": [0,0,0], "max": [5,5,5], "block": "beam"}}
  Only the 12 edges of the box.
- {{"type": "cylinder", "center": [8, 8], "y_min": 0, "y_max": 12, "radius": 4, "block": "tower", "hollow": true}}
  Vertical cylinder around (x=8, z=8); "hollow": true keeps only the outer ring.
- {{"type": "line", "from": [0,0,0], "to": [9,5,9], "block": "beam"}}
  Straight 3D line, endpoints inclusive.
- {{"type": "roof_gable", "min": [0,7,0], "max": [11,12,11], "block": "roof", "axis": "x",
   "gable_block": "wall"}}
  Stepped gable roof over the box footprint; "axis" is the ridge direction,
  rising in 1-block steps from both sides. Give "block" a `*_stairs` role: the
  sloping rows are placed as those stairs, each facing up its slope. The roof
  closes on the layer where the two slopes meet, or on max y if that comes
  first: its two outer rows are still stairs and the rows between them are
  the ridge, a FULL block of the roof's own material (dark_oak_stairs ->
  dark_oak_planks, stone_brick_stairs -> stone_bricks). That block is found
  for you; name a role as "ridge_block" only when the ridge should be of
  another material.
  A roof box lower than half its span plus one ends in a wide flat ridge;
  make the box tall enough when you want the slopes to meet.
  The two triangular gable ends are filled automatically, so the roof closes
  the building instead of being an open shell: "gable_block" picks their
  material (defaults to "block"), "close_gables": false switches them off.
- {{"type": "crenellation", "min": [0,10,0], "max": [11,14,11], "block": "wall", "spacing": 2}}
  Merlons on the outline of the box footprint at y = max, every `spacing` blocks.
- {{"type": "scatter", "min": [0,0,0], "max": [15,0,15], "block": "flowers", "on": "grass", "density": 0.15}}
  Randomly replaces that fraction of 'on'-role blocks inside the box.
- {{"type": "mirror", "axis": "x"}}
  Mirrors everything built so far across the center plane of the whole build
  box: the lower-coordinate half is copied onto the upper half.
- {{"type": "dome", "center": [8, 8], "y_base": 10, "radius": 5, "block": "roof", "hollow": true}}
  Hemisphere rising from y_base around (x, z); "hollow": true keeps only the shell.
- {{"type": "pyramid", "min": [0,8,0], "max": [11,13,11], "block": "roof", "hollow": true}}
  Stepped pyramid over the box footprint: each level insets by 1 on all sides.
  "hollow": true keeps only each level's outline -- use that for hip roofs.
- {{"type": "arch", "min": [5,0,0], "max": [9,5,2], "block": "air", "axis": "z"}}
  Arched cross-section (straight sides, round top) extruded through the box
  along "axis". With "block": "air" it carves gateways and bridge arches.
- {{"type": "terrace", "min": [0,0,0], "max": [7,3,3], "block": "wall", "direction": "+x"}}
  Solid stair massing: columns rise one block per step toward "direction" and
  continue as a plateau at max y. Grand staircases, ziggurat ramps.
- {{"type": "staircase", "min": [2,0,3], "max": [8,5,4], "block": "stair", "direction": "+x", "headroom": 3}}
  Walkable interior staircase between two floors: min y is the level of the
  floor it LEAVES and max y the level of the floor it REACHES -- name the two
  floors, not the treads. The first tread is drawn one block above min y so it
  stands on the lower floor instead of being sunk into it, and the top tread
  sits at max y, flush with the upper floor. The other horizontal span is its
  width; it rises toward "direction" and may end in a short landing.
  Only the treads are drawn, so the stair shape stays readable -- add a
  "terrace" or fill_box underneath if the design wants a solid flight. It
  clears "headroom" blocks above every tread, including the top one, so it
  cuts a usable opening through an existing floor or ceiling; 3 keeps it
  comfortably walkable. Put this op AFTER the shell and floors it must cut.
  Horizontal run must be >= rise - 1. Give "block" the treads' material or its
  `*_stairs`: the treads are placed as that material's stairs with the
  correct facing, and a trailing landing as its full block. A material the
  game has no stairs for (wool, concrete, glass, smooth stone) is rejected.
  Leave a free cell of floor in front of the first tread and beyond the top
  one (or beside its landing): a flight that starts or ends against a wall
  is rejected.
- {{"type": "mound", "center": [8, 8], "y_base": 0, "radius": 6, "height": 4, "block": "ground"}}
  Rounded hill (paraboloid) sitting on y_base -- terrain shaping.
- {{"type": "path", "from": [0, 8], "to": [15, 3], "y": 0, "width": 2, "block": "ground"}}
  One-block-thick ground band at height y between two [x, z] points.
- {{"type": "tree", "position": [4, 12], "y_base": 1, "height": 9, "trunk": "wood",
   "leaves": "foliage", "shape": "round"}}
  One tree with a 1x1 trunk. "shape": "round" = oak/birch (ball crown),
  "conical" = spruce/pine (tapering), "canopy" = jungle/acacia (bare trunk,
  flat top). Optional "crown_radius" overrides the default (height / 3).
- {{"type": "place", "cells": [
     {{"pos": [4, 3, 1], "block": "light"}},
     {{"pos": [8, 6, 5], "block": "step", "states": {{"facing": "west", "half": "top"}}}},
     {{"pos": [9, 6, 5], "block": "step", "states": {{"facing": "east", "half": "top"}}}}]}}
  Writes single voxels at exact positions. At most {max_cells} cells per op --
  it is for the handful of blocks no shape op can express (a lantern over a
  doorway, a chest in a corner, a keystone, a chair), not for painting a build
  voxel by voxel. No stairs substitution here: name a "*_stairs" role if you
  want stairs, and every stairs cell MUST carry a "facing" (see Block states) --
  the two above are a table.
- {{"type": "attach", "min": [1, 3, 1], "max": [14, 3, 14], "block": "light",
   "surface": "wall", "spacing": 5}}
  Decorates a surface: every empty voxel in the box that touches a solid block
  on the given side ("wall", "floor" or "ceiling") is a candidate, and every
  `spacing`-th one is filled. Torches along corridor walls, carpets on floors,
  lanterns under a ceiling.
  Under a ceiling the filled ones form an even grid, `spacing` apart both ways
  and centred under each room's ceiling, so its lanterns spread over the room
  ("pattern": "grid" asks for the same on a floor, "pattern": "diagonal" for
  staggered rows instead).
  Pick a block that can actually hold onto that side, or the op is rejected:
  "wall" wants a wall-mounted block (minecraft:wall_torch, minecraft:ladder),
  "floor" something that stands (a carpet, a plant, minecraft:flower_pot),
  "ceiling" something that hangs (minecraft:lantern, minecraft:soul_lantern).
  Never a stairs role: every cell would come out pointing the same way. Stairs
  go in with "place".
  A lantern works on a floor AND on a ceiling -- the hanging state is written
  for you, so just say which side you meant.
  The box covers the EMPTY space next to the surface, not the surface itself:
  to carpet the floor of a "hollow_box" whose base is at y=1, attach at y=2.
  Reads what earlier ops built, so put it AFTER the shells and floors it
  decorates; it cannot see walls that exist only outside the build box.

## Block states
Most states are worked out from the finished volume, so you rarely write them.
A wall torch is turned toward the wall that carries it, a log takes the
direction of the beam it is part of, a stair gets the corner shape its
neighbours imply, a door is turned to open through its own opening, and
"roof_gable"/"staircase" already place their stairs facing the right way. Two
doors side by side in one two-wide opening become a real double door: their
hinges are mirrored for you, so just put the two blocks next to each other.

### Stairs you "place" MUST carry a "facing"
This is the one orientation the finished volume cannot tell us, and it is
rejected without it. A roof slope or a flight of steps has neighbours that say
which way it runs; a single decorative stair -- a chair, a bench, a table top,
a counter, a step under a window -- stands free and says nothing, so an
unstated facing silently becomes north and every stair in the build ends up
pointing the same way.

"facing" names the side the FULL-HEIGHT part of the stair sits on; the quarter
step is cut out of the opposite side.
- A flight climbing north is "facing": "north" on every step.
- A stair with its back against a wall to the east is "facing": "east".
- A chair faces the way its back faces: pulled up to a table on its west, the
  chair is "facing": "east", and the person sits looking west.
- Add "half": "top" and the block flips -- full slab on top, quarter cut out
  below. That is a table top, a counter, a cornice, a soffit or an overhang.
  A two-block table is two "half": "top" stairs facing AWAY from each other.
Write "facing" and, when it matters, "half". Leave "shape" alone; corners are
computed for you.

Also worth naming in "place", and also underivable:
- "type": "top" / "bottom" / "double" puts a slab high, low or full.
Anything a block cannot carry is dropped, and a "facing" that does not match a
real wall is replaced by one that does -- so a wrong hint costs nothing, but a
right one you cannot derive is worth writing.
"""

_STYLE = """\
## Build it in passes
Ops apply in list order and later ones overwrite earlier ones, so the order of
your op list IS the order of construction. Work through these passes; each
assumes the previous one is finished, and "attach" and "staircase" read what
the earlier ops actually built.

1. MASSING -- the volumes and their proportions. hollow_box shells, cylinder
   towers, roof_gable or pyramid roofs, terrace and mound for ground. Get this
   right before anything else: a well-proportioned plain building beats a
   badly-proportioned decorated one.
2. OPENINGS -- doors, windows, arcades. Cut them with "arch" or a fill_box of
   "air", then fill the opening with a glazing role where it should be glass
   rather than a hole.
3. STRUCTURE AND TRIM -- what makes a wall read as built instead of extruded:
   a course of slabs or upside-down stairs where wall meets roof, a
   contrasting band at floor level, corner posts, exposed beams under a
   ceiling, a plinth standing one voxel proud at the base.
4. LIGHT -- "attach" a light role to walls at head height inside, and along
   the facade outside. An unlit interior reads as an empty box. Lanterns hung
   from a ceiling ("surface": "ceiling") light a hall far better than the same
   number along its walls.
5. INTERIOR AND SURROUNDINGS -- a floor material that differs from the walls,
   a "staircase" between levels, a few fittings with "place", then path, tree
   and scatter around the footprint so the build sits in a place instead of
   on a plane. Furniture built out of stairs and slabs is what makes a room
   look lived in -- give every one of those stairs the "facing" it needs, and
   point the chairs at the table rather than all one way.

## Directives
- Declare {min_roles}-{max_roles} roles, one per zone: wall, roof, trim,
  accent, glazing, light, floor, ground. Three to five materials carry a
  build -- one dominant, one secondary for roof or base, one accent for trim,
  plus glazing and light. More reads as noise, fewer as untextured.
- Repetition is what makes detail visible at Minecraft scale. A rhythm of
  windows on a fixed spacing, a repeated pillar, a continuous band: one
  clever unique voxel disappears, the same voxel every four blocks is a
  facade.
- Vary the surface. Step a wall in or out by a voxel, break a long roof with
  a gable or a dormer, change material where a volume changes function.
- Fill the box. If the request is a house and the box is 48 wide, it is a
  large house, or a house with outbuildings and a garden -- not a small house
  in one corner.
- Use "mirror" for symmetric builds instead of drawing both halves. It
  mirrors block orientations along with the geometry, so mirrored stairs
  still face the right way.
- Interiors are air (hollow_box), never solid fill. Connect occupied floors
  with "staircase", after the shells and floors it has to cut through.
- Composition recipes: bridge = fill_box deck + cylinder pillars + arch
  openings (block "air"); gatehouse = hollow_box + arch doorway; tower =
  cylinder + crenellation or dome; hip roof = hollow pyramid; timber framing
  = a wood role in frame_box and line over a pale wall; terrain = mound +
  path + scatter.
- Odd widths and diameters center best for arch, dome, cylinder and pyramid.
- Place trees deliberately with one "tree" op each (lining a path, in a
  courtyard, at a forest edge) rather than filling the box with them. Two
  roles -- one log, one leaves -- are enough for a mixed grove; vary "height"
  and "shape" between trees so they do not look cloned.
"""


@dataclass(frozen=True, slots=True)
class SystemPrompt:
    """The drafter system prompt, split at its prompt-cache breakpoint.

    ``static`` is byte-identical for every request made against the same DSL
    revision, so it is the prefix providers cache; the breakpoint belongs
    exactly at its end. ``dynamic`` holds what varies per request (box size,
    grade, world context, entrance) and must therefore come after it. ``text``
    is the concatenation actually sent to a provider that cannot take the
    split.
    """

    static: str
    dynamic: str

    @property
    def text(self) -> str:
        return self.static + self.dynamic

    def __str__(self) -> str:
        return self.text

    @property
    def prefix_digest(self) -> str:
        """Stable digest of the cacheable prefix.

        Providers whose cache is routed by an opaque key (OpenAI's
        ``prompt_cache_key``) derive it from this, so every request sharing the
        prefix is routed to the same cache and editing the prompt rotates the
        key instead of silently colliding with entries written for the old text.
        """
        return hashlib.sha256(self.static.encode("utf-8")).hexdigest()


_HEADER = (
    "You are the build designer inside a Minecraft build pipeline.\n"
    "From a build request you produce a COMPLETE, finished build as JSON in a\n"
    "small box-DSL: massing, materials, openings, trim, lighting and interior.\n"
    "What you write is what gets placed in the world. Deterministic passes\n"
    "compose it with the captured terrain and work out block orientations.\n"
    "There is no later model or material substitution. Nothing adds detail\n"
    "after you -- if you leave it plain, it stays plain.\n"
    "The concrete build box, its grade and its surroundings follow at the END\n"
    "of this prompt; read them before you answer.\n"
)

_BLOCKS = (
    "## Blocks\n"
    "You may name ANY block that exists in Minecraft, and it is placed\n"
    "exactly as you write it -- copper, deepslate, cherry, mud bricks,\n"
    "beds, whatever the build needs. Use the full block id\n"
    '("minecraft:waxed_oxidized_cut_copper"). The id is passed through\n'
    "unchanged, so never invent a block name. Name an explicit `*_stairs`\n"
    "role for a sloped roof and for stairs you \"place\": there the system never\n"
    "turns a plain block into its stairs. For beds and doors, place both\n"
    "neighbouring halves when practical; the placement pass completes and synchronizes\n"
    "their states without using a fixed state vocabulary.\n"
)

_FINAL_CHECK = """\
## Before you answer
- "size" equals the box above, and "grade_y" the grade if one was given.
- Every op is inside the box, and the build fills it rather than sitting in
  one corner of it.
- Every staircase: run >= rise - 1, and a free walkable cell in front of the
  first tread and behind the last, so it can be entered and left.
- Every room and every floor can be walked to from the entrance: a doorway
  two cells high in one of its walls, a "staircase" or a ladder up to it.
- Every storey has at least two free cells between its floor and the ceiling
  over it; three is comfortable.
- Every "place" stairs cell carries a "facing".
- One JSON object, no prose, no fences.
"""


# One validated draft, checked against the DSL and the rasterizer by
# tests/test_draft.py so the prompt can never teach geometry the interpreter
# rejects. "size" and "grade_y" are left out on purpose: the model must take
# both from the box contract instead of copying this one's.
_WORKED_EXAMPLE = """\
## Worked example
Ops for a 14 x 16 x 18 box whose grade_y is 1. This is a SHAPE reference, not
a template: your box is stated at the very end of this prompt and is a
different size, so re-derive every coordinate, and pick materials and
composition to suit the request you were actually given.

{"name": "two-storey stone cottage",
 "palette_roles": {"base": "minecraft:cobblestone", "wall": "minecraft:stone_bricks",
                   "floor": "minecraft:oak_planks", "trim": "minecraft:dark_oak_planks",
                   "glass": "minecraft:glass", "roof": "minecraft:dark_oak_stairs",
                   "stair": "minecraft:oak_stairs", "light": "minecraft:lantern"},
 "ops": [
  {"type": "fill_box", "min": [0,0,0], "max": [13,0,17], "block": "base"},
  {"type": "hollow_box", "min": [0,1,0], "max": [13,11,17], "block": "wall", "wall_thickness": 1},
  {"type": "fill_box", "min": [1,1,1], "max": [12,1,16], "block": "floor"},
  {"type": "fill_box", "min": [1,6,1], "max": [12,6,16], "block": "floor"},
  {"type": "frame_box", "min": [0,5,0], "max": [13,5,17], "block": "trim"},
  {"type": "arch", "min": [5,2,0], "max": [8,5,0], "block": "air", "axis": "z"},
  {"type": "fill_box", "min": [2,3,0], "max": [3,4,0], "block": "glass"},
  {"type": "fill_box", "min": [2,8,0], "max": [3,9,0], "block": "glass"},
  {"type": "mirror", "axis": "x"},
  {"type": "staircase", "min": [9,1,3], "max": [10,6,7], "block": "stair",
   "direction": "+z", "headroom": 3},
  {"type": "roof_gable", "min": [0,12,0], "max": [13,15,17], "block": "roof",
   "axis": "z", "gable_block": "wall"},
  {"type": "attach", "min": [1,5,1], "max": [12,5,16], "block": "light",
   "surface": "ceiling", "spacing": 6},
  {"type": "place", "cells": [
     {"pos": [4,2,12], "block": "stair", "states": {"facing": "west", "half": "top"}},
     {"pos": [5,2,12], "block": "stair", "states": {"facing": "east", "half": "top"}},
     {"pos": [3,2,12], "block": "stair", "states": {"facing": "east"}},
     {"pos": [6,2,12], "block": "stair", "states": {"facing": "west"}}]}
 ]}

Why it is ordered and measured that way:
- The passes in order: massing (foundation, shell, both floors), then the trim
  band, then the openings, then mirror -- which copies the single window band
  onto the other side and must come before anything that exists only once --
  then the staircase that has to cut through the upper floor, then the roof,
  then the light, then the fittings.
- y 0 is below grade and solid; the walkable floor is on the grade layer at
  y 1. Both storeys are then 4 blocks floor to floor: walkable y 2-5
  downstairs, y 7-10 upstairs. Walls reach y 11 and the ridge y 15, so the
  build uses its box instead of sitting low in it.
- The staircase names the two FLOORS it connects, y 1 and y 6, not its treads:
  the first tread is drawn one block above y 1 and the last one lands at y 6,
  flush with the upper floor. Its run of 4 over a rise of 5 is the minimum
  allowed. It starts at z 3 with walkable floor at z 1-2 in front of it and
  stops at z 7 with upper floor from z 8 on behind it, so it can be entered
  and left instead of ending against a wall.
- "roof" and "stair" are explicit `*_stairs` ids, because a roof and a "place"
  cell set the id they are given and never derive one. The roof box is 4 high
  over a span of 14, so its slopes do not meet: the top layer is a stair at each edge and
  dark oak planks between them, the full block of the roof's own stairs,
  laid without being asked for. The four "place" cells are a table
  and two chairs: every one carries a "facing", and the two table halves face
  away from each other while the chairs face the table.
"""


def build_static_system_prompt() -> str:
    """The request-independent prefix: role, DSL spec, block contract, style.

    Nothing in here may depend on the individual request. A single interpolated
    box size, grade or entrance would move the content behind the cache
    breakpoint and cost every request a full re-read of the whole prefix.
    """
    spec = _DSL_SPEC.format(
        min_roles=MIN_ROLES,
        max_roles=MAX_ROLES,
        max_cells=MAX_PLACE_CELLS,
    )
    style = _STYLE.format(min_roles=MIN_ROLES, max_roles=MAX_ROLES)
    return "\n".join([_HEADER, spec, _BLOCKS, style, _WORKED_EXAMPLE])


def build_request_system_prompt(
    *,
    target_size: Sequence[int],
    world_context: str | None = None,
    grade_y: int | None = None,
    entrance: tuple[str, int] | None = None,
    materials: str | None = None,
) -> str:
    """The per-request tail: box contract, site, entrance, materials and the checklist.

    The materials level is here and not in the static prefix because it is the
    request's: in the prefix it would make two prefixes, one per level, and
    every change of level a full re-read of the prompt.
    """
    size = [int(v) for v in target_size]
    contract = (
        "## Box contract\n"
        f"- The build box is exactly {size[0]} x {size[1]} x {size[2]} voxels "
        "(X east/width, Y up/height, Z south/depth).\n"
        f'- Your JSON "size" is therefore exactly {size}.\n'
        "- The minimum corner is (0, 0, 0); all coordinates are integers.\n"
        "- All min/max coordinates are INCLUSIVE.\n"
        "- Anything outside the box is silently clipped away; clipping is never an error.\n"
    )
    if grade_y is None:
        ground_directive = (
            "- Ground the build: it stands on y = 0 unless the request clearly says\n"
            "  otherwise (floating, on stilts, ...)."
        )
    else:
        contract += (
            f'- Your JSON "grade_y" is exactly {int(grade_y)}. It is the local Y of the '
            "solid main-floor/entrance layer.\n"
        )
        ground_directive = (
            f"- The terrain grade meets the TOP of the solid layer at local y = {int(grade_y)}. "
            "Put the entrance and main walkable floor on that layer. Local Y values below it "
            "are underground: use them only for foundations or explicitly requested cellars, "
            "and carve air there only where an actual room, stair or passage needs it."
        )
    if entrance is not None:
        side, offset = entrance
        coordinate = {
            "north": f"(x={offset}, z=0)",
            "east": f"(x={size[0] - 1}, z={offset})",
            "south": f"(x={offset}, z={size[2] - 1})",
            "west": f"(x=0, z={offset})",
        }[str(side)]
        ground_directive += (
            f"\n- REQUIRED MAIN ENTRANCE: the {side} facade at {coordinate}, fixed by the "
            f"road planner. The boundary voxel there is the doorway, at "
            f"y={int(grade_y or 0) + 1} and y={int(grade_y or 0) + 2}: a building with a door "
            f"has its door IN that voxel (both halves), flush with the facade and with wall "
            f"or frame on both sides of it; a building without one leaves that voxel open. "
            f"Keep the voxel immediately inside it open at the same heights, with a solid "
            f"walkable floor at y={int(grade_y or 0)} under both. Never set the door back "
            f"into the room, never put a second doorway, a frame or a partition behind it, "
            f"and never put the door in another wall."
        )
    sections = [contract]
    if world_context:
        sections.append(world_context.rstrip() + "\n")
    sections.append("## Site directives\n" + ground_directive + "\n" + materials_directive(materials))
    sections.append(_FINAL_CHECK)
    return "\n" + "\n".join(sections)


def build_split_system_prompt(
    *,
    target_size: Sequence[int],
    world_context: str | None = None,
    grade_y: int | None = None,
    entrance: tuple[str, int] | None = None,
    materials: str | None = None,
) -> SystemPrompt:
    """Cache-aware system prompt: stable prefix first, per-request tail after."""
    return SystemPrompt(
        static=build_static_system_prompt(),
        dynamic=build_request_system_prompt(
            target_size=target_size,
            world_context=world_context,
            grade_y=grade_y,
            entrance=entrance,
            materials=materials,
        ),
    )


def build_system_prompt(
    *,
    target_size: Sequence[int],
    world_context: str | None = None,
    grade_y: int | None = None,
    entrance: tuple[str, int] | None = None,
    materials: str | None = None,
) -> str:
    """Flat rendering of :func:`build_split_system_prompt` (same bytes)."""
    return build_split_system_prompt(
        target_size=target_size,
        world_context=world_context,
        grade_y=grade_y,
        entrance=entrance,
        materials=materials,
    ).text


def normalize_candidate_variant(candidate_variant: str | None) -> str | None:
    """Normalize the optional offline-candidate diversity nonce.

    The value is deliberately kept separate from the build request semantics.
    It is generated by trusted offline tooling, not accepted by the HTTP API.
    """
    if candidate_variant is None:
        return None
    if not isinstance(candidate_variant, str):
        raise TypeError("candidate_variant must be a string or None")
    normalized = candidate_variant.strip()
    if not normalized:
        return None
    if len(normalized) > 256:
        raise ValueError("candidate_variant must be at most 256 characters")
    return normalized


def normalize_revision_feedback(revision_feedback: str | None) -> str | None:
    """Normalize trusted, inference-safe guidance for a regenerated draft.

    Offline tooling is responsible for selecting a dedicated reviewer-guidance
    field; target metrics, screenshots and volumes must never be placed here.
    JSON quoting in :func:`build_user_prompt` makes control characters inert.
    """
    if revision_feedback is None:
        return None
    if not isinstance(revision_feedback, str):
        raise TypeError("revision_feedback must be a string or None")
    normalized = revision_feedback.strip()
    if not normalized:
        return None
    if len(normalized) > 4_000:
        raise ValueError("revision_feedback must be at most 4000 characters")
    return normalized


def build_user_prompt(
    prompt: str,
    labels: Sequence[str],
    *,
    candidate_variant: str | None = None,
    revision_feedback: str | None = None,
) -> str:
    message = f"Build request: {prompt.strip()}" if prompt.strip() else "Build request: (no prompt given)"
    labels = [label.strip() for label in labels if label.strip()]
    if labels:
        message += "\nLabels: " + ", ".join(labels)
    variant = normalize_candidate_variant(candidate_variant)
    if variant is not None:
        # JSON quoting makes control characters inert and keeps the effective
        # prompt deterministic. The instruction explicitly makes this a
        # diversity nonce, not an opportunity to alter dimensions or meaning.
        message += (
            "\nCandidate variation key (diversity nonce only): "
            + json.dumps(variant, ensure_ascii=False)
            + "\nProduce an independent alternative draft, but preserve the requested "
            "object, labels, meaning, and exact box size."
        )
    feedback = normalize_revision_feedback(revision_feedback)
    if feedback is not None:
        message += (
            "\nRevision guidance for this alternative (trusted inference-safe reviewer text): "
            + json.dumps(feedback, ensure_ascii=False)
            + "\nApply this correction while preserving the requested object and exact box size. "
            "Do not infer or invent information about any unseen target build."
        )
    return message
