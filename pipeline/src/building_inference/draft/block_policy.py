"""Which blocks a draft may be made of: the materials level of a request.

A draft could name any block there is, and for a build placed by command that
is right. Built by an agent in survival it is not: the fishing village of the
settlement run of 2026-11-29 came with coral and ice, each of which drops as
itself only to a silk touch tool, and a handful of such blocks costs an agent
hours for a decoration nobody asked for.

So a request carries a level:

- ``any``: every block (the default, and what `/v1` did before the field).
- ``survival``: nothing a survival player cannot come by in the ordinary
  course of building. That leaves out what cannot be had at all, what takes
  silk touch to pick up, and a short list of blocks whose price is a boss, a
  monument or a stack of diamonds.

The level is said twice. The prompt tells the drafter, so that it designs
within it; :func:`forbidden_roles` is what the validator calls, so that a draft
which names such a block anyway is rejected by name and the repair retry picks
another. Nothing is substituted: which oak replaces a coral is a design
decision, and the design is the model's. The one exception is a lamp
(:data:`SURVIVAL_LIGHT_FALLBACKS`, ct14).

**Not a block registry.** These are deny patterns over block names. An id no
pattern matches passes, whatever it is, and an id of another namespace is not
judged at all -- the rule that unknown valid ids pass through stands.

The first two lists are the agent's own (`src/build/materials.ts`, where they
decide what a builder can carry), copied here because the drafter runs in
another process and language. `src/build/materialsPolicy.test.ts` reads this
file and fails when the two differ; change them together.
"""
from __future__ import annotations

from fnmatch import fnmatchcase
from typing import Iterable, Mapping

MATERIALS_ANY = "any"
MATERIALS_SURVIVAL = "survival"
MATERIALS_LEVELS = (MATERIALS_ANY, MATERIALS_SURVIVAL)

#: Blocks a survival player cannot have. (materials.ts: UNOBTAINABLE)
SURVIVAL_UNOBTAINABLE = (
    "bedrock", "barrier", "light", "structure_void", "structure_block", "jigsaw", "*command_block", "spawner", "trial_spawner",
    "vault", "end_portal_frame", "end_portal", "end_gateway", "reinforced_deepslate", "budding_amethyst", "petrified_oak_slab",
    "infested_*", "frogspawn", "suspicious_sand", "suspicious_gravel", "chorus_plant", "moving_piston", "frosted_ice",
    "test_block", "test_instance_block", "player_head", "player_wall_head",
)

#: Blocks that drop as themselves only to a silk touch tool. (materials.ts: SILK_TOUCH)
SURVIVAL_SILK_TOUCH = (
    "*_ore", "grass_block", "mycelium", "podzol", "ice", "packed_ice", "blue_ice", "turtle_egg", "bee_nest", "*_mushroom_block",
    "mushroom_stem", "sculk", "sculk_vein", "sculk_catalyst", "sculk_shrieker", "sculk_sensor", "amethyst_cluster", "*_amethyst_bud",
    "crimson_nylium", "warped_nylium", "creaking_heart", "tube_coral*", "brain_coral*", "bubble_coral*", "fire_coral*", "horn_coral*",
    "dead_*_coral", "dead_*_coral_fan",
)

#: Of the silk touch list, the blocks a builder places from something ordinary instead
#: (dirt, onto which the grass spreads by itself), so a draft may name them.
#: (materials.ts: the PLACED_FROM entries that a silk touch pattern matches)
SURVIVAL_PLACED_FROM_OTHER = ("grass_block", "mycelium")

#: Blocks a player can have, at a price no building is worth: a boss, an ocean monument, the
#: End, or a stack of gems. This list is the drafter's alone; a builder can carry all of them.
SURVIVAL_COSTLY = (
    "beacon", "conduit", "dragon_egg", "dragon_head", "dragon_wall_head", "netherite_block", "ancient_debris", "diamond_block",
    "emerald_block", "sponge", "wet_sponge", "heavy_core", "lodestone", "respawn_anchor", "ender_chest", "*shulker_box",
    "end_rod", "end_stone", "end_stone_brick*", "purpur_*", "chorus_flower", "sea_lantern", "prismarine*", "dark_prismarine*",
    "wither_skeleton_skull", "wither_skeleton_wall_skull", "wither_rose",
)

