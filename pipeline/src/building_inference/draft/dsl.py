"""Draft DSL: schema and validation for the LLM structural draft.

Reference semantics (the interpreter implements exactly this):

- The draft box has its minimum corner at (0, 0, 0) and the exact target size;
  X points east, Y up, Z south. All ``min``/``max`` coordinates are INCLUSIVE.
- Anything outside ``[0, size)`` is clipped at rasterization time; clipping is
  allowed and never an error.
- Ops are applied in list order; later ops overwrite earlier output.
- Every ``block`` (and scatter ``on``) value names a role from
  ``palette_roles`` or the implicit role ``"air"``.

Top level::

    {"name": str,
     "size": [x, y, z],                     # must equal the target size
     "palette_roles": {role: block, ...},   # 3-8 roles; "air" is implicit
     "ops": [...]}

Ops (defaults in parentheses):

- ``fill_box {min, max, block}`` -- fill the whole box.
- ``hollow_box {min, max, block, wall_thickness=1}`` -- walls + floor +
  ceiling of the given thickness; the interior becomes air.
- ``frame_box {min, max, block}`` -- only the 12 edges of the box (voxels
  where at least two coordinates sit on a box face).
- ``cylinder {center: [x, z], y_min, y_max, radius, block, hollow=false}`` --
  vertical cylinder: ``dx^2 + dz^2 <= radius^2`` per layer; ``hollow`` keeps
  only the ring ``> (radius - 1)^2``.
- ``line {from, to, block}`` -- 3D Bresenham walk, endpoints inclusive.
- ``roof_gable {min, max, block, axis: "x"|"z", close_gables=true,
  gable_block=block, ridge_block?}`` -- stepped gable shell over the box
  footprint; ``axis`` is the ridge direction. Step ``i`` places two
  full-length rows at height ``min_y + i`` on the sloping axis at ``min + i``
  and ``max - i``.
  When ``block`` names an explicit ``*_stairs`` role, each slope row receives
  the states that point it up the slope: ``facing`` toward the ridge,
  ``half=bottom``, ``shape=straight``. Other block ids are left unchanged; no
  stairs name is derived.

  How the roof ends depends on what it is made of. Full blocks step up to a
  single peak row; if the vertical bound is reached first, the last layer
  spans the remaining rows as a flat cap. A stairs roof ends one layer lower:
  on the layer whose two slope rows stand at most one row apart, or on the
  last layer of its box. On that layer the two outer rows are still slope
  stairs and only the rows BETWEEN them are the ridge, so an odd span closes
  as ``stair, ridge, stair`` and has no lone row above it, and an even span
  closes as two stairs meeting. The ridge is ``ridge_block`` when the op
  names it; else the declared role holding the full block of the stairs'
  material; else that block read from the stairs' own name, for a
  ``minecraft:`` id (``*_planks`` for a wood, the plural for bricks and
  tiles, ``*_block`` for quartz and purpur, otherwise the bare name). A
  stairs id of another namespace takes ``gable_block`` when that is a full
  block, else the roof's own stairs upside down. This ridge is the only block
  the rasterizer names that the draft did not.

  ``close_gables`` fills the two triangular gable
  ends under the roof with ``gable_block`` -- at every step level the span
  between the two slope rows, on the two outer planes of the ridge axis, down
  to ``min_y``. Without it a gable roof is an open shell.
- ``crenellation {min, max, block, spacing=2}`` -- merlons on the outline of
  the box footprint at ``y = max_y``, at positions where
  ``((x - min_x) + (z - min_z)) % spacing == 0``.
- ``scatter {min, max, block, on, density}`` -- replaces the ``density``
  fraction of voxels currently holding role ``on`` inside the box; the RNG is
  seeded deterministically from (request seed, op index).
- ``mirror {axis: "x"|"z"}`` -- mirrors everything built so far across the
  center plane of the whole draft box: the lower-coordinate half is copied
  onto the upper half (the middle plane of an odd size stays untouched).
  Directional block states are mirrored with the geometry: the horizontal
  ``facing`` of the mirrored axis flips, and stair corner ``shape`` / door
  ``hinge`` swap left for right. ``axis`` is undirected and ``half``/``type``
  are vertical, so both survive a mirror unchanged.
- ``dome {center: [x, z], y_base, radius, block, hollow=false}`` -- hemisphere
  rising from ``y_base``: ``dx^2 + dy^2 + dz^2 <= radius^2`` with
  ``dy = y - y_base >= 0``; ``hollow`` keeps only the shell
  ``> (radius - 1)^2``.
- ``pyramid {min, max, block, hollow=false}`` -- stepped pyramid over the box
  footprint: level ``i`` fills the slab at ``min_y + i`` inset by ``i`` on all
  four sides; stops when the inset is empty or exceeds ``max_y``. ``hollow``
  fills only each level's rectangle outline (hip-roof shell).
- ``arch {min, max, block, axis: "x"|"z"}`` -- arched tunnel cross-section
  (straight jambs, round top) extruded through the whole box along ``axis``.
  With half-width ``a = (width - 1) / 2`` and spring line
  ``spring = max(min_y, max_y - floor(a))``: full width for ``y <= spring``,
  above it voxels with ``(u - u_center)^2 + (y - spring)^2 <= a^2``. Carve
  gates and bridge arches with ``block = "air"``.
- ``terrace {min, max, block, direction: "+x"|"-x"|"+z"|"-z"}`` -- solid stair
  massing: each column along the run axis is filled from ``min_y`` up to
  ``min(min_y + i, max_y)`` where ``i`` is the distance from the low end of
  the ascent (the far end continues as a plateau at ``max_y``).
- ``staircase {min, max, block, direction: "+x"|"-x"|"+z"|"-z",
  headroom=3}`` -- an interior staircase. ``min_y`` and ``max_y`` are the two
  floor levels it connects; ``min``/``max`` bound its run and its width in the
  horizontal plane. It rises one block per run coordinate toward ``direction``
  and may plateau at ``max_y``.

  The two ends are asymmetric because the two floors are: the first tread is
  drawn one block ABOVE ``min_y``, standing on the lower floor, while the last
  one is drawn at ``max_y`` itself, flush with the upper floor. A first tread
  at ``min_y`` would be buried in the floor slab the flight starts from.

  Only the treads are drawn -- one row per run coordinate, nothing below them.
  A substructure would bury the stairs' own shape in a block of material; a
  draft that wants a solid flight builds it with ``terrace`` or ``fill_box``
  underneath. Where the run is longer than the rise, the trailing rows form a
  flat landing.

  The treads are stairs with the states for this ascent (``facing`` =
  ``direction``, ``half=bottom``, ``shape=straight``): the role's own block
  when it is a ``*_stairs`` id, else the stairs of the material it names
  (round ct26: ``oak_planks`` -> ``oak_stairs``, ``stone_bricks`` ->
  ``stone_brick_stairs``, ``quartz_block`` -> ``quartz_stairs``, a log as its
  wood; :func:`interpreter.stairs_of_block`). A ``minecraft:`` material the
  game has no stairs for (``smooth_stone``, wool) is a fault of the first
  reply and stays full blocks after the repair; a block of another namespace
  is set as it is. Landing rows are the full block of the role's material: the
  role's own block, or for a stairs role the block the stairs are cut from.

  After each tread the next ``headroom`` voxels above it are overwritten with
  air (also above ``max_y``, clipped to the draft box), so an existing floor
  or ceiling cannot block the upper exit. The horizontal run must cover the
  ascent -- ``run >= rise - 1``, one less than the rise because the first
  tread already starts a block up.
- ``mound {center: [x, z], y_base, radius, height, block}`` -- rounded hill on
  ``y_base``: columns within ``radius`` are filled to the paraboloid height
  ``floor(height * (1 - d^2 / radius^2) + 0.5)``.
- ``path {from: [x, z], to: [x, z], y, block, width=2}`` -- one-block-thick
  ground band at height ``y``: a 2D Bresenham walk between the two points,
  stamping a ``width`` x ``width`` square (centered, even widths biased
  toward +x/+z) at every step.
- ``tree {position: [x, z], y_base, height, trunk, leaves,
  shape: "round"|"conical"|"canopy", crown_radius=max(1, height // 3)}`` --
  a single tree occupying ``y`` in ``[y_base, y_base + height - 1]`` with a
  1x1 trunk at ``position``. The crown is drawn first and the trunk after it,
  so the trunk stays visible as a spine. With ``y_top = y_base + height - 1``
  and ``r = crown_radius``:

  - ``round`` (oak/birch): sphere of radius ``r`` centred at
    ``y_top - r``, never drawn below ``y_base``; trunk runs up to that centre.
  - ``conical`` (spruce/pine): filled discs from
    ``y_base + max(1, height // 4)`` to ``y_top``, each of radius
    ``floor(r * (y_top - y) / span + 0.5)`` (``span`` = the crown's height,
    at least 1), so the radius shrinks to 0 at the apex; trunk runs to
    ``y_top - 1``.
  - ``canopy`` (jungle/acacia): ``max(1, height // 5)`` full discs of radius
    ``r`` on top; the bare trunk runs up to the lowest crown layer.

  The trunk carries no axis state of its own; the state resolver reads the
  vertical run and gives it ``axis=y``, which is also what a stateless log
  would have decoded to.
- ``place {cells: [{pos: [x, y, z], block, states?: {key: value}}, ...]}`` --
  writes single voxels at exact positions, in list order, after everything
  else the op list built so far. At most ``MAX_PLACE_CELLS`` cells per op;
  positions outside the box are clipped away like any other coordinate. This
  is the escape hatch for the handful of blocks a shape op cannot express: a
  lantern over a doorway, a chest in a corner, a keystone in an arch. It does
  no stairs substitution -- ``place`` is explicit, so name a ``*_stairs``
  role when you want stairs, and give that cell an explicit ``facing``.
- ``attach {min, max, block, surface: "wall"|"floor"|"ceiling", spacing=2,
  pattern: "grid"|"diagonal"}`` -- decorates a surface: every air voxel inside
  the box that touches a solid block on the requested side becomes a
  candidate. ``pattern`` says which are filled. "diagonal" (the default on a
  wall and a floor): every ``spacing``-th one by ``(x - min_x) + (y - min_y)
  + (z - min_z)``, a row of torches along a corridor wall at one height.
  "grid" (the default under a ceiling, round ct38): an even grid, ``spacing``
  apart both ways and centred under each connected ceiling of its own, so a
  room's lanterns spread over its area instead of running across it in
  diagonal lines; a ceiling the grid misses gets the cell nearest its middle,
  one of fewer than four cells gets none. On a wall "grid" is ``spacing``
  apart along the wall and in height.

  Reads the volume as the earlier ops left it, so it belongs after the shells
  and floors it decorates. It only sees walls that are part of the draft: a
  wall existing solely in the surrounding world is invisible to it. It writes
  one cell over and over and has no per-cell state, so a ``*_stairs`` role is
  rejected here: use ``place``.

``place`` and ``attach`` leave the block states to the resolver wherever the
neighbourhood decides them -- a wall torch gets the ``facing`` that puts it on
its wall, a log gets the ``axis`` of the run it belongs to. The optional
``states`` on ``place`` is for the ones the neighbourhood *cannot* decide,
above all ``half=top`` to hang a stair or slab as a cornice. Hints are
preserved unless deterministic geometry owns that property; a ``facing`` that
does not match an actual wall is replaced by one that does.

Stairs in a roof are explicit: use a role whose id ends in ``*_stairs`` for
``roof_gable`` slopes. The rasterizer supplies its ``facing`` /
``half=bottom`` / ``shape=straight`` states but never derives or substitutes
a block id there. A ``staircase`` is the exception (round ct26): its treads
are the stairs of the material its role names.

A stair written by ``place`` must name its own ``facing``, because a free
standing one is the single orientation a finished volume cannot imply. A
chair, a counter, a bedside table and a step under a window all touch nothing
that says which way they look, so an unstated ``facing`` decodes as vanilla's
default and a whole interior of stairs points north. See
:func:`_check_directional_states`.

Everywhere else the rasterizer leaves states open on purpose, because the
neighbourhood decides them and a single op cannot see it:
:mod:`building_inference.draft.state_resolver` runs over the finished volume
and fills them in. The ``states`` hint on ``place`` is for the few a finished
volume still cannot imply -- ``facing`` on a stair and ``half=top`` above all.

All op coordinates must stay within +-100000 (clipping still applies inside
the box); the top-level ``size`` is exempt because it is validated against the
target size instead.

This module is pure Python so validation is usable from
any context, including the repair-retry loop around the LLM call.
"""
from __future__ import annotations

