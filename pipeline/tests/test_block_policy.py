"""The materials level of a request: what a survival build may be made of."""
from __future__ import annotations

import pytest

pytest.importorskip("numpy")

from building_inference.draft.block_policy import (
    composer_directive,
    forbidden_roles,
    materials_directive,
    normalize_materials,
    survival_objection,
)
from building_inference.draft.dsl import DraftValidationError, validate_draft
from building_inference.draft.prompt_builder import build_split_system_prompt
from building_inference.draft.provider import StaticDraftProvider
from building_inference.draft.service import generate_draft

SIZE = (3, 3, 3)


def _draft(roles: dict[str, str]) -> dict:
    return {
        "name": "hut",
        "size": list(SIZE),
        "palette_roles": roles,
        "ops": [{"type": "fill_box", "min": [0, 0, 0], "max": [2, 2, 2], "block": next(iter(roles))}],
    }


CORAL = {"wall": "minecraft:oak_planks", "trim": "minecraft:tube_coral_block", "floor": "minecraft:packed_ice"}
WOOD = {"wall": "minecraft:oak_planks", "trim": "minecraft:blue_wool", "floor": "minecraft:spruce_planks"}


@pytest.mark.parametrize(
    "block",
    [
        # The settlement run of 2026-11-29: a fishing village with coral and ice.
        "minecraft:tube_coral_block", "minecraft:fire_coral_fan", "minecraft:horn_coral_wall_fan[facing=north]",
        "minecraft:ice", "minecraft:packed_ice", "minecraft:blue_ice",
        "minecraft:diamond_ore", "minecraft:deepslate_iron_ore", "minecraft:sculk", "minecraft:podzol",
        "minecraft:red_mushroom_block", "minecraft:bee_nest",
        # Not to be had at all.
        "minecraft:bedrock", "minecraft:spawner", "minecraft:budding_amethyst", "minecraft:infested_stone",
        # To be had, at the price of a boss or a monument.
        "minecraft:beacon", "minecraft:sponge", "minecraft:sea_lantern", "minecraft:prismarine_bricks",
        "minecraft:dark_prismarine_stairs", "minecraft:purpur_pillar", "minecraft:end_stone_bricks",
        "minecraft:diamond_block", "minecraft:netherite_block", "minecraft:white_shulker_box",
        # A bare name is a minecraft one.
        "ice",
    ],
)
def test_survival_leaves_out_what_a_player_does_not_come_by_while_building(block) -> None:
    assert survival_objection(block) is not None, block


@pytest.mark.parametrize(
    "block",
    [
        "minecraft:oak_planks", "minecraft:stone_bricks", "minecraft:cobblestone", "minecraft:glass",
        "minecraft:glass_pane", "minecraft:oak_leaves", "minecraft:blue_wool", "minecraft:lantern",
        "minecraft:terracotta", "minecraft:nether_bricks", "minecraft:quartz_block", "minecraft:hay_block",
        # Dead coral blocks are mined with any pickaxe; only the living ones need silk touch.
        "minecraft:dead_tube_coral_block",
        # Silk touch as an item, but a builder places it as dirt and the grass spreads.
        "minecraft:grass_block", "minecraft:mycelium",
        # Nothing is said about another namespace: its ids pass through, as everywhere.
        "somemod:glowing_coral_block", "somemod:ice",
    ],
)
def test_survival_keeps_what_a_player_gathers_crafts_or_smelts(block) -> None:
    assert survival_objection(block) is None, block


def test_only_the_survival_level_objects_and_nothing_said_is_any() -> None:
    assert forbidden_roles(CORAL, "any") == {}
    assert forbidden_roles(CORAL, None) == {}
    assert list(forbidden_roles(CORAL, "survival")) == ["trim", "floor"]
    assert normalize_materials(None) == "any" and normalize_materials(" Survival ") == "survival"
    with pytest.raises(ValueError, match="materials must be one of"):
        normalize_materials("rare")


def test_a_draft_naming_such_a_block_is_rejected_with_every_role_in_one_message() -> None:
    assert validate_draft(_draft(CORAL), SIZE).palette_roles["trim"] == "minecraft:tube_coral_block"
    assert validate_draft(_draft(CORAL), SIZE, None, "any")
    with pytest.raises(DraftValidationError) as rejected:
        validate_draft(_draft(CORAL), SIZE, None, "survival")
    message = str(rejected.value)
    # At the palette, so that the repair is told what to change and salvage does not drop ops for it.
    assert message.startswith("palette_roles:")
    assert '"trim": minecraft:tube_coral_block takes a silk touch tool' in message
    assert '"floor": minecraft:packed_ice takes a silk touch tool' in message
    assert validate_draft(_draft(WOOD), SIZE, None, "survival")


def test_the_repair_replaces_the_block_and_the_build_goes_on() -> None:
    provider = StaticDraftProvider([_draft(CORAL), _draft(WOOD)])
    result = generate_draft(
        provider, prompt="a fishing hut", labels=[], target_size=SIZE, seed=1,
        system_prompt="system", materials="survival",
    )
    assert result.trace.repair_used and provider.calls == 2
    assert "minecraft:tube_coral_block" not in result.dsl.palette_roles.values()
    # Without the level the same first reply is a finished draft.
    free = generate_draft(
        StaticDraftProvider([_draft(CORAL)]), prompt="a fishing hut", labels=[], target_size=SIZE,
        seed=1, system_prompt="system",
    )
    assert not free.trace.repair_used


