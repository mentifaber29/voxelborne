"""Which states a block can hold, and a draft's states held to that.

The rest of ``draft/`` works on names: a ``*_stairs`` is a stair, a ``*_slab``
a slab, and a block id nobody has seen passes through. That is right for
*which blocks* a draft may name, and it was wrong for *which states* it may
give them, because a state the block does not have is not a harmless extra.
The town run of 2026-12-01 (the agent repository's rounds ct6 and ct9): a draft
placed ``oak_planks`` with ``half=lower``, the schematic carried
``minecraft:oak_planks[half=lower]``, and the server answered every attempt to
place it with "Block minecraft:oak_planks does not have property 'half'". One
cell of a building stayed unbuilt for half an hour.

So the states, and only the states, are checked against the game:
:mod:`block_state_table` lists every block of the version this repository's
servers run with its properties and their values. It is generated from the
minecraft-data the builder itself reads and a test on that side fails when the
two differ.

What it is not, on purpose:

* **Not a list of allowed blocks.** A block of another namespace, or one
  renamed since, is left exactly as written, states and all. A ``minecraft:``
  id the table does not list is no block of this version, though
  (:func:`unknown_block`, the agent repository's round ct16): the castle town
  of 2026-12-01 had a guildhall of ``minecraft:glass_panes``, and its builder
  refused the whole building for the name. Such an id is read as the block it
  plainly means where there is exactly one (a plural), and is sent to the one
  repair otherwise.
* **Not a substitution table.** No block is ever exchanged for another. The
  only rewrites are of a state, and only where the meaning is not in doubt
  (:data:`_VALUE_ALIASES`, and ``half`` on a slab, which is its ``type``), and
  of a misspelt name into the one block it can mean.

Three callers, from the model's reply to the file:

1. the validator (``dsl._validate_cell``) settles the hints of every ``place``
   cell. A property the block lacks is dropped -- the game would have refused
   it, so nothing is lost -- and noted. A value the property does not take is
   a validation error with the values it does take, which sends it to the one
   repair: the model meant something, and only it knows what;
2. the state resolver's first pass does the same to whatever the rasterizer
   produced, before any neighbourhood rule reads a state;
3. the backend settles every cell the draft writes once more as it formats
   the palette entry, so that no later pass can put one back.
"""
from __future__ import annotations

from collections.abc import Iterable, Mapping
from dataclasses import dataclass
from functools import lru_cache

from building_inference.draft.block_state_table import BLOCKS, DATA_VERSION, SHAPES, VERSION
from building_inference.draft.block_states import canonicalize_state_keys_by_priority

#: The same half of a block under the two names the game uses for it: a door
#: and a tall plant have ``upper``/``lower``, a stair and a trapdoor
#: ``top``/``bottom``. A drafter that mixes them up means the obvious thing.
_VALUE_ALIASES = {"lower": "bottom", "upper": "top", "bottom": "lower", "top": "upper"}


@dataclass(frozen=True)
class Settled:
    """A block's states as the game can hold them, and what was changed."""

    states: tuple[str, ...]
    #: ``key=value`` of properties the block does not have. Taken off.
    dropped: tuple[str, ...] = ()
    #: ``(written, held)``: a state rewritten into the block's own words.
    renamed: tuple[tuple[str, str], ...] = ()
    #: ``(written, the values that property takes)``. Taken off as well; the
    #: validator makes an error of these instead of using the result.
    invalid: tuple[tuple[str, tuple[str, ...]], ...] = ()

    @property
    def changed(self) -> bool:
        return bool(self.dropped or self.renamed or self.invalid)

    def notes(self, block: str) -> list[str]:
        """One short line per change, for the log."""
        lines = [f"{state} taken off {block}, which has no such property" for state in self.dropped]
        lines += [f"{written} read as {held} on {block}" for written, held in self.renamed]
        lines += [
            f"{written} taken off {block}, whose {written.split('=', 1)[0]} is one of {', '.join(values)}"
            for written, values in self.invalid
        ]
        return lines


def known_properties(block: str) -> Mapping[str, tuple[str, ...]] | None:
    """Property -> values for a block of the table; ``None`` for one it does not know."""
    name = block.split("[", 1)[0].strip()
    namespace, separator, path = name.partition(":")
    if separator and namespace != "minecraft":
        return None
    index = BLOCKS.get(path if separator else name)
    return None if index is None else SHAPES[index]