from dataclasses import dataclass
import re
from typing import Any, Mapping

from building_inference.draft.block_rules import (
    RULE_CEILING,
    STATE_DEPENDENT_SUPPORT,
    RULE_CACTUS,
    RULE_DOOR,
    RULE_FARMLAND,
    RULE_GROUND_SOIL,
    RULE_GROUND_SOLID,
    RULE_SUGAR_CANE,
    RULE_TALL_PLANT,
    RULE_WALL_FACING,
    support_rule_for_block,
)
from building_inference.draft.block_policy import (
    LIGHT_FALLBACK_LANTERN,
    forbidden_roles,
    light_fallback_roles,
    unplaceable_roles,
)
from building_inference.draft.block_states import canonicalize_state_keys_by_priority
from building_inference.draft.block_table import VERSION as BLOCK_TABLE_VERSION, settle_states, unknown_block

# 10: block ids and states are now passed through as raw Sponge palette
# entries. Cached drafts from the former finite vocabulary/substitution path
# must be generated again.
# 11: a stair written by `place` must name its `facing`, and `attach` refuses a
# stairs block outright. Cached drafts predate the requirement and would
# otherwise keep serving the interiors full of north-facing stairs it exists
# to stop.
# 12: a stairs `roof_gable` ends in `stair, ridge, stair` instead of a layer of ridge blocks
# from eave to eave or a lone row on top, and takes an optional `ridge_block`.
DSL_VERSION = "12"

