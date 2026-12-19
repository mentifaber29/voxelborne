"""ct14: a lamp a survival build cannot have is set as a lantern, with no second draft.

The town run of 2026-12-01 (fifty modern buildings): 45 of the drafter's 95
replies were the one repair, every one for "minecraft:sea_lantern is far too
rare for a building". The owner: "no double requests for requests like that,
just a fallback to a normal lantern in a case like that".
"""
from __future__ import annotations

import numpy as np

from building_inference.draft.block_policy import (
    forbidden_roles,
    light_fallback,
    light_fallback_roles,
    survival_objection,
)
from building_inference.draft.dsl import validate_draft
from building_inference.draft.interpreter import RasterizedDraft
from building_inference.draft.provider import StaticDraftProvider
from building_inference.draft.service import generate_draft
from building_inference.draft.state_resolver import resolve_states

SIZE = (3, 3, 3)
MODERN = {"wall": "minecraft:white_concrete", "light": "minecraft:sea_lantern", "glass": "minecraft:glass_pane"}


def _draft(roles: dict[str, str]) -> dict:
    return {
        "name": "office",
        "size": list(SIZE),
        "palette_roles": roles,
        "ops": [{"type": "fill_box", "min": [0, 0, 0], "max": [2, 2, 2], "block": next(iter(roles))}],
    }


def test_a_sea_lantern_is_still_costly_and_no_longer_a_reason_to_refuse_the_draft() -> None:
    assert survival_objection("minecraft:sea_lantern") is not None
    assert light_fallback("minecraft:sea_lantern") and light_fallback("sea_lantern") and light_fallback("minecraft:end_rod[facing=up]")
    assert not light_fallback("minecraft:prismarine") and not light_fallback("somemod:sea_lantern")
    roles = {**MODERN, "trim": "minecraft:prismarine_bricks"}
    # The lamp is set as a lantern; the prismarine is refused as before.
    assert list(forbidden_roles(roles, "survival")) == ["trim"]
    assert light_fallback_roles(roles, "survival") == {"light": "minecraft:sea_lantern"}
    # Placed by command a sea lantern is a sea lantern.
    assert light_fallback_roles(roles, "any") == {} and light_fallback_roles(roles, None) == {}


def test_the_runs_draft_is_taken_at_its_first_reply_and_says_what_becomes_of_the_lamp() -> None:
    dsl = validate_draft(_draft(MODERN), SIZE, None, "survival")
    assert dsl.palette_roles["light"] == "minecraft:sea_lantern"
    assert any('palette_roles["light"]: minecraft:sea_lantern is set as minecraft:lantern' in note for note in dsl.state_notes)
    provider = StaticDraftProvider([_draft(MODERN)])
    result = generate_draft(
        provider, prompt="an office", labels=[], target_size=SIZE, seed=1, system_prompt="system", materials="survival",
    )
    assert provider.calls == 1 and not result.trace.repair_used


def _volume(lamps: list[tuple[int, int, int]]) -> RasterizedDraft:
    """A room three by four by three: a stone floor (y 0) and a stone ceiling (y 3), air between."""
    blocks = np.full((3, 4, 3), "minecraft:air", dtype=object)
    blocks[:, 0, :] = "minecraft:stone"
    blocks[:, 3, :] = "minecraft:stone"
    for cell in lamps:
        blocks[cell] = "minecraft:sea_lantern"
    states = np.empty(blocks.shape, dtype=object)
    for index in np.ndindex(blocks.shape):
        states[index] = ()
    return RasterizedDraft(blocks=blocks, states=states, written=np.ones(blocks.shape, dtype=bool))


def test_a_lamp_stands_where_it_can_hangs_where_it_can_and_is_a_full_block_where_it_can_do_neither() -> None:
    on_the_floor, under_the_ceiling, in_the_ceiling, in_the_floor = (1, 1, 1), (0, 2, 0), (2, 3, 2), (2, 0, 0)
    draft = _volume([on_the_floor, under_the_ceiling, in_the_ceiling, in_the_floor])
    # Nothing round the box: open sky over the ceiling, nothing under the floor.
    nothing = np.zeros((5, 6, 5), dtype=bool)
    resolved, report = resolve_states(draft, outside_solid=nothing, survival_lights=True)
    assert resolved.blocks[on_the_floor] == "minecraft:lantern" and resolved.states[on_the_floor] == ("hanging=false",)
    assert resolved.blocks[under_the_ceiling] == "minecraft:lantern" and resolved.states[under_the_ceiling] == ("hanging=true",)
    # A lamp in a ceiling one block thick, air under it and over it: a lantern there is deleted
    # by the legality pass and leaves a hole in the roof. The cell stays a block, and lights.
    assert resolved.blocks[in_the_ceiling] == "minecraft:glowstone" and resolved.states[in_the_ceiling] == ()
    assert resolved.blocks[in_the_floor] == "minecraft:glowstone"
    assert "minecraft:sea_lantern" not in set(resolved.blocks.ravel())
    assert sum(report.settled.values()) == 4 and report.changed
    # With ground under the box the lamp in the floor stands on it.
    ground = nothing.copy()
    ground[:, 0, :] = True
    resolved, _ = resolve_states(_volume([in_the_floor]), outside_solid=ground, survival_lights=True)
    assert resolved.blocks[in_the_floor] == "minecraft:lantern" and resolved.states[in_the_floor] == ("hanging=false",)


def test_a_lantern_does_not_stand_on_a_lantern_and_a_draft_placed_by_command_keeps_its_sea_lanterns() -> None:
    lower, upper = (1, 1, 1), (1, 2, 1)
    resolved, _ = resolve_states(_volume([lower, upper]), outside_solid=np.zeros((5, 6, 5), dtype=bool), survival_lights=True)
    # The lower one stands on the floor, the upper one hangs from the ceiling: neither rests on the other.
    assert resolved.states[lower] == ("hanging=false",) and resolved.states[upper] == ("hanging=true",)
    untouched, report = resolve_states(_volume([lower]), outside_solid=np.zeros((5, 6, 5), dtype=bool))
    assert untouched.blocks[lower] == "minecraft:sea_lantern" and not report.settled
