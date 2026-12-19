"""Generic Minecraft block-state string helpers.

The deterministic draft path deliberately has no block or state vocabulary.
It keeps every syntactically valid property supplied by Minecraft or the LLM
and only overwrites properties whose geometry it can determine itself.
"""
from __future__ import annotations

from collections.abc import Iterable


_STATE_PRIORITY = (
    "facing",
    "axis",
    "half",
    "part",
    "shape",
    "hinge",
    "rotation",
    "type",
)
_PRIORITY = {name: index for index, name in enumerate(_STATE_PRIORITY)}


def canonicalize_state_keys_by_priority(
    state_keys: Iterable[str], max_slots: int | None = None
) -> list[str]:
    """Deduplicate properties by key and return a stable canonical order.

    The last value wins, matching how a later deterministic placement pass
    refines an earlier LLM hint. ``max_slots`` is accepted for callers that
    used the former model helper, but no truncation is performed unless an
    explicit limit is supplied.
    """
    by_key: dict[str, str] = {}
    for raw in state_keys:
        key, separator, value = str(raw).partition("=")
        key, value = key.strip(), value.strip()
        if separator and key and value:
            by_key[key] = f"{key}={value}"
    ordered = sorted(
        by_key.values(),
        key=lambda item: (
            _PRIORITY.get(item.split("=", 1)[0], len(_PRIORITY)),
            item.split("=", 1)[0],
            item,
        ),
    )
    return ordered if max_slots is None else ordered[:max_slots]


def parse_block_state(value: str) -> tuple[str, tuple[str, ...]]:
    """Split ``minecraft:block[key=value]`` without filtering properties."""
    text = value.strip()
    if "[" not in text:
        return text, ()
    block, tail = text.split("[", 1)
    if not tail.endswith("]"):
        return text, ()
    states = canonicalize_state_keys_by_priority(tail[:-1].split(","))
    return block.strip(), tuple(states)


def format_block_state(block: str, states: Iterable[str] = ()) -> str:
    """Build one canonical Sponge palette entry."""
    normalized = canonicalize_state_keys_by_priority(states)
    return block if not normalized else f"{block}[{','.join(normalized)}]"


def get_block_rule_key(block: str) -> str | None:
    """Classify only geometry families needed by deterministic placement.

    This is suffix-based rather than a registry snapshot: new wood types and
    bed colours automatically inherit the same rules without updating a JSON
    list or substitution table.
    """
    name = block.split("[", 1)[0]
    if name.endswith("_door"):
        return "__door__"
    if name.endswith("_bed"):
        return "__bed__"
    if name.endswith("_stairs"):
        return "__stairs__"
    if name.endswith("_slab"):
        return "__slab__"
    if name.endswith("_wall"):
        return "__wall__"
    if name.endswith("_fence"):
        return "__fence__"
    if name.endswith("_pane") or name in {"minecraft:glass_pane", "minecraft:iron_bars"}:
        return "__pane__"
    if name.endswith("_wall_torch"):
        return "__wall_torch__"
    if name.endswith("_wall_sign") or name.endswith("_wall_hanging_sign"):
        return "__wall_sign__"
    if name == "minecraft:ladder":
        return "__ladder__"
    if name.endswith("_chest") or name == "minecraft:chest":
        return "__chest__"
    if name in {
        "minecraft:furnace",
        "minecraft:blast_furnace",
        "minecraft:smoker",
        "minecraft:dispenser",
        "minecraft:dropper",
    }:
        return "__lit_block__"
    path = name.partition(":")[2]
    if path.endswith(("_log", "_wood", "_stem", "_hyphae", "_pillar")) or name in {
        "minecraft:bone_block",
        "minecraft:hay_block",
        "minecraft:basalt",
        "minecraft:polished_basalt",
    }:
        return "__axis_block__"
    return None


def state_dict(states: Iterable[str]) -> dict[str, str]:
    return {
        key: value
        for raw in states
        for key, separator, value in (str(raw).partition("="),)
        if separator and key and value
    }


def with_state(states: Iterable[str], key: str, value: str) -> tuple[str, ...]:
    values = state_dict(states)
    if value:
        values[key] = value
    else:
        values.pop(key, None)
    return tuple(canonicalize_state_keys_by_priority(f"{k}={v}" for k, v in values.items()))


__all__ = [
    "canonicalize_state_keys_by_priority",
    "format_block_state",
    "get_block_rule_key",
    "parse_block_state",
    "state_dict",
    "with_state",
]
