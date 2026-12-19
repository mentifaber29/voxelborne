"""ct26: a staircase's treads are stairs, also where its role names the plain material.

The owner, 2026-12-01: "stairs where no stairs at all but full blocks are used". The
op's text had said since w10 "name the plain material as block: the
treads become that material's stairs", and the rasterizer drew the material.
"""
from __future__ import annotations

import pytest

from building_inference.draft.dsl import DraftValidationError, validate_draft
from building_inference.draft.interpreter import rasterize, stairs_of_block
from building_inference.draft.prompt_builder import build_static_system_prompt
from building_inference.draft.provider import StaticDraftProvider
from building_inference.draft.service import generate_draft
from building_inference.draft.walkability import classify, flood

SIZE = (11, 10, 7)
AIR = "minecraft:air"


def _house(tread: str, *, run_to: int = 6, more_roles: dict | None = None) -> dict:
    roles = {"wall": "minecraft:stone_bricks", "floor": "minecraft:spruce_planks", "tread": tread, **(more_roles or {})}
    return {
        "name": "house",
        "size": list(SIZE),
        "palette_roles": roles,
        "ops": [
            {"type": "hollow_box", "min": [0, 0, 0], "max": [10, 9, 6], "block": "wall"},
            {"type": "fill_box", "min": [1, 0, 1], "max": [9, 0, 5], "block": "floor"},
            {"type": "fill_box", "min": [1, 4, 1], "max": [9, 4, 5], "block": "floor"},
            {"type": "staircase", "min": [3, 0, 2], "max": [run_to, 4, 3], "block": "tread", "direction": "+x"},
        ],
    }


@pytest.mark.parametrize(
    ("material", "stairs"),
    [
        ("oak_planks", "oak_stairs"),
        ("bamboo_planks", "bamboo_stairs"),
        ("bamboo_mosaic", "bamboo_mosaic_stairs"),
        ("stone_bricks", "stone_brick_stairs"),
        ("bricks", "brick_stairs"),
        ("deepslate_tiles", "deepslate_tile_stairs"),
        ("mud_bricks", "mud_brick_stairs"),
        ("quartz_block", "quartz_stairs"),
        ("purpur_block", "purpur_stairs"),
        ("smooth_quartz", "smooth_quartz_stairs"),
        ("cobblestone", "cobblestone_stairs"),
        ("stone", "stone_stairs"),
        ("polished_andesite", "polished_andesite_stairs"),
        ("waxed_oxidized_cut_copper", "waxed_oxidized_cut_copper_stairs"),
        ("spruce_log", "spruce_stairs"),
        ("stripped_dark_oak_wood", "dark_oak_stairs"),
        ("crimson_stem", "crimson_stairs"),
        ("oak_stairs", "oak_stairs"),
    ],
)
def test_the_stairs_of_a_vanilla_material_are_read_from_its_name(material, stairs) -> None:
    assert stairs_of_block(f"minecraft:{material}") == f"minecraft:{stairs}"


@pytest.mark.parametrize(
    "block",
    [
        "minecraft:smooth_stone",  # a slab, no stairs
        "minecraft:white_wool",
        "minecraft:glass",
        "minecraft:cut_sandstone",
        "minecraft:grass_block",
        "minecraft:copper_block",  # only cut copper has stairs
        "somemod:slate_bricks",  # another namespace names its stairs as it likes
    ],
)
def test_no_stairs_are_made_up_for_a_material_that_has_none(block) -> None:
    assert stairs_of_block(block) is None


def test_a_flight_of_planks_is_drawn_as_the_planks_stairs_and_said() -> None:
    drawn = rasterize(validate_draft(_house("minecraft:oak_planks"), SIZE), seed=1)
    assert drawn.stair_faults == ()
    assert drawn.stair_notes == ("ops[3]: the treads of minecraft:oak_planks are set as minecraft:oak_stairs",)
    for step, x in enumerate(range(3, 7)):
        for z in (2, 3):
            assert drawn.blocks[x, 1 + step, z] == "minecraft:oak_stairs"
            assert set(drawn.states[x, 1 + step, z]) == {"facing=east", "half=bottom", "shape=straight"}
    assert "minecraft:oak_planks" not in set(drawn.blocks.ravel()), "no tread is a full block"
    # No jump in it: every tread is a stair, and a player walks from the ground floor to the upper one.
    cells = classify(drawn.blocks, drawn.states)
    standing = cells.standing()
    assert flood(cells, standing, [(2, 1, 2)])[8, 5, 2]


def _no_upper_floor(draft: dict) -> dict:
    """The same house with its upper floor taken out again: a landing with no floor round it."""
    draft["ops"].insert(3, {"type": "fill_box", "min": [1, 4, 1], "max": [9, 4, 5], "block": "air"})
    return draft


def test_a_landing_is_the_full_block_of_the_material_whichever_way_the_role_names_it() -> None:
    # Treads at x 3..6, landing rows at x 7 and 8; no floor round them, so the material's own block.
    planks = rasterize(validate_draft(_no_upper_floor(_house("minecraft:oak_planks", run_to=8)), SIZE, mend_states=True), seed=1)
    stairs = rasterize(validate_draft(_no_upper_floor(_house("minecraft:oak_stairs", run_to=8)), SIZE, mend_states=True), seed=1)
    for drawn in (planks, stairs):
        assert drawn.blocks[6, 4, 2] == "minecraft:oak_stairs"
        for x in (7, 8):
            assert drawn.blocks[x, 4, 2] == "minecraft:oak_planks" and drawn.states[x, 4, 2] == ()
    # A role the draft declared for the stairs' full block is used before one read from the name...
    declared = rasterize(
        validate_draft(
            _no_upper_floor(_house("minecraft:stone_brick_stairs", run_to=8, more_roles={"deck": "minecraft:stone_bricks"})),
            SIZE,
            mend_states=True,
        ),
        seed=1,
    )
    assert declared.blocks[7, 4, 2] == "minecraft:stone_bricks"
    # ...and a stairs id of another namespace, whose full block nobody knows, lies upside down, flat on top.
    modded = rasterize(validate_draft(_no_upper_floor(_house("somemod:slate_stairs", run_to=8)), SIZE, mend_states=True), seed=1)
    assert modded.blocks[7, 4, 2] == "somemod:slate_stairs" and "half=top" in modded.states[7, 4, 2]