def test_a_draft_that_keeps_the_block_after_its_repair_fails_whole() -> None:
    """Never placed with holes where the coral was meant to go, and never with the coral."""
    provider = StaticDraftProvider([_draft(CORAL)])
    with pytest.raises(ValueError, match="draft_invalid: palette_roles"):
        generate_draft(
            provider, prompt="a fishing hut", labels=[], target_size=SIZE, seed=1,
            system_prompt="system", materials="survival",
        )
    assert provider.calls == 2


def test_the_level_is_said_in_the_requests_part_of_the_prompt_and_leaves_the_cached_prefix_alone() -> None:
    plain = build_split_system_prompt(target_size=(12, 8, 10))
    free = build_split_system_prompt(target_size=(12, 8, 10), materials="any")
    survival = build_split_system_prompt(target_size=(12, 8, 10), materials="survival")
    # "any" is byte for byte the prompt of before: no request pays for a field it does not use.
    assert free.text == plain.text
    assert survival.static == plain.static
    assert "MATERIALS" in survival.dynamic and "silk touch" in survival.dynamic
    assert "MATERIALS" not in plain.dynamic
    assert materials_directive("any") == "" and composer_directive("any") == ""
    assert "coral" in composer_directive("survival")


@pytest.mark.asyncio
async def test_a_survival_request_through_the_backend_comes_back_without_the_block() -> None:
    """The level travels in the manifest: `generation.materials`, additive to v1."""
    import hashlib
    from uuid import uuid4

    from building_inference.domain import GenerationManifest
    from building_inference.draft.backend import DraftBackend
    from building_inference.draft.settings import DraftBackendSettings
    from building_inference.schematic import read_sponge_schematic, write_sponge_schematic

    stone = [1 if y == 0 else 0 for y in range(5) for _ in range(25)]
    context = write_sponge_schematic(5, 5, 5, 3465, ["minecraft:air", "minecraft:stone"], stone)

    def manifest(materials: str | None) -> GenerationManifest:
        generation = {"prompt": "an ice hut", "labels": [], "palette": [], "draft": True, "seam_mode": "none"}
        if materials is not None:
            generation["materials"] = materials
        return GenerationManifest.model_validate(
            {
                "protocol_version": "1.0",
                "request_id": str(uuid4()),
                "client": {"mod_version": "test", "minecraft_version": "1.21.11"},
                "minecraft_data_version": 3465,
                "generation": generation,
                "palette": {"id": "vanilla-300", "version": "1"},
                "target": {
                    "offset": [1, 1, 1],
                    "size": [3, 3, 3],
                    "keep_regions": [],
                    "draft_region": {"offset": [0, 0, 0], "size": [3, 3, 3]},
                },
                "context": {
                    "size": [5, 5, 5],
                    "margins": {"west": 1, "east": 1, "down": 1, "up": 1, "north": 1, "south": 1},
                    "sha256": hashlib.sha256(context).hexdigest(),
                    "include_entities": False,
                    "include_block_entities": False,
                },
            }
        )

    async def blocks_of(materials: str | None, replies: list[dict]) -> tuple[set[str], int]:
        provider = StaticDraftProvider(replies)
        backend = DraftBackend(
            DraftBackendSettings(_env_file=None), provider, max_uncompressed_schematic_bytes=1_000_000
        )

        async def quiet(phase, value):
            return None

        result = await backend.generate(
            job_id="job", manifest=manifest(materials), context_schematic=context, progress=quiet
        )
        schematic = read_sponge_schematic(result.schematic, 1_000_000)
        return {entry.split("[", 1)[0] for entry in schematic.palette}, provider.calls

    icy = {**CORAL, "wall": "minecraft:packed_ice"}
    # Nothing said, as every client before the field: the ice is built.
    built, calls = await blocks_of(None, [_draft(icy)])
    assert "minecraft:packed_ice" in built and calls == 1
    # Survival: rejected, repaired, and the repair is what is built.
    built, calls = await blocks_of("survival", [_draft(icy), _draft(WOOD)])
    assert "minecraft:packed_ice" not in built and "minecraft:oak_planks" in built and calls == 2
    assert manifest(None).generation.materials == "any"
    with pytest.raises(Exception, match="materials"):
        manifest("rare")


def test_an_item_or_an_entity_named_as_a_block_is_rejected_at_every_level() -> None:
    """The netters' hut of the run of 2026-11-29: a net of ``minecraft:string``.

    String is an item (the block is tripwire); the builder found no such block
    and the whole building failed. The draft is rejected instead, by name, and
    the repair names a real block.
    """
    from building_inference.draft.block_policy import not_a_block

    for name in ("minecraft:string", "string", "minecraft:item_frame", "minecraft:oak_boat", "minecraft:fishing_rod"):
        assert not_a_block(name), name
    for name in ("minecraft:tripwire", "minecraft:cobweb", "minecraft:oak_fence", "minecraft:barrel", "somemod:string"):
        assert not not_a_block(name), name

    net = {"wall": "minecraft:oak_planks", "net": "minecraft:string", "floor": "minecraft:spruce_planks"}
    for level in (None, "any", "survival"):
        with pytest.raises(DraftValidationError) as rejected:
            validate_draft(_draft(net), SIZE, None, level)
        assert str(rejected.value).startswith("palette_roles:")
        assert '"net": minecraft:string is an item or an entity, not a block' in str(rejected.value)

    provider = StaticDraftProvider([_draft(net), _draft({**net, "net": "minecraft:cobweb"})])
    result = generate_draft(provider, prompt="a net loft", labels=[], target_size=SIZE, seed=1, system_prompt="system")
    assert result.trace.repair_used and result.dsl.palette_roles["net"] == "minecraft:cobweb"