#: Names of before the builder reads as their current ones (the agent's
#: `src/build/blockData.ts` RENAMED): not in the table, and no mistake.
_RENAMED_SINCE = frozenset({"grass", "grass_path", "chain"})

#: The bed a name with no colour of the game is read as ("oak_bed", "bed", "wooden_bed").
_COLOURLESS_BED = "red_bed"


@dataclass(frozen=True)
class UnknownBlock:
    """A ``minecraft:`` id this version does not have."""

    name: str
    #: The one block it plainly means (a plural, a slip of a letter), or ``None``.
    meant: str | None
    #: Up to three names of the version that read alike, for the repair's message.
    near: tuple[str, ...]


def unknown_block(block: str) -> UnknownBlock | None:
    """What is wrong with a block id, or ``None`` when this side has nothing to say of it.

    Nothing to say: a block of the table, one of another namespace, one renamed since.
    """
    name = block.split("[", 1)[0].strip()
    namespace, separator, path = name.partition(":")
    if separator and namespace != "minecraft":
        return None
    path = path if separator else name
    if path in BLOCKS or path in _RENAMED_SINCE:
        return None
    return _unknown(path)


@lru_cache(maxsize=1024)
def _unknown(path: str) -> UnknownBlock:
    from difflib import get_close_matches

    plurals = [candidate for candidate in (path[:-1], path[:-2]) if path.endswith("s") and candidate in BLOCKS]
    near = tuple(get_close_matches(path, BLOCKS.keys(), n=3, cutoff=0.8))
    meant: str | None = None
    if plurals:
        meant = plurals[0]
    elif path == "bed" or path.endswith(("_bed", "_beds")):
        # ct24: a bed has a colour and no wood. "oak_bed" came at the first reply and again at
        # the repair (three buildings of two towns failed for it), so it is read as a bed.
        meant = _COLOURLESS_BED
    else:
        # One name of the version is this one but for a letter, and no second one is as near.
        close = get_close_matches(path, BLOCKS.keys(), n=2, cutoff=0.93)
        if len(close) == 1:
            meant = close[0]
    return UnknownBlock(name=f"minecraft:{path}", meant=meant, near=near)


def settle_states(block: str, states: Iterable[str]) -> Settled:
    """``states`` cut to what ``block`` can hold. An unknown block keeps them all."""
    return _settle(block.split("[", 1)[0].strip(), tuple(str(state) for state in states))


@lru_cache(maxsize=4096)
def _settle(block: str, states: tuple[str, ...]) -> Settled:
    properties = known_properties(block)
    if properties is None or not states:
        return Settled(states)
    given = {state.partition("=")[0] for state in states}
    kept: list[str] = []
    dropped: list[str] = []
    renamed: list[tuple[str, str]] = []
    invalid: list[tuple[str, tuple[str, ...]]] = []
    for state in states:
        key, separator, value = state.partition("=")
        if not separator:
            dropped.append(state)
            continue
        values = properties.get(key)
        if values is None:
            # A slab has no half: where it sits is its type. Read so only when
            # the draft did not also give a type, which then stands.
            slab = properties.get("type", ())
            held = value if value in slab else _VALUE_ALIASES.get(value)
            if key == "half" and "type" not in given and held in ("top", "bottom") and held in slab:
                kept.append(f"type={held}")
                renamed.append((state, f"type={held}"))
            else:
                dropped.append(state)
            continue
        if value in values:
            kept.append(state)
            continue
        for candidate in (value.lower(), _VALUE_ALIASES.get(value.lower())):
            if candidate in values:
                kept.append(f"{key}={candidate}")
                renamed.append((state, f"{key}={candidate}"))
                break
        else:
            invalid.append((state, values))
    if not (dropped or renamed or invalid):
        return Settled(states)
    return Settled(
        tuple(canonicalize_state_keys_by_priority(kept, len(kept))),
        tuple(dropped),
        tuple(renamed),
        tuple(invalid),
    )


__all__ = [
    "DATA_VERSION",
    "VERSION",
    "Settled",
    "UnknownBlock",
    "known_properties",
    "settle_states",
    "unknown_block",
]