AIR_ROLE = "air"
AIR_BLOCK_NAME = "minecraft:air"
MIN_ROLES = 3
# A finished build separates more zones than a massing draft did: walls, roof,
# trim, accent, glazing, light, floor, ground.
MAX_ROLES = 12
# What the prompt asks for and what the validator refuses are two numbers
# (the agent repository's round ct9). MAX_ROLES is said to the model, to keep
# a palette coherent. Nothing downstream counts roles, so a draft with a few
# more is a building like any other: the town run of 2026-12-01 spent 8 of
# its 25 repair calls on drafts with 13 to 15 roles (a whole second draft
# each), and one building failed for good when its repair came back with 13
# again. Up to this many are taken as they are; more still go to the repair.
MAX_ROLES_TAKEN = 16
MAX_OPS = 512
# `place` exists to spend a few voxels precisely, not to paint a build one
# voxel at a time -- that is what the shape ops are for, and a draft that
# enumerates thousands of cells would also blow the response budget.
MAX_PLACE_CELLS = 64
# Keep individual placement instructions compact and reviewable. Four is what
# a fully described stair costs -- facing, half, shape, waterlogged -- and a
# placed stair now has to name its facing, so three would make the last of
# those unwritable.
MAX_STATE_HINTS = 4
# Generous bound on op coordinates: keeps step-wise rasterizers (roof_gable,
# pyramid, terrace/staircase, line/path walks) bounded even for adversarial drafts,
# while every legal draft (coordinates live inside the target box) passes.
MAX_COORDINATE = 100_000

OP_TYPES = (
    "fill_box",
    "hollow_box",
    "frame_box",
    "cylinder",
    "line",
    "roof_gable",
    "crenellation",
    "scatter",
    "mirror",
    "dome",
    "pyramid",
    "arch",
    "terrace",
    "staircase",
    "mound",
    "path",
    "tree",
    "place",
    "attach",
)

_AXES = ("x", "z")
_DIRECTIONS = ("+x", "-x", "+z", "-z")
_HORIZONTAL_FACINGS = ("north", "east", "south", "west")
_TREE_SHAPES = ("round", "conical", "canopy")
_SURFACES = ("wall", "floor", "ceiling")
_PATTERNS = ("grid", "diagonal")
_BLOCK_ID = re.compile(r"^[a-z0-9_.-]+:[a-z0-9_./-]+$")

# The one surface each support rule can actually hold. Checking this is not
# pedantry: a draft that attaches lanterns to a wall places blocks with
# nothing underneath, and the legality pass then deletes every one of them
# after the build is already final -- silently, because by then the draft is
# just a voxel volume. Naming it here turns a vanished decoration into a
# repair-friendly message the drafter can act on.
_SURFACE_FOR_SUPPORT_RULE = {
    RULE_CEILING: "ceiling",
    RULE_WALL_FACING: "wall",
    RULE_GROUND_SOLID: "floor",
    RULE_GROUND_SOIL: "floor",
    RULE_FARMLAND: "floor",
    RULE_TALL_PLANT: "floor",
    RULE_SUGAR_CANE: "floor",
    RULE_CACTUS: "floor",
    RULE_DOOR: "floor",
}
_SURFACE_HINT = {
    "wall": 'a wall-mounted block (minecraft:wall_torch, minecraft:ladder)',
    "floor": "a block that stands on something (a carpet, a plant, minecraft:flower_pot)",
    "ceiling": "a block that hangs (minecraft:lantern, minecraft:soul_lantern)",
}


class DraftValidationError(ValueError):
    """The draft JSON does not conform to the DSL; message is repair-friendly."""


@dataclass(frozen=True)
class DraftDsl:
    """A validated, normalized draft (ops carry defaults and swapped boxes)."""

    name: str
    size: tuple[int, int, int]
    grade_y: int | None
    palette_roles: dict[str, str]
    ops: tuple[Mapping[str, Any], ...]
    #: What the validator changed about the states the draft gave, one line
    #: each (:mod:`block_table`): a property the block does not have taken
    #: off, a value rewritten into the block's own word. Empty for most drafts.
    state_notes: tuple[str, ...] = ()

    def role_block_name(self, role: str) -> str:
        if role == AIR_ROLE:
            return AIR_BLOCK_NAME
        return self.palette_roles[role]