#: ct14 (the owner, 2026-12-01, after a town of fifty modern buildings: 45 of the drafter's 95
#: replies were the one repair, every one for a sea lantern): a costly block that is a lamp and
#: nothing else is not sent back to the model. The draft keeps its role, and the cells are set as
#: an ordinary lantern where one can stand or hang, and as the full block below where it can do
#: neither (:func:`building_inference.draft.state_resolver.resolve_states`). The one substitution
#: this module makes: which lamp lights a room is not the design decision that which wood stands
#: for a coral is, and it cost a whole second draft every time.
SURVIVAL_LIGHT_FALLBACKS = ("sea_lantern", "end_rod")
#: What such a lamp becomes where a lantern has something to stand on or to hang from.
LIGHT_FALLBACK_LANTERN = "minecraft:lantern"
#: And where it has neither (a lamp set into a ceiling one block thick): a full block that
#: lights, which a survival player brings from the Nether.
LIGHT_FALLBACK_BLOCK = "minecraft:glowstone"

_REASONS = (
    (SURVIVAL_UNOBTAINABLE, "cannot be had in survival"),
    (SURVIVAL_SILK_TOUCH, "takes a silk touch tool to pick up"),
    (SURVIVAL_COSTLY, "is far too rare for a building"),
)


#: Names a draft reaches for that are no block at any level: items (a net "of string" -- the block
#: is tripwire, and the builder refused the whole hut over it in the run of 2026-11-29) and
#: entities (a result never carries entities). Not a registry either: a short list of the mistakes
#: seen and the ones next to them. Anything else still passes through unjudged.
NOT_BLOCKS = (
    "string", "stick", "fishing_rod", "bucket", "water_bucket", "lava_bucket", "paper", "book", "bowl",
    "leather", "feather", "coal", "charcoal", "flint", "arrow", "bow", "lead", "iron_ingot", "gold_ingot",
    "copper_ingot", "diamond", "emerald", "cod", "salmon", "bread", "apple", "wheat_seeds", "rope", "net",
    "fishing_net", "item_frame", "glow_item_frame", "painting", "armor_stand", "minecart", "end_crystal",
    "*_boat", "*_chest_boat",
)


def not_a_block(block: str) -> bool:
    """Whether a `minecraft:` name is an item or an entity a draft cannot place (see NOT_BLOCKS)."""
    base = str(block).split("[", 1)[0]
    namespace, _, name = base.rpartition(":")
    return namespace in ("", "minecraft") and any(fnmatchcase(name, pattern) for pattern in NOT_BLOCKS)


def unplaceable_roles(roles: Mapping[str, str]) -> dict[str, str]:
    """Every role whose block is no block at all, with the reason, whatever the materials level."""
    return {
        role: f"{str(block).split('[', 1)[0]} is an item or an entity, not a block"
        for role, block in roles.items()
        if not_a_block(block)
    }


def normalize_materials(value: str | None) -> str:
    """The level a request means; nothing said is ``any``."""
    level = (value or MATERIALS_ANY).strip().lower()
    if level not in MATERIALS_LEVELS:
        raise ValueError(f"materials must be one of {MATERIALS_LEVELS}, got {value!r}")
    return level


def survival_objection(block: str) -> str | None:
    """Why a survival build may not use this block, or ``None`` when it may."""
    base = str(block).split("[", 1)[0]
    namespace, _, name = base.rpartition(":")
    if namespace not in ("", "minecraft"):
        return None
    if name in SURVIVAL_PLACED_FROM_OTHER:
        return None
    for patterns, reason in _REASONS:
        if any(fnmatchcase(name, pattern) for pattern in patterns):
            return reason
    return None


def light_fallback(block: str) -> bool:
    """Whether a survival build sets this block as an ordinary lamp instead of refusing it."""
    base = str(block).split("[", 1)[0]
    namespace, _, name = base.rpartition(":")
    return namespace in ("", "minecraft") and name in SURVIVAL_LIGHT_FALLBACKS