def test_a_landing_in_a_floor_is_that_floors_block_not_stairs() -> None:
    """ct28. The owner: "the next block behind the last stair, which is of course just the normal
    floor of the next storey, is 2 more stair steps instead of solid floor". The flight is of oak,
    the storey's floor of spruce: beyond the top tread the floor goes on in spruce."""
    for tread in ("minecraft:oak_stairs", "minecraft:oak_planks"):
        draft = _house(tread, run_to=8)
        # The floor is laid once more after the staircase, as a draft often has it: the second
        # drawing of the flight must not put its landing back over it.
        draft["ops"].append({"type": "fill_box", "min": [7, 4, 1], "max": [9, 4, 5], "block": "floor"})
        drawn = rasterize(validate_draft(draft, SIZE), seed=1)
        assert drawn.stair_faults == ()
        assert drawn.blocks[6, 4, 2] == "minecraft:oak_stairs", "the top tread, flush with the floor"
        for x in (7, 8):
            for z in (2, 3):
                assert drawn.blocks[x, 4, z] == "minecraft:spruce_planks" and drawn.states[x, 4, z] == ()
        assert "ops[3]: the staircase's landing at [7, 4, 2] is laid in the floor's block, minecraft:spruce_planks" in drawn.stair_notes
        assert not any(
            str(block).endswith("_stairs") and not any(str(state).startswith("facing=") for state in states)
            for block, states in zip(drawn.blocks.ravel(), drawn.states.ravel())
        ), "no stair without a facing anywhere"


def test_a_landing_shut_in_ahead_is_left_from_the_top_tread_beside_it() -> None:
    """A flight is left sideways from any row at its top's level, not from its last row only."""
    draft = _house("minecraft:oak_stairs", run_to=8)
    # Walls beside the landing rows (x 7, 8) on both sides and ahead of them; the top tread (x 6) is free beside.
    draft["ops"] += [
        {"type": "fill_box", "min": [7, 5, 1], "max": [9, 6, 1], "block": "wall"},
        {"type": "fill_box", "min": [7, 5, 4], "max": [9, 6, 5], "block": "wall"},
        {"type": "fill_box", "min": [9, 5, 2], "max": [9, 6, 3], "block": "wall"},
    ]
    drawn = rasterize(validate_draft(draft, SIZE), seed=1)
    assert drawn.stair_faults == ()
    assert drawn.blocks[9, 5, 2] == "minecraft:stone_bricks", "nothing was cut for it"


def test_a_material_without_stairs_goes_to_the_repair_and_is_never_exchanged() -> None:
    draft = _house("minecraft:smooth_stone")
    with pytest.raises(DraftValidationError) as rejected:
        validate_draft(draft, SIZE)
    message = str(rejected.value)
    assert message.startswith("ops[3].block: minecraft:smooth_stone has no stairs")
    assert "give the staircase a role whose block has stairs" in message
    # The repair's reply is built as it comes: the treads are the block it named, and the log has the fault.
    drawn = rasterize(validate_draft(draft, SIZE, mend_states=True), seed=1)
    assert drawn.blocks[3, 1, 2] == "minecraft:smooth_stone"
    assert len(drawn.stair_faults) == 1 and "has no stairs" in drawn.stair_faults[0]
    provider = StaticDraftProvider([draft, _house("minecraft:stone_bricks")])
    result = generate_draft(provider, prompt="a house", labels=[], target_size=SIZE, seed=1, system_prompt="system")
    assert provider.calls == 2 and result.trace.repair_used


def test_a_block_of_another_namespace_is_set_as_it_is_and_is_no_fault() -> None:
    drawn = rasterize(validate_draft(_house("somemod:slate_bricks"), SIZE), seed=1)
    assert drawn.stair_faults == () and drawn.stair_notes == ()
    assert drawn.blocks[3, 1, 2] == "somemod:slate_bricks"


def test_a_roof_of_a_plain_block_stays_full_blocks() -> None:
    """The exception is the staircase's alone: a stepped roof of full blocks is a roof somebody chose."""
    draft = _house("minecraft:oak_planks")
    draft["ops"].append({"type": "roof_gable", "min": [0, 5, 0], "max": [10, 9, 6], "block": "tread", "axis": "x"})
    drawn = rasterize(validate_draft(draft, SIZE), seed=1)
    assert drawn.blocks[5, 5, 0] == "minecraft:oak_planks" and drawn.blocks[5, 6, 1] == "minecraft:oak_planks"


def test_the_prompt_says_of_the_treads_what_the_rasterizer_does() -> None:
    prompt = build_static_system_prompt()
    assert "the treads are placed as that material's stairs" in prompt
    assert "A material the\n  game has no stairs for (wool, concrete, glass, smooth stone) is rejected." in prompt
    # Before ct26 the block contract said the opposite of the op, three paragraphs below it.
    assert "role for sloped roof or staircase operations" not in prompt
    assert "never\nturns a plain block into its stairs" in prompt