def _fail(path: str, message: str) -> None:
    raise DraftValidationError(f"{path}: {message}")


def _as_int(value: Any, path: str, *, bound: int | None = MAX_COORDINATE) -> int:
    if isinstance(value, bool):
        _fail(path, "expected an integer, got a boolean")
    if isinstance(value, int):
        result = value
    elif isinstance(value, float) and value.is_integer():
        result = int(value)
    else:
        _fail(path, f"expected an integer, got {value!r}")
        raise AssertionError  # unreachable
    if bound is not None and abs(result) > bound:
        _fail(path, f"coordinates must stay within +-{bound}, got {result}")
    return result


def _as_int3(value: Any, path: str, *, bound: int | None = MAX_COORDINATE) -> tuple[int, int, int]:
    if not isinstance(value, (list, tuple)) or len(value) != 3:
        _fail(path, f"expected [x, y, z], got {value!r}")
    return tuple(  # type: ignore[return-value]
        _as_int(item, f"{path}[{index}]", bound=bound) for index, item in enumerate(value)
    )


def _as_int2(value: Any, path: str) -> tuple[int, int]:
    if not isinstance(value, (list, tuple)) or len(value) != 2:
        _fail(path, f"expected [x, z], got {value!r}")
    return (  # type: ignore[return-value]
        _as_int(value[0], f"{path}[0]"),
        _as_int(value[1], f"{path}[1]"),
    )


def _as_bool(op: Mapping[str, Any], key: str, path: str, default: bool = False) -> bool:
    value = op.get(key, default)
    if not isinstance(value, bool):
        _fail(f"{path}.{key}", f"must be true or false, got {value!r}")
    return value


def _as_box(op: Mapping[str, Any], path: str) -> tuple[tuple[int, int, int], tuple[int, int, int]]:
    """Read min/max and normalize per axis so min <= max (LLM robustness)."""
    if "min" not in op or "max" not in op:
        _fail(path, "requires 'min' and 'max' coordinates")
    low = _as_int3(op["min"], f"{path}.min")
    high = _as_int3(op["max"], f"{path}.max")
    minimum = tuple(min(low[axis], high[axis]) for axis in range(3))
    maximum = tuple(max(low[axis], high[axis]) for axis in range(3))
    return minimum, maximum  # type: ignore[return-value]


def _as_role(op: Mapping[str, Any], key: str, roles: Mapping[str, str], path: str) -> str:
    value = op.get(key)
    if not isinstance(value, str) or not value:
        _fail(f"{path}.{key}", "must name a palette role or 'air'")
    if value != AIR_ROLE and value not in roles:
        _fail(
            f"{path}.{key}",
            f"unknown role {value!r}; declared roles: {sorted(roles)} (plus implicit 'air')",
        )
    return value


def _as_axis(op: Mapping[str, Any], path: str) -> str:
    value = op.get("axis")
    if value not in _AXES:
        _fail(f"{path}.axis", f"must be one of {_AXES}, got {value!r}")
    return value


def _validate_palette_roles(raw: Any) -> dict[str, str]:
    if not isinstance(raw, dict):
        _fail("palette_roles", f"expected an object mapping role -> block name, got {raw!r}")
    if not (MIN_ROLES <= len(raw) <= MAX_ROLES_TAKEN):
        _fail("palette_roles", f"expected {MIN_ROLES}-{MAX_ROLES} roles, got {len(raw)}")
    roles: dict[str, str] = {}
    for role, block in raw.items():
        if not isinstance(role, str) or not role.strip():
            _fail("palette_roles", f"role names must be non-empty strings, got {role!r}")
        if role == AIR_ROLE:
            _fail("palette_roles", "'air' is implicit and must not be declared as a role")
        if not isinstance(block, str) or not block.strip():
            _fail(f"palette_roles.{role}", f"block names must be non-empty strings, got {block!r}")
        normalized = block.strip()
        if not _BLOCK_ID.fullmatch(normalized):
            _fail(
                f"palette_roles.{role}",
                f"must be a namespaced Minecraft block id, got {block!r}",
            )
        roles[role] = normalized
    return roles


def _check_surface_supports_block(
    role: str, surface: str, roles: Mapping[str, str], path: str
) -> None:
    """Reject an ``attach`` whose block cannot survive on that surface.

    Resolved against the role's block name, which is all the support rules
    need -- no vocabulary involved. A block with no support rule at all stands
    anywhere and passes.
    """
    block = roles.get(role)
    if block is None:  # the implicit "air" role
        return
    name = block if ":" in block else f"minecraft:{block}"

    # A block whose support direction is a state can go on more than one
    # surface, and the interpreter writes the state that makes it legal there.
    # A lantern on a ceiling is a hanging lantern, not a mistake.
    dependent = STATE_DEPENDENT_SUPPORT.get(name)
    if dependent is not None:
        _, mapping = dependent
        if surface in {
            _SURFACE_FOR_SUPPORT_RULE.get(rule) for rule in mapping.values()
        }:
            return

    required = _SURFACE_FOR_SUPPORT_RULE.get(support_rule_for_block(name))
    if required is None or required == surface:
        return
    _fail(
        f"{path}.surface",
        f"{block!r} cannot hang on a {surface!r}: it needs {required!r}. "
        f"Use \"surface\": {required!r}, or attach {_SURFACE_HINT[surface]} instead."
        if surface in _SURFACE_HINT
        else f"{block!r} cannot hang on a {surface!r}: it needs {required!r}.",
    )


class _StateNotes(list):
    """What one validation changed about the draft's states, line by line.

    ``mend``: a value the block does not take is taken off as well, instead of
    being the error it is on a first reply (``validate_draft(mend_states=...)``).
    """

    def __init__(self, mend: bool = False) -> None:
        super().__init__()
        self.mend = mend


