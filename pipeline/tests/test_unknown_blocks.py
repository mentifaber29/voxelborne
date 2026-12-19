"""ct16: a `minecraft:` id the version does not have is mended or sent to the repair.

The castle town of 2026-12-01: a guildhall drafted with "minecraft:glass_panes".
The id passed through every stage (an unknown id was nobody's to judge) and
the builder refused the building: "it holds blocks no survival player can
have: glass_panes".
"""
from __future__ import annotations

import pytest

from building_inference.draft.block_table import unknown_block
from building_inference.draft.dsl import DraftValidationError, validate_draft
from building_inference.draft.provider import StaticDraftProvider
from building_inference.draft.service import generate_draft

SIZE = (3, 3, 3)


def _draft(roles: dict[str, str]) -> dict:
    return {
        "name": "guildhall",
        "size": list(SIZE),
        "palette_roles": roles,
        "ops": [{"type": "fill_box", "min": [0, 0, 0], "max": [2, 2, 2], "block": next(iter(roles))}],
    }


def test_a_block_of_the_version_another_namespace_and_an_old_name_are_nobodys_mistake() -> None:
    for block in (
        "minecraft:glass_pane", "glass_pane", "minecraft:oak_stairs[facing=north]", "minecraft:air",
        "somemod:glass_panes", "minecraft:grass", "minecraft:chain", "minecraft:grass_path",
    ):
        assert unknown_block(block) is None, block


def test_the_runs_plural_is_read_as_the_one_block_it_means() -> None:
    wrong = unknown_block("minecraft:glass_panes")
    assert wrong is not None and wrong.meant == "glass_pane"
    assert unknown_block("minecraft:oak_plank") is not None and unknown_block("minecraft:oak_plank").meant == "oak_planks"
    assert unknown_block("stone_brick").meant == "stone_bricks"
    assert unknown_block("minecraft:torchs").meant == "torch"


def test_a_name_that_could_be_several_blocks_or_none_is_not_guessed() -> None:
    several = unknown_block("minecraft:stained_glass")
    assert several is not None and several.meant is None
    nothing = unknown_block("minecraft:laser_emitter")
    assert nothing is not None and nothing.meant is None and nothing.near == ()


def test_the_validator_mends_the_plural_at_the_first_reply_and_says_so() -> None:
    roles = {"wall": "minecraft:stone_bricks", "roof": "minecraft:oak_logs", "window": "minecraft:glass_panes"}
    dsl = validate_draft(_draft(roles), SIZE, None, "survival")
    assert dsl.palette_roles["window"] == "minecraft:glass_pane"
    # The run's second one, twenty minutes on: a guildhall of "minecraft:oak_logs".
    assert dsl.palette_roles["roof"] == "minecraft:oak_log"
    assert any("minecraft:glass_panes read as minecraft:glass_pane" in note for note in dsl.state_notes)
    provider = StaticDraftProvider([_draft(roles)])
    result = generate_draft(provider, prompt="a guildhall", labels=[], target_size=SIZE, seed=1, system_prompt="system")
    assert provider.calls == 1 and not result.trace.repair_used
    assert "minecraft:glass_panes" not in result.dsl.palette_roles.values()


def test_a_block_that_is_none_goes_to_the_repair_with_the_names_near_it() -> None:
    roles = {"wall": "minecraft:stone_bricks", "glow": "minecraft:stained_glass", "beam": "minecraft:laser_emitter"}
    with pytest.raises(DraftValidationError) as rejected:
        validate_draft(_draft(roles), SIZE)
    message = str(rejected.value)
    assert message.startswith("palette_roles:") and "does not have" in message
    assert '"glow": minecraft:stained_glass (near it:' in message and '"beam": minecraft:laser_emitter' in message
    fixed = {"wall": "minecraft:stone_bricks", "glow": "minecraft:white_stained_glass", "beam": "minecraft:oak_log"}
    provider = StaticDraftProvider([_draft(roles), _draft(fixed)])
    result = generate_draft(provider, prompt="a hall", labels=[], target_size=SIZE, seed=1, system_prompt="system")
    assert provider.calls == 2 and result.trace.repair_used


def test_a_bed_named_for_a_wood_is_read_as_a_bed() -> None:
    """ct24: the castle town of 2026-12-01: an inn and a house failed for
    "minecraft:oak_bed", named at the first reply and again at the repair."""
    for name in ("minecraft:oak_bed", "bed", "minecraft:spruce_bed[part=head,facing=north]", "wooden_beds"):
        wrong = unknown_block(name)
        assert wrong is not None and wrong.meant == "red_bed", name
    assert unknown_block("minecraft:white_bed") is None
    roles = {"wall": "minecraft:stone_bricks", "floor": "minecraft:oak_planks", "bed": "minecraft:oak_bed"}
    dsl = validate_draft(_draft(roles), SIZE, None, "survival")
    assert dsl.palette_roles["bed"] == "minecraft:red_bed"