def forbidden_roles(roles: Mapping[str, str], materials: str | None) -> dict[str, str]:
    """Every role whose block the level leaves out, with the reason, in the draft's order.

    Not the lamps of :data:`SURVIVAL_LIGHT_FALLBACKS`: those are set as lanterns (ct14).
    """
    if normalize_materials(materials) != MATERIALS_SURVIVAL:
        return {}
    found: dict[str, str] = {}
    for role, block in roles.items():
        reason = survival_objection(block)
        if reason is not None and not light_fallback(block):
            found[role] = f"{str(block).split('[', 1)[0]} {reason}"
    return found


def light_fallback_roles(roles: Mapping[str, str], materials: str | None) -> dict[str, str]:
    """The roles of a survival draft whose lamp is set as a lantern, role to the block it named."""
    if normalize_materials(materials) != MATERIALS_SURVIVAL:
        return {}
    return {role: str(block).split("[", 1)[0] for role, block in roles.items() if light_fallback(block)}


def materials_directive(materials: str | None) -> str:
    """The prompt's lines for a level, or the empty string when it restricts nothing."""
    if normalize_materials(materials) != MATERIALS_SURVIVAL:
        return ""
    return (
        "- MATERIALS: this build is put up by hand in survival, block by block, from what a player\n"
        "  gathers, crafts and smelts with ordinary tools. Use wood, planks, stone and its bricks,\n"
        "  cobblestone, sandstone, bricks, terracotta, wool, glass, clay, dirt, gravel, sand, hay,\n"
        "  leaves, fences, doors, trapdoors, lanterns, torches, and Nether stone if the request\n"
        "  asks for it. Do NOT use a block that takes silk touch to pick up (any ore, ice of any\n"
        "  kind, live coral, sculk, mushroom blocks, bee nests, podzol), one that cannot be had\n"
        "  at all (bedrock, spawners, budding amethyst, infested stone), or one that costs a boss\n"
        "  or a monument (beacon, sponge, prismarine, sea lanterns, End stone, purpur, diamond,\n"
        "  emerald and netherite blocks). A draft naming one is rejected; when the request asks\n"
        "  for such a look, reach it with ordinary blocks of the same colour.\n"
    )


def composer_directive(materials: str | None) -> str:
    """The same level for the model that writes the buildings' prompts."""
    if normalize_materials(materials) != MATERIALS_SURVIVAL:
        return ""
    return (
        "MATERIALS: these buildings are put up by hand in survival. Write every plot prompt in\n"
        "    blocks a player gathers, crafts or smelts with ordinary tools: wood and planks, stone\n"
        "    and its bricks, cobblestone, sandstone, bricks, terracotta, wool, glass, hay, leaves.\n"
        "    Name no block that takes silk touch (ore, ice, live coral, sculk, mushroom blocks),\n"
        "    none that cannot be had (spawners, bedrock), and none that costs a boss or a monument\n"
        "    (beacon, sponge, prismarine, sea lanterns, End stone, purpur, diamond, emerald or\n"
        "    netherite blocks). Carry a theme with colour and shape instead: a fishing village is\n"
        "    nets, barrels, weathered wood and blue wool, not coral."
    )


def excluded_patterns() -> Iterable[str]:
    """Every deny pattern of the survival level (for tests and tools)."""
    for patterns, _ in _REASONS:
        yield from patterns


__all__ = [
    "MATERIALS_ANY",
    "MATERIALS_LEVELS",
    "MATERIALS_SURVIVAL",
    "SURVIVAL_COSTLY",
    "SURVIVAL_PLACED_FROM_OTHER",
    "SURVIVAL_SILK_TOUCH",
    "SURVIVAL_UNOBTAINABLE",
    "NOT_BLOCKS",
    "not_a_block",
    "unplaceable_roles",
    "composer_directive",
    "excluded_patterns",
    "forbidden_roles",
    "materials_directive",
    "normalize_materials",
    "survival_objection",
]