def _validate_cell(
    raw: Any, path: str, roles: Mapping[str, str], notes: _StateNotes | None = None
) -> Mapping[str, Any]:
    """One ``place`` cell: a position, a role and optional state hints."""
    if not isinstance(raw, dict):
        _fail(path, f"expected an object with 'pos' and 'block', got {raw!r}")
    if "pos" not in raw:
        _fail(path, "requires a 'pos' coordinate")
    cell = {
        "pos": _as_int3(raw["pos"], f"{path}.pos"),
        "block": _as_role(raw, "block", roles, path),
        "states": _validate_state_hints(raw.get("states"), f"{path}.states"),
    }
    _check_directional_states(cell["block"], cell["states"], roles, path)
    cell["states"] = _held_states(cell["block"], cell["states"], roles, path, notes)
    return cell


def _held_states(
    role: str,
    states: tuple[str, ...],
    roles: Mapping[str, str],
    path: str,
    notes: _StateNotes | None,
) -> tuple[str, ...]:
    """The cell's hints as its block can hold them (:mod:`block_table`).

    A property the block does not have is dropped: the game refuses the whole
    state for it (``oak_planks[half=lower]``, the town run's cell that could
    not be placed), and dropping it changes nothing anybody would have seen.
    A value the property does not take is different. The drafter meant
    something by ``facing=up`` on a ladder, dropping it turns the ladder north,
    and only the drafter knows which way it should have looked -- so that is an
    error with the values the block does take, and goes to the repair. In the
    repair's own reply it is taken off like the rest (``notes.mend``).

    A block the table does not know keeps every hint as written.
    """
    if not states:
        return states
    block = AIR_BLOCK_NAME if role == AIR_ROLE else roles.get(role)
    if block is None:
        return states
    settled = settle_states(block, states)
    if settled.invalid and not (notes is not None and notes.mend):
        written, values = settled.invalid[0]
        key, _, value = written.partition("=")
        _fail(
            f"{path}.states.{key}",
            f"{block!r} has no {key} {value!r}; its {key} is one of {list(values)}. "
            "Use one of these, or leave the property out.",
        )
    if notes is not None and settled.changed:
        notes.extend(f"{path}: {line}" for line in settled.notes(block))
    return settled.states


def is_stairs_block(block: str) -> bool:
    return block.split("[", 1)[0].endswith("_stairs")


def _check_directional_states(
    role: str, states: tuple[str, ...], roles: Mapping[str, str], path: str
) -> None:
    """Make a placed stair say which way it points.

    Every other orientation in a draft is recoverable from the finished
    volume: a torch has exactly one wall, a log has one run, a stair corner
    has the two neighbours that turn it. A single decorative stair has none of
    that. A chair, a bedside table, a counter, a step under a window -- they
    stand free, so the neighbourhood cannot say which way they were meant to
    look, and the palette entry then decodes as vanilla's default. That is
    `facing=north` for every one of them, which is why an interior full of
    stairs comes out all facing the same way.

    So this is asked for rather than guessed. It costs one property in the
    reply and the drafter is the only part of the pipeline that knows the
    intent -- it drew the table the chair is pulled up to.
    """
    block = roles.get(role)
    if block is None or not is_stairs_block(block):
        return
    facing = next((state[len("facing="):] for state in states if state.startswith("facing=")), None)
    if facing in _HORIZONTAL_FACINGS:
        return
    if facing is not None:
        # A stair only turns on the compass. "up", "north_east" or a typo is
        # dropped when the world decodes the palette entry, which puts the
        # stair back at the default this whole rule exists to avoid -- and
        # silently, because nothing downstream reads a state it does not own.
        _fail(
            f"{path}.states.facing",
            f"{facing!r} is not a direction a stair can face; use one of "
            f"{list(_HORIZONTAL_FACINGS)}.",
        )
    _fail(
        f"{path}.states",
        f"{block!r} is a stair and needs an explicit \"facing\": one of "
        f"{list(_HORIZONTAL_FACINGS)}. facing names the side the full-height "
        "part sits on -- a flight climbing north is facing=north, and a chair's "
        "back is on its facing side. Add \"half\": \"top\" as well for a "
        "table top, a counter or a cornice.",
    )


def _validate_state_hints(raw: Any, path: str) -> tuple[str, ...]:
    """Normalize state hints into ``("key=value", ...)``.

    Accepts both the ``{key: value}`` object an LLM writes and the
    ``["key=value", ...]`` list this function itself produces, so validating a
    normalized draft again is a no-op.

    Only the shape is checked here. Minecraft's palette string stays
    authoritative: the state resolver only replaces properties whose geometry
    it can determine and does not filter hints through a model vocabulary.
    """
    if raw is None:
        return ()
    if isinstance(raw, (list, tuple)):
        # The NORMALIZED form: `("key=value", ...)`, which JSON round-trips as
        # a list. Validation has to be idempotent through that round trip,
        # because offline tooling stores the normalized draft and validates it
        # again later (the bake-off dump, the candidate artifacts the training
        # repo scores). An LLM writes the object form below instead.
        items: list[tuple[Any, Any]] = []
        for entry in raw:
            if not isinstance(entry, str) or entry.count("=") != 1:
                _fail(path, f'expected "key=value" strings or a {{key: value}} object, got {raw!r}')
            key, _, value = entry.partition("=")
            items.append((key, value))
    elif isinstance(raw, dict):
        items = list(raw.items())
    else:
        _fail(path, f"expected an object mapping property -> value, got {raw!r}")
        raise AssertionError  # unreachable
    if len(items) > MAX_STATE_HINTS:
        _fail(path, f"at most {MAX_STATE_HINTS} states per block, got {len(items)}")
    hints: list[str] = []
    for key, value in items:
        if not isinstance(key, str) or not key.strip():
            _fail(path, f"property names must be non-empty strings, got {key!r}")
        if isinstance(value, bool):
            value = "true" if value else "false"
        elif isinstance(value, (int, float)) and not isinstance(value, bool):
            value = str(int(value))
        if not isinstance(value, str) or not value.strip():
            _fail(f"{path}.{key}", f"must be a non-empty string value, got {value!r}")
        if "=" in key or "=" in value:
            _fail(f"{path}.{key}", "property names and values must not contain '='")
        hints.append(f"{key.strip()}={value.strip()}")
    # Priority order, the same one the state slots and the resolver use, so an
    # identical hint set always interns to one cell.
    return tuple(canonicalize_state_keys_by_priority(hints, len(hints)))


def _validate_op(
    raw: Any, index: int, roles: Mapping[str, str], notes: _StateNotes | None = None
) -> Mapping[str, Any]:
    path = f"ops[{index}]"
    if not isinstance(raw, dict):
        _fail(path, f"expected an object, got {raw!r}")
    op_type = raw.get("type")
    if op_type not in OP_TYPES:
        _fail(f"{path}.type", f"must be one of {list(OP_TYPES)}, got {op_type!r}")

    if op_type == "mirror":
        return {"type": op_type, "axis": _as_axis(raw, path)}

    if op_type == "cylinder":
        y_low = _as_int(raw.get("y_min"), f"{path}.y_min")
        y_high = _as_int(raw.get("y_max"), f"{path}.y_max")
        radius = _as_int(raw.get("radius"), f"{path}.radius")
        if radius < 0:
            _fail(f"{path}.radius", "must be >= 0")
        return {
            "type": op_type,
            "center": _as_int2(raw.get("center"), f"{path}.center"),
            "y_min": min(y_low, y_high),
            "y_max": max(y_low, y_high),
            "radius": radius,
            "block": _as_role(raw, "block", roles, path),
            "hollow": _as_bool(raw, "hollow", path),
        }

    if op_type == "dome":
        radius = _as_int(raw.get("radius"), f"{path}.radius")
        if radius < 0:
            _fail(f"{path}.radius", "must be >= 0")
        return {
            "type": op_type,
            "center": _as_int2(raw.get("center"), f"{path}.center"),
            "y_base": _as_int(raw.get("y_base"), f"{path}.y_base"),
            "radius": radius,
            "block": _as_role(raw, "block", roles, path),
            "hollow": _as_bool(raw, "hollow", path),
        }

    if op_type == "mound":
        radius = _as_int(raw.get("radius"), f"{path}.radius")
        if radius < 0:
            _fail(f"{path}.radius", "must be >= 0")
        height = _as_int(raw.get("height"), f"{path}.height")
        if height < 1:
            _fail(f"{path}.height", "must be >= 1")
        return {
            "type": op_type,
            "center": _as_int2(raw.get("center"), f"{path}.center"),
            "y_base": _as_int(raw.get("y_base"), f"{path}.y_base"),
            "radius": radius,
            "height": height,
            "block": _as_role(raw, "block", roles, path),
        }

    if op_type == "line":
        if "from" not in raw or "to" not in raw:
            _fail(path, "requires 'from' and 'to' coordinates")
        return {
            "type": op_type,
            "from": _as_int3(raw["from"], f"{path}.from"),
            "to": _as_int3(raw["to"], f"{path}.to"),
            "block": _as_role(raw, "block", roles, path),
        }

    if op_type == "tree":
        shape = raw.get("shape")
        if shape not in _TREE_SHAPES:
            _fail(f"{path}.shape", f"must be one of {_TREE_SHAPES}, got {shape!r}")
        height = _as_int(raw.get("height"), f"{path}.height")
        if height < 1:
            _fail(f"{path}.height", "must be >= 1")
        crown_radius = _as_int(raw.get("crown_radius", max(1, height // 3)), f"{path}.crown_radius")
        if crown_radius < 0:
            _fail(f"{path}.crown_radius", "must be >= 0")
        return {
            "type": op_type,
            "position": _as_int2(raw.get("position"), f"{path}.position"),
            "y_base": _as_int(raw.get("y_base"), f"{path}.y_base"),
            "height": height,
            "crown_radius": crown_radius,
            "shape": shape,
            "trunk": _as_role(raw, "trunk", roles, path),
            "leaves": _as_role(raw, "leaves", roles, path),
        }

    if op_type == "place":
        cells = raw.get("cells")
        if not isinstance(cells, list) or not cells:
            _fail(f"{path}.cells", "must be a non-empty array of {'pos', 'block'} objects")
        if len(cells) > MAX_PLACE_CELLS:
            _fail(
                f"{path}.cells",
                f"too many cells ({len(cells)}); at most {MAX_PLACE_CELLS} per op. "
                "Use a shape op for anything larger.",
            )
        return {
            "type": op_type,
            "cells": tuple(
                _validate_cell(cell, f"{path}.cells[{index}]", roles, notes)
                for index, cell in enumerate(cells)
            ),
        }

    if op_type == "path":
        if "from" not in raw or "to" not in raw:
            _fail(path, "requires 'from' and 'to' [x, z] coordinates")
        width = _as_int(raw.get("width", 2), f"{path}.width")
        if width < 1:
            _fail(f"{path}.width", "must be >= 1")
        return {
            "type": op_type,
            "from": _as_int2(raw["from"], f"{path}.from"),
            "to": _as_int2(raw["to"], f"{path}.to"),
            "y": _as_int(raw.get("y"), f"{path}.y"),
            "width": width,
            "block": _as_role(raw, "block", roles, path),
        }

    minimum, maximum = _as_box(raw, path)
    op: dict[str, Any] = {
        "type": op_type,
        "min": minimum,
        "max": maximum,
        "block": _as_role(raw, "block", roles, path),
    }
    if op_type == "hollow_box":
        thickness = _as_int(raw.get("wall_thickness", 1), f"{path}.wall_thickness")
        if thickness < 1:
            _fail(f"{path}.wall_thickness", "must be >= 1")
        op["wall_thickness"] = thickness
    elif op_type == "arch":
        op["axis"] = _as_axis(raw, path)
    elif op_type == "roof_gable":
        op["axis"] = _as_axis(raw, path)
        op["close_gables"] = _as_bool(raw, "close_gables", path, default=True)
        op["gable_block"] = (
            _as_role(raw, "gable_block", roles, path) if "gable_block" in raw else op["block"]
        )
        # None is "not named": the rasterizer then looks for the roof material's full block
        # among the declared roles before it falls back to the gable's.
        op["ridge_block"] = (
            _as_role(raw, "ridge_block", roles, path) if raw.get("ridge_block") is not None else None
        )
    elif op_type == "pyramid":
        op["hollow"] = _as_bool(raw, "hollow", path)
    elif op_type == "terrace":
        direction = raw.get("direction")
        if direction not in _DIRECTIONS:
            _fail(f"{path}.direction", f"must be one of {_DIRECTIONS}, got {direction!r}")
        op["direction"] = direction
    elif op_type == "staircase":
        direction = raw.get("direction")
        if direction not in _DIRECTIONS:
            _fail(f"{path}.direction", f"must be one of {_DIRECTIONS}, got {direction!r}")
        # 3 is the comfortable default: 2 is the bare geometric minimum for a
        # player, which leaves no room at all where the diagonal ascent meets a
        # floor edge, and that is exactly where staircases felt unwalkable.
        headroom = _as_int(raw.get("headroom", 3), f"{path}.headroom")
        if headroom < 2:
            _fail(f"{path}.headroom", "must be >= 2 so the staircase is walkable")
        run_axis = 0 if direction in ("+x", "-x") else 2
        run = maximum[run_axis] - minimum[run_axis]
        rise = maximum[1] - minimum[1]
        # `run` counts the gaps between the run ends, so the flight has run + 1
        # treads -- and the first of them already sits a block above `min_y`,
        # which is why a rise of N is walkable with N - 1 steps of run.
        if run + 1 < rise:
            _fail(
                path,
                f"horizontal run ({run}) is too short for a vertical rise of {rise}"
                " with one-block steps",
            )
        op["direction"] = direction
        op["headroom"] = headroom
    elif op_type == "crenellation":
        spacing = _as_int(raw.get("spacing", 2), f"{path}.spacing")
        if spacing < 1:
            _fail(f"{path}.spacing", "must be >= 1")
        op["spacing"] = spacing
    elif op_type == "attach":
        surface = raw.get("surface")
        if surface not in _SURFACES:
            _fail(f"{path}.surface", f"must be one of {_SURFACES}, got {surface!r}")
        _check_surface_supports_block(op["block"], surface, roles, path)
        # `attach` writes one cell repeatedly and carries no per-cell state, so
        # a stairs role here is a whole surface of identically pointing stairs.
        # `place` is where a stair can say which way it looks.
        if is_stairs_block(roles.get(op["block"], "")):
            _fail(
                f"{path}.block",
                f"{roles[op['block']]!r} is a stair: \"attach\" gives every cell the "
                "same orientation, so a stair placed by it faces one way down the "
                "whole surface. Use \"place\" cells with an explicit \"facing\" "
                "instead, or attach a block that has no direction.",
            )
        spacing = _as_int(raw.get("spacing", 2), f"{path}.spacing")
        if spacing < 1:
            _fail(f"{path}.spacing", "must be >= 1")
        # ct38: under a ceiling an even grid, elsewhere the op's first rule; the draft may ask for either.
        pattern = raw.get("pattern", "grid" if surface == "ceiling" else "diagonal")
        if pattern not in _PATTERNS:
            _fail(f"{path}.pattern", f"must be one of {_PATTERNS}, got {pattern!r}")
        op["surface"] = surface
        op["spacing"] = spacing
        op["pattern"] = pattern
    elif op_type == "scatter":
        density = raw.get("density")
        if not isinstance(density, (int, float)) or isinstance(density, bool):
            _fail(f"{path}.density", f"must be a number in [0, 1], got {density!r}")
        if not (0.0 <= float(density) <= 1.0):
            _fail(f"{path}.density", f"must be in [0, 1], got {density!r}")
        op["density"] = float(density)
        op["on"] = _as_role(raw, "on", roles, path)
    return op


def validate_draft(
    raw: Any,
    target_size: tuple[int, int, int],
    grade_y: int | None = None,
    materials: str | None = None,
    *,
    mend_states: bool = False,
    entrance: tuple[str, int] | None = None,
) -> DraftDsl:
    """Validate one parsed draft JSON object against the DSL and target size.

    Raises :class:`DraftValidationError` with a path-prefixed, repair-friendly
    message on the first problem found. Unknown extra keys are ignored so
    minor LLM sloppiness does not force a retry.

    ``materials`` is the request's level (:mod:`block_policy`). Under
    ``survival`` a role naming a block that level leaves out fails the draft,
    with every such role in one message so that one repair can fix them all.
    The failure is at ``palette_roles``, not at an op: dropping ops cannot mend
    it, so a draft that keeps such a block after its repair fails whole rather
    than being placed with holes where the block was meant to go.

    ``mend_states`` is for the reply to a repair: a state value its block does
    not take is then taken off and noted instead of failing the draft. The
    model has had its one chance to say what it meant, and the alternative
    there is to drop the whole ``place`` op for one property of one cell.

    ``entrance`` is the main entrance the planner fixed (side, offset along
    it). With it and a grade a first reply is also walked (round ct27): a room
    nobody can enter that code cannot give a doorway is an error with the
    room's box. Without it nothing says where a building is entered, and
    nothing is asked.
    """
    if not isinstance(raw, dict):
        raise DraftValidationError(f"top level: expected a single JSON object, got {type(raw).__name__}")

    name = raw.get("name", "draft")
    if not isinstance(name, str):
        _fail("name", f"must be a string, got {name!r}")

    # The size is validated against the target size, so the coordinate bound
    # does not apply (degenerate but legal targets can exceed it).
    size = _as_int3(raw.get("size"), "size", bound=None)
    expected = tuple(int(v) for v in target_size)
    if size != expected:
        _fail("size", f"must equal the target size {list(expected)}, got {list(size)}")
    if any(v <= 0 for v in size):
        _fail("size", f"sizes must be positive, got {list(size)}")

    raw_grade = raw.get("grade_y")
    validated_grade: int | None = None
    if grade_y is not None:
        validated_grade = _as_int(raw_grade, "grade_y", bound=None)
        if validated_grade != int(grade_y):
            _fail("grade_y", f"must equal the requested local grade {int(grade_y)}, got {validated_grade}")
    elif raw_grade is not None:
        validated_grade = _as_int(raw_grade, "grade_y", bound=None)
    if validated_grade is not None and not 0 <= validated_grade < size[1]:
        _fail("grade_y", f"must be inside local Y range 0..{size[1] - 1}, got {validated_grade}")

    roles = _validate_palette_roles(raw.get("palette_roles"))
    unplaceable = unplaceable_roles(roles)
    if unplaceable:
        listed = "; ".join(f'"{role}": {why}' for role, why in unplaceable.items())
        _fail(
            "palette_roles",
            f"these roles name something that cannot be placed as a block: {listed}. Give each a real "
            "block instead (for a hanging net or rope: a fence, a trapdoor, a cobweb, a chain) and keep "
            "the ops as they are",
        )
    # ct16: a `minecraft:` id this version does not have. The castle town of 2026-12-01 had a
    # guildhall of "minecraft:glass_panes"; the id passed through and its builder refused the
    # building. Read as the one block it can mean, or told to the repair with the names near it.
    renamed_roles: list[str] = []
    no_such: dict[str, str] = {}
    for role, block in list(roles.items()):
        wrong = unknown_block(block)
        if wrong is None:
            continue
        if wrong.meant is not None:
            states = block[block.index("[") :] if "[" in block else ""
            roles[role] = f"minecraft:{wrong.meant}{states}"
            renamed_roles.append(
                f'palette_roles["{role}"]: {wrong.name} read as minecraft:{wrong.meant} '
                f"(Minecraft {BLOCK_TABLE_VERSION} has no {wrong.name})"
            )
        else:
            near = f" (near it: {', '.join('minecraft:' + name for name in wrong.near)})" if wrong.near else ""
            no_such[role] = f"{wrong.name}{near}"
    if no_such:
        listed = "; ".join(f'"{role}": {what}' for role, what in no_such.items())
        _fail(
            "palette_roles",
            f"these roles name a block Minecraft {BLOCK_TABLE_VERSION} does not have: {listed}. "
            "Give each the id of a real block and keep the ops as they are",
        )
    forbidden = forbidden_roles(roles, materials)
    if forbidden:
        listed = "; ".join(f'"{role}": {why}' for role, why in forbidden.items())
        _fail(
            "palette_roles",
            f"this build is put up by hand in survival and may not use: {listed}. "
            "Give each of these roles an ordinary block of similar colour instead "
            "(wood, planks, stone, bricks, terracotta, wool, glass) and keep the ops as they are",
        )

    ops_raw = raw.get("ops")
    if not isinstance(ops_raw, list) or not ops_raw:
        _fail("ops", "must be a non-empty array of op objects")
    if len(ops_raw) > MAX_OPS:
        _fail("ops", f"too many ops ({len(ops_raw)}); at most {MAX_OPS} are allowed")
    notes = _StateNotes(mend=bool(mend_states))
    notes.extend(renamed_roles)
    ops = tuple(_validate_op(op, index, roles, notes) for index, op in enumerate(ops_raw))
    # ct14: a lamp a survival build cannot have is no reason for the repair; its cells are set
    # as lanterns when the draft is composed (state_resolver). Said here so the log has it.
    notes.extend(
        f'palette_roles["{role}"]: {block} is set as {LIGHT_FALLBACK_LANTERN} (a lamp a survival build has)'
        for role, block in light_fallback_roles(roles, materials).items()
    )

    dsl = DraftDsl(
        name=name,
        size=size,
        grade_y=validated_grade,
        palette_roles=roles,
        ops=ops,
        state_notes=tuple(notes),
    )
    if not mend_states:
        dsl = _check_walkable(dsl, entrance)
    return dsl


def _check_walkable(dsl: DraftDsl, entrance: tuple[str, int] | None) -> DraftDsl:
    """A first reply drawn and walked: its staircases (ct18, ct25, ct26) and its rooms (ct27).

    The rasterizer mends what it can, so what fails here is what only the drafter can put
    right. The repair's reply is not asked again: it is built with what code can mend, and the
    rest is in the log.

    ct49: a storey one cell high that the rooms' pass cannot give the roof space is raised by a
    cell in the draft itself where the box has the room (:mod:`raise_storey`); the draft returned
    is then the raised one.
    """
    walked = entrance is not None and dsl.grade_y is not None
    if not walked and not any(op["type"] == "staircase" for op in dsl.ops):
        return dsl
    if walked:
        from building_inference.draft.raise_storey import raise_low_storeys

        dsl, _, _ = raise_low_storeys(dsl, entrance)
    from building_inference.draft.interpreter import LOW_STOREY, enforce_entrance, rasterize

    drawn = rasterize(dsl, seed=0)
    faults = drawn.stair_faults
    if walked:
        # ct29: a flight into a storey one cell high is the storey's fault. Where the draft is
        # walked the rooms' pass raises that storey or names it with its box, below.
        faults = tuple(fault for fault in faults if LOW_STOREY not in fault)
    if faults:
        path, _, message = faults[0].partition(": ")
        _fail(path, message + (f" (and {len(faults) - 1} more staircase(s) like it)" if len(faults) > 1 else ""))
    if not walked:
        return dsl
    from building_inference.draft.walkability import open_rooms

    try:
        enforce_entrance(drawn, grade_y=dsl.grade_y, side=entrance[0], offset=entrance[1])
    except ValueError:
        return dsl  # an entrance the box cannot hold: the backend says so when it composes
    report = open_rooms(drawn.blocks, drawn.states, drawn.written, grade_y=dsl.grade_y, entrance=entrance)
    if report.faults:
        path, _, message = report.faults[0].partition(": ")
        others = [room.box() for room in report.rooms[1:4]]
        more = f" (and {len(report.faults) - 1} more room(s) like it: {'; '.join(others)})" if others else ""
        _fail(path, message + more)
    return dsl
