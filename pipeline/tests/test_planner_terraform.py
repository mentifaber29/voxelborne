from __future__ import annotations

import numpy as np
import pytest

from building_inference.schematic import read_sponge_schematic, write_sponge_schematic
from settlement_planner.site import Terrain
from settlement_planner.terraform import (
    TerraformBoundaryError,
    TerraformError,
    TerraformPolicy,
    compose_terraform,
    plan_terraform,
    prepare_terraform_capture,
    preflight_terraform_capture,
    required_terrain_region,
)


def test_a_local_bump_is_cut_instead_of_raising_the_building() -> None:
    surface = np.full((24, 24), 64, dtype=np.int64)
    surface[10, 10] = 70
    terrain = Terrain((0, 0), surface, np.zeros_like(surface, dtype=bool))

    plan = plan_terraform(
        terrain,
        ((8, 65, 8), (13, 72, 13)),
        plane_y=64,
        policy=TerraformPolicy(
            transition=4, cleanup_halo=2, tree_capture_halo=0, canopy_clearance=8
        ),
    )

    local = (10 - plan.origin[0], 10 - plan.origin[1])
    assert plan.target[local] == 64
    assert plan.cut_volume >= 6
    assert plan.target[0, 0] == plan.original[0, 0]
    assert plan.apply_box[0][0] == 2
    assert plan.apply_box[1][0] == 19


def test_a_basement_extends_the_exact_capture_below_the_normal_subsurface_depth() -> None:
    terrain = Terrain.flat((32, 32), height=64, origin=(0, 0))
    plan = plan_terraform(
        terrain,
        ((8, 56, 8), (15, 75, 15)),
        plane_y=64,
        policy=TerraformPolicy(
            transition=2,
            cleanup_halo=1,
            tree_capture_halo=0,
            subsurface_depth=4,
            canopy_clearance=4,
        ),
    )

    assert plan.apply_box[0][1] == 56
    assert plan.apply_box[1][1] >= 75


def test_prepared_capture_is_the_terraformed_context_seen_by_the_drafter() -> None:
    surface = np.full((20, 20), 64, dtype=np.int64)
    surface[8, 8] = 67
    terrain = Terrain((0, 0), surface, np.zeros_like(surface, dtype=bool))
    plan = plan_terraform(
        terrain,
        ((6, 63, 6), (11, 72, 11)),
        plane_y=64,
        policy=TerraformPolicy(
            transition=2, cleanup_halo=1, tree_capture_halo=0, canopy_clearance=4
        ),
    )
    world = _world_for(plan)

    prepared = prepare_terraform_capture(_encode(world), plan)
    blocks = _decode(prepared.schematic)

    assert _get(blocks, plan, 8, 64, 8).startswith("minecraft:grass_block")
    assert _get(blocks, plan, 8, 65, 8) == "minecraft:air"


def test_required_region_includes_transition_cleanup_and_tree_context_on_every_side() -> None:
    origin, size = required_terrain_region(
        ((0, 65, 0), (11, 72, 11)),
        policy=TerraformPolicy(transition=1, cleanup_halo=6),
    )

    assert origin == (-15, -15)
    assert size == (42, 42)


def test_large_footprint_plan_stays_two_dimensional_and_deterministic() -> None:
    x = np.arange(240, dtype=np.int64)[:, None]
    surface = 64 + x // 30 + np.zeros((240, 240), dtype=np.int64)
    terrain = Terrain((0, 0), surface, np.zeros_like(surface, dtype=bool))
    box = ((20, 68, 20), (219, 107, 219))
    policy = TerraformPolicy(
        transition=10, cleanup_halo=3, tree_capture_halo=0, canopy_clearance=8
    )

    first = plan_terraform(terrain, box, plane_y=67, policy=policy)
    second = plan_terraform(terrain, box, plane_y=67, policy=policy)

    assert first.shape == (226, 226)
    assert first.target.nbytes < 500_000
    assert np.array_equal(first.target, second.target)
    assert np.all(first.target[13:213, 13:213] == 67)


def test_a_wet_pocket_under_the_footprint_is_graded_like_any_other_ground() -> None:
    """A puddle under a house is ground the foundation wants, so it is drained.

    Only a building that stands *on* the water keeps it; below that threshold
    the wet columns grade to the plane exactly like the dry ones beside them.
    """
    surface = np.full((16, 16), 64, dtype=np.int64)
    surface[8, 8] = 61
    water = np.zeros_like(surface, dtype=bool)
    water[8, 8] = True
    policy = TerraformPolicy(transition=2, cleanup_halo=1, tree_capture_halo=0)

    plan = plan_terraform(
        Terrain((0, 0), surface, water), ((6, 65, 6), (9, 72, 9)), plane_y=64, policy=policy
    )

    wet_cell = (8 - plan.origin[0], 8 - plan.origin[1])
    assert plan.target[wet_cell] == 64, "one wet cell in sixteen is a puddle, not a harbour"
    assert plan.fill_volume >= 3
    # Water outside the footprint is context either way, wet site or not.
    outside = (2 - plan.origin[0], 2 - plan.origin[1])
    assert plan.target[outside] == plan.original[outside]


def test_an_over_water_footprint_keeps_its_water_for_the_draft_to_build_over() -> None:
    """Filling this one would answer "a warehouse over the harbour" with a dam.

    The foundation plane already sits at the waterline -- ``building_surface``
    puts a water column's height at its liquid top -- so the draft carries the
    piles down to the bed and the terrain stage keeps its hands off.
    """
    surface = np.full((16, 16), 64, dtype=np.int64)
    surface[6:10, 6:10] = 61
    water = np.zeros_like(surface, dtype=bool)
    water[6:10, 6:10] = True
    policy = TerraformPolicy(transition=2, cleanup_halo=1, tree_capture_halo=0)

    plan = plan_terraform(
        Terrain((0, 0), surface, water), ((6, 65, 6), (9, 72, 9)), plane_y=64, policy=policy
    )

    assert np.array_equal(plan.target[plan.footprint_mask], plan.original[plan.footprint_mask])
    assert plan.fill_volume == 0


def test_a_foundation_plane_below_a_wet_columns_bed_is_still_refused() -> None:
    """Neither policy accepts a floor buried inside the bed."""
    surface = np.full((16, 16), 64, dtype=np.int64)
    surface[8, 8] = 66
    water = np.zeros_like(surface, dtype=bool)
    water[8, 8] = True

    with pytest.raises(TerraformError, match="wet column"):
        plan_terraform(
            Terrain((0, 0), surface, water),
            ((6, 65, 6), (9, 72, 9)),
            plane_y=64,
            policy=TerraformPolicy(transition=2, cleanup_halo=1, tree_capture_halo=0),
        )


def test_compositor_fills_and_drains_a_small_water_pocket_under_the_building() -> None:
    surface = np.full((16, 16), 64, dtype=np.int64)
    surface[8, 8] = 62
    water = np.zeros_like(surface, dtype=bool)
    water[8, 8] = True
    plan = plan_terraform(
        Terrain((0, 0), surface, water),
        ((6, 65, 6), (9, 72, 9)),
        plane_y=64,
        policy=TerraformPolicy(
            transition=2, cleanup_halo=1, tree_capture_halo=0, canopy_clearance=5
        ),
    )
    world = _world_for(plan)
    for y in range(63, 67):
        _set(world, plan, 8, y, 8, "minecraft:water[level=0]")
    draft = world.copy()
    low, high = plan.draft_box
    for x in range(low[0], high[0] + 1):
        for y in range(low[1], high[1] + 1):
            for z in range(low[2], high[2] + 1):
                _set(draft, plan, x, y, z, "minecraft:air")

    result = compose_terraform(_encode(world), _encode(draft), plan)
    decoded = _decode(result.schematic)

    assert _get(decoded, plan, 8, 63, 8) == "minecraft:dirt"
    assert _get(decoded, plan, 8, 64, 8).startswith("minecraft:grass_block")
    assert _get(decoded, plan, 8, 65, 8) == "minecraft:air"
    assert result.stats.fill_blocks >= 2


def test_the_compositor_leaves_an_over_water_column_standing_under_the_building() -> None:
    """On a water build the earthwork never reaches in, and never drains it.

    Below the draft box the column is untouched liquid; inside it the draft
    decides, which is where a pile or a deck would go.
    """
    surface = np.full((16, 16), 64, dtype=np.int64)
    surface[6:10, 6:10] = 62
    water = np.zeros_like(surface, dtype=bool)
    water[6:10, 6:10] = True
    plan = plan_terraform(
        Terrain((0, 0), surface, water),
        ((6, 65, 6), (9, 72, 9)),
        plane_y=64,
        policy=TerraformPolicy(
            transition=2, cleanup_halo=1, tree_capture_halo=0, canopy_clearance=5
        ),
    )
    world = _world_for(plan)
    for x in range(6, 10):
        for z in range(6, 10):
            for y in range(63, 67):
                _set(world, plan, x, y, z, "minecraft:water[level=0]")
    # Seagrass on the bed: cleared like any plant, but clearing it to air
    # would drill a dry shaft through the harbour.
    _set(world, plan, 8, 63, 8, "minecraft:seagrass")
    draft = world.copy()
    low, high = plan.draft_box
    for x in range(low[0], high[0] + 1):
        for y in range(low[1], high[1] + 1):
            for z in range(low[2], high[2] + 1):
                _set(draft, plan, x, y, z, "minecraft:air")

    result = compose_terraform(_encode(world), _encode(draft), plan)
    decoded = _decode(result.schematic)

    assert _get(decoded, plan, 8, 62, 8).startswith("minecraft:grass_block"), "bed untouched"
    assert _get(decoded, plan, 8, 63, 8) == "minecraft:water[level=0]", "seagrass left water"
    assert _get(decoded, plan, 8, 64, 8) == "minecraft:water[level=0]", "not filled to the plane"
    assert _get(decoded, plan, 8, 65, 8) == "minecraft:air", "inside the draft box the draft wins"
    assert result.stats.fill_blocks == 0


def test_a_tall_seagrass_in_a_meadow_of_seagrass_leaves_water() -> None:
    """w5c run 5: no water beside it on any axis, and it was cleared to air on a lake's bed."""
    surface = np.full((16, 16), 64, dtype=np.int64)
    surface[4:12, 4:12] = 62
    water = np.zeros_like(surface, dtype=bool)
    water[4:12, 4:12] = True
    plan = plan_terraform(
        Terrain((0, 0), surface, water),
        ((6, 65, 6), (9, 72, 9)),
        plane_y=64,
        policy=TerraformPolicy(
            transition=2, cleanup_halo=1, tree_capture_halo=0, canopy_clearance=5
        ),
    )
    world = _world_for(plan)
    for x in range(4, 12):
        for z in range(4, 12):
            for y in range(63, 67):
                _set(world, plan, x, y, z, "minecraft:water[level=0]")
    # A tall seagrass with seagrass on all four sides and its own upper half above.
    _set(world, plan, 7, 63, 7, "minecraft:tall_seagrass[half=lower]")
    _set(world, plan, 7, 64, 7, "minecraft:tall_seagrass[half=upper]")
    for dx, dz in [(1, 0), (-1, 0), (0, 1), (0, -1)]:
        _set(world, plan, 7 + dx, 63, 7 + dz, "minecraft:seagrass")
    draft = world.copy()
    low, high = plan.draft_box
    for x in range(low[0], high[0] + 1):
        for y in range(low[1], high[1] + 1):
            for z in range(low[2], high[2] + 1):
                _set(draft, plan, x, y, z, "minecraft:air")

    decoded = _decode(compose_terraform(_encode(world), _encode(draft), plan).schematic)

    assert _get(decoded, plan, 7, 63, 7) == "minecraft:water[level=0]", "the lower half left water"
    assert _get(decoded, plan, 7, 64, 7) == "minecraft:water[level=0]", "and the upper half"
    for dx, dz in [(1, 0), (-1, 0), (0, 1), (0, -1)]:
        assert _get(decoded, plan, 7 + dx, 63, 7 + dz) == "minecraft:water[level=0]"


def test_compositor_cuts_fills_clears_a_boundary_tree_and_overlays_only_the_draft() -> None:
    surface = np.full((20, 20), 64, dtype=np.int64)
    surface[9, 9] = 66
    surface[10, 10] = 62
    terrain = Terrain((0, 0), surface, np.zeros_like(surface, dtype=bool))
    plan = plan_terraform(
        terrain,
        ((8, 65, 8), (11, 72, 11)),
        plane_y=64,
        policy=TerraformPolicy(
            transition=3, cleanup_halo=2, tree_capture_halo=0, canopy_clearance=10
        ),
    )
    world = _world_for(plan)
    # A tree immediately outside the building but inside its cleanup halo.
    for y in range(65, 69):
        _set(world, plan, 7, y, 9, "minecraft:oak_log[axis=y]")
    for x in range(6, 9):
        for y in range(68, 71):
            for z in range(8, 11):
                _set(world, plan, x, y, z, "minecraft:oak_leaves[persistent=false]")
    # Large-oak branches can be diagonally connected to their trunk.
    _set(world, plan, 8, 68, 10, "minecraft:oak_log[axis=x]")

    draft = world.copy()
    low, high = plan.draft_box
    for x in range(low[0], high[0] + 1):
        for y in range(low[1], high[1] + 1):
            for z in range(low[2], high[2] + 1):
                _set(draft, plan, x, y, z, "minecraft:air")
    _set(draft, plan, 8, 65, 8, "minecraft:stone_bricks")

    result = compose_terraform(_encode(world), _encode(draft), plan)
    decoded = _decode(result.schematic)

    assert _get(decoded, plan, 9, 65, 9) == "minecraft:air"  # bump was cut
    assert _get(decoded, plan, 10, 64, 10).startswith("minecraft:grass_block")  # pit filled
    assert _get(decoded, plan, 8, 65, 8) == "minecraft:stone_bricks"
    assert _get(decoded, plan, 7, 66, 9) == "minecraft:air"
    assert _get(decoded, plan, 6, 69, 9) == "minecraft:air"
    assert result.stats.cut_blocks > 0
    assert result.stats.fill_blocks > 0
    assert result.stats.vegetation_blocks > 0


def _plan_for_a_boundary_tree():
    surface = np.full((16, 16), 64, dtype=np.int64)
    terrain = Terrain((0, 0), surface, np.zeros_like(surface, dtype=bool))
    return plan_terraform(
        terrain,
        ((6, 65, 6), (9, 72, 9)),
        plane_y=64,
        policy=TerraformPolicy(
            transition=2, cleanup_halo=1, tree_capture_halo=0, canopy_clearance=5
        ),
    )


def test_a_tree_that_leaves_the_capture_is_left_standing_instead_of_failing() -> None:
    """An unprovable tree in the halo is scenery, not a reason to lose a build.

    A whole tree is selected as soon as its *canopy* overhangs the cleanup
    area, so its trunk may stand well outside the site and its far side past
    the exact capture. Felling half of it would leave a mutilated one where
    nothing can reach it, so it is left whole -- and the rest of the site is
    still cleaned.
    """
    plan = _plan_for_a_boundary_tree()
    world = _world_for(plan)
    # Anchored in the cleanup mask at x=5, continuing to the exact western
    # edge at x=3, so its unseen continuation is unknowable. It stands clear
    # of the building box, which is x 6..9.
    for x in range(3, 6):
        _set(world, plan, x, 65, 7, "minecraft:oak_log[axis=x]")
    _set(world, plan, 5, 66, 7, "minecraft:oak_leaves[persistent=false]")
    _set(world, plan, 7, 65, 7, "minecraft:short_grass")

    prepared = prepare_terraform_capture(_encode(world), plan)
    blocks = _decode(prepared.schematic)

    assert _get(blocks, plan, 3, 65, 7) == "minecraft:oak_log[axis=x]", "left whole"
    assert _get(blocks, plan, 5, 65, 7) == "minecraft:oak_log[axis=x]"
    assert _get(blocks, plan, 7, 65, 7) == "minecraft:air", "the site is still cleared"


def test_a_crown_that_reaches_the_capture_edge_keeps_that_leaf_and_fells_the_rest() -> None:
    """The exact traceback this came from: the *crown*, not the trunk.

    The trunk sits safely inside, but the canopy runs out of the box. What is
    left behind is non-persistent leaf whose log is gone, which the game
    decays by itself within a few random ticks -- so erasing it only buys
    those ticks, and failing the build over it costs the build.
    """
    plan = _plan_for_a_boundary_tree()
    world = _world_for(plan)
    _set(world, plan, 5, 65, 7, "minecraft:oak_log[axis=y]")
    _set(world, plan, 4, 66, 7, "minecraft:oak_leaves[persistent=false]")
    _set(world, plan, 3, 66, 7, "minecraft:oak_leaves[persistent=false]")

    prepared = prepare_terraform_capture(_encode(world), plan)
    blocks = _decode(prepared.schematic)

    assert _get(blocks, plan, 5, 65, 7) == "minecraft:air", "the trunk still comes down"
    assert _get(blocks, plan, 4, 66, 7) == "minecraft:air", "and the crown with it"
    assert _get(blocks, plan, 3, 66, 7) == "minecraft:oak_leaves[persistent=false]"


def test_a_tree_that_leaves_the_capture_and_stands_in_the_building_box_is_refused() -> None:
    """There it really is in the way, and a bigger halo really is the remedy."""
    plan = _plan_for_a_boundary_tree()
    world = _world_for(plan)
    # Same unprovable trunk, but this one runs on into the building box.
    for x in range(3, 8):
        _set(world, plan, x, 65, 7, "minecraft:oak_log[axis=x]")
    _set(world, plan, 5, 66, 7, "minecraft:oak_leaves[persistent=false]")

    with pytest.raises(TerraformBoundaryError, match="tree capture halo"):
        preflight_terraform_capture(_encode(world), plan)


def test_compositor_refuses_a_structure_where_the_survey_expected_ground() -> None:
    surface = np.full((16, 16), 64, dtype=np.int64)
    terrain = Terrain((0, 0), surface, np.zeros_like(surface, dtype=bool))
    plan = plan_terraform(
        terrain,
        ((6, 65, 6), (9, 72, 9)),
        plane_y=64,
        policy=TerraformPolicy(
            transition=2, cleanup_halo=1, tree_capture_halo=0, canopy_clearance=5
        ),
    )
    world = _world_for(plan)
    _set(world, plan, 6, 67, 6, "minecraft:stone_bricks")

    with pytest.raises(TerraformError, match="terrain changed"):
        compose_terraform(_encode(world), _encode(world.copy()), plan)


def test_compositor_preserves_a_neighbouring_structure_in_untouched_context() -> None:
    surface = np.full((18, 18), 64, dtype=np.int64)
    terrain = Terrain((0, 0), surface, np.zeros_like(surface, dtype=bool))
    plan = plan_terraform(
        terrain,
        ((7, 65, 7), (10, 72, 10)),
        plane_y=64,
        policy=TerraformPolicy(
            transition=2, cleanup_halo=1, tree_capture_halo=0, canopy_clearance=5
        ),
    )
    world = _world_for(plan)
    x, z = plan.origin
    _set(world, plan, x, 67, z, "minecraft:stone_bricks")

    result = compose_terraform(_encode(world), _encode(world.copy()), plan)
    decoded = _decode(result.schematic)

    assert _get(decoded, plan, x, 67, z) == "minecraft:stone_bricks"


def test_compositor_does_not_mistake_persistent_leaf_decoration_for_a_tree() -> None:
    surface = np.full((16, 16), 64, dtype=np.int64)
    terrain = Terrain((0, 0), surface, np.zeros_like(surface, dtype=bool))
    plan = plan_terraform(
        terrain,
        ((6, 65, 6), (9, 72, 9)),
        plane_y=64,
        policy=TerraformPolicy(
            transition=2, cleanup_halo=1, tree_capture_halo=0, canopy_clearance=5
        ),
    )
    world = _world_for(plan)
    for y in range(65, 69):
        _set(world, plan, 6, y, 6, "minecraft:oak_log[axis=y]")
    _set(world, plan, 6, 69, 6, "minecraft:oak_leaves[persistent=true]")

    with pytest.raises(TerraformError, match="protected block minecraft:oak_log"):
        compose_terraform(_encode(world), _encode(world.copy()), plan)


def _small_site():
    surface = np.full((16, 16), 64, dtype=np.int64)
    terrain = Terrain((0, 0), surface, np.zeros_like(surface, dtype=bool))
    return plan_terraform(
        terrain,
        ((6, 65, 6), (9, 72, 9)),
        plane_y=64,
        policy=TerraformPolicy(
            transition=2, cleanup_halo=1, tree_capture_halo=0, canopy_clearance=5
        ),
    )


def test_a_fallen_tree_in_the_building_box_is_cleared_like_a_standing_one() -> None:
    """The town hall of the settlement run of 2026-11-29, in a birch forest.

    A fallen tree is worldgen's (1.21.5 on): a one-block stump and its trunk
    lying two blocks off, neither with a leaf on it. The tree rule asks for
    leaves as its proof, so both stayed, and the building box refused the site
    over ``birch_log``.
    """
    plan = _small_site()
    world = _world_for(plan)
    _set(world, plan, 7, 65, 9, "minecraft:birch_log[axis=y]")
    for z in (6, 7):
        _set(world, plan, 7, 65, z, "minecraft:birch_log[axis=z]")
    # What grows on one, so that it is taken with it.
    _set(world, plan, 7, 66, 6, "minecraft:brown_mushroom")

    result = compose_terraform(_encode(world), _encode(world.copy()), plan)
    blocks = _decode(prepare_terraform_capture(_encode(world), plan).schematic)

    assert result.stats.vegetation_blocks >= 4
    for z in (6, 7, 9):
        assert _get(blocks, plan, 7, 65, z) == "minecraft:air"
    assert _get(blocks, plan, 7, 66, 6) == "minecraft:air"


def test_a_trunk_cut_from_below_is_cleared_with_its_crown() -> None:
    """w13: gatherers chopped the birches on the site as far up as they reached.

    The rest of each trunk hung three blocks over the ground with its leaves.
    The tree rule asked for a log within two blocks of the ground, so the rest
    stayed and the building box refused the town hall over ``birch_log``.
    """
    plan = _small_site()
    world = _world_for(plan)
    for y in range(68, 71):  # the ground is at 64: the logs from 65 to 67 are gone
        _set(world, plan, 8, y, 8, "minecraft:birch_log[axis=y]")
    for dx, dz in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        _set(world, plan, 8 + dx, 70, 8 + dz, "minecraft:birch_leaves[distance=1,persistent=false]")
    _set(world, plan, 8, 71, 8, "minecraft:birch_leaves[distance=1,persistent=false]")

    blocks = _decode(prepare_terraform_capture(_encode(world), plan).schematic)

    assert {_get(blocks, plan, 8, y, 8) for y in range(68, 72)} == {"minecraft:air"}
    assert _get(blocks, plan, 9, 70, 8) == "minecraft:air", "its leaves with it"


def test_a_bare_trunk_whose_crown_is_gone_is_cleared_too() -> None:
    plan = _small_site()
    world = _world_for(plan)
    for y in range(65, 70):
        _set(world, plan, 8, y, 8, "minecraft:spruce_log[axis=y]")

    blocks = _decode(prepare_terraform_capture(_encode(world), plan).schematic)

    assert {_get(blocks, plan, 8, y, 8) for y in range(65, 70)} == {"minecraft:air"}


@pytest.mark.parametrize(
    "extra",
    [
        # A post somebody lit.
        {(7, 67, 8): "minecraft:wall_torch[facing=south]"},
        # A beam against a wall.
        {(8, 65, 7): "minecraft:oak_planks"},
        # A frame: two posts and the beam across them are not one straight run.
        {(7, 65, 8): "minecraft:oak_log[axis=y]", (7, 66, 8): "minecraft:oak_log[axis=y]",
         (7, 67, 8): "minecraft:oak_log[axis=y]", (7, 67, 7): "minecraft:oak_log[axis=z]"},
    ],
)
def test_logs_that_are_part_of_a_build_are_not_deadwood(extra) -> None:
    plan = _small_site()
    world = _world_for(plan)
    for y in range(65, 68):
        _set(world, plan, 7, y, 7, "minecraft:oak_log[axis=y]")
    for (x, y, z), block in extra.items():
        _set(world, plan, x, y, z, block)

    # Refused, by whichever rule meets the build first: the torch and the planks are a
    # structure where the survey expected ground, the frame is logs the tree rule keeps.
    with pytest.raises(TerraformError):
        preflight_terraform_capture(_encode(world), plan)
    # And none of it was felled on the way to that refusal.
    from settlement_planner.terraform import _Volume, _is_deadwood

    volume = _Volume(plan.apply_box[0], world, 3465)
    low = plan.apply_box[0]
    post = {(7 - low[0], y - low[1], 7 - low[2]) for y in range(65, 68)}
    component = post | {
        (x - low[0], y - low[1], z - low[2])
        for (x, y, z), block in extra.items()
        if block.startswith("minecraft:oak_log")
    }
    assert not _is_deadwood(component, volume)


def test_worked_wood_is_never_deadwood() -> None:
    plan = _small_site()
    world = _world_for(plan)
    _set(world, plan, 7, 65, 7, "minecraft:stripped_oak_log[axis=y]")

    with pytest.raises(TerraformError, match="protected block minecraft:stripped_oak_log"):
        preflight_terraform_capture(_encode(world), plan)


def test_a_road_laid_in_the_transition_ring_ends_the_grade_instead_of_the_build() -> None:
    """A retry after the roads went in found a kerb where it meant to grade.

    The ring round a building is graded toward its plane. A column of it that
    has since been paved is not the terraformer's to reshape, and not a reason
    to refuse a site it does not stand on: it stays exactly as captured.
    """
    surface = np.full((20, 20), 64, dtype=np.int64)
    surface[:, :6] = 66  # a bank the grade has to cut into
    terrain = Terrain((0, 0), surface, np.zeros_like(surface, dtype=bool))
    plan = plan_terraform(
        terrain,
        ((8, 65, 8), (11, 72, 11)),
        plane_y=64,
        policy=TerraformPolicy(
            transition=4, cleanup_halo=1, tree_capture_halo=0, canopy_clearance=5
        ),
    )
    changed = np.argwhere((plan.target != plan.original) & ~plan.footprint_mask)
    assert len(changed), "the bank is not graded at all; the test proves nothing"
    ix, iz = (int(value) for value in changed[0])
    x, z = plan.origin[0] + ix, plan.origin[1] + iz
    ground = int(plan.original[ix, iz])
    world = _world_for(plan)
    _set(world, plan, x, ground, z, "minecraft:cobblestone")

    blocks = _decode(prepare_terraform_capture(_encode(world), plan).schematic)

    assert _get(blocks, plan, x, ground, z) == "minecraft:cobblestone"
    # Under the building itself the same block is still somebody's, and refused.
    _set(world, plan, 9, 64, 9, "minecraft:cobblestone")
    with pytest.raises(TerraformError, match="non-terrain block minecraft:cobblestone"):
        preflight_terraform_capture(_encode(world), plan)


def test_ground_the_survey_found_built_on_is_planned_unchanged() -> None:
    surface = np.full((20, 20), 64, dtype=np.int64)
    surface[:, :6] = 66
    editable = np.ones_like(surface, dtype=bool)
    policy = TerraformPolicy(transition=4, cleanup_halo=1, tree_capture_halo=0, canopy_clearance=5)
    box = ((8, 65, 8), (11, 72, 11))
    free = plan_terraform(
        Terrain((0, 0), surface, np.zeros_like(surface, dtype=bool), editable=editable), box, plane_y=64, policy=policy
    )
    ix, iz = (int(value) for value in np.argwhere((free.target != free.original) & ~free.footprint_mask)[0])
    editable[free.origin[0] + ix, free.origin[1] + iz] = False

    plan = plan_terraform(
        Terrain((0, 0), surface, np.zeros_like(surface, dtype=bool), editable=editable), box, plane_y=64, policy=policy
    )

    assert plan.target[ix, iz] == plan.original[ix, iz]


def _world_for(plan) -> np.ndarray:
    size = tuple(plan.apply_box[1][axis] - plan.apply_box[0][axis] + 1 for axis in range(3))
    blocks = np.full(size, "minecraft:air", dtype=object)
    for ix in range(plan.shape[0]):
        for iz in range(plan.shape[1]):
            x, z = plan.origin[0] + ix, plan.origin[1] + iz
            ground = int(plan.original[ix, iz])
            for y in range(plan.min_y, ground):
                _set(blocks, plan, x, y, z, "minecraft:dirt")
            _set(blocks, plan, x, ground, z, "minecraft:grass_block[snowy=false]")
    return blocks


def _set(blocks: np.ndarray, plan, x: int, y: int, z: int, value: str) -> None:
    blocks[x - plan.apply_box[0][0], y - plan.apply_box[0][1], z - plan.apply_box[0][2]] = value


def _get(blocks: np.ndarray, plan, x: int, y: int, z: int) -> str:
    return str(blocks[x - plan.apply_box[0][0], y - plan.apply_box[0][1], z - plan.apply_box[0][2]])


def _encode(blocks: np.ndarray) -> bytes:
    names = sorted({str(value) for value in np.unique(blocks)})
    ids = {name: index for index, name in enumerate(names)}
    flat = blocks.transpose(1, 2, 0).reshape(-1)
    return write_sponge_schematic(
        blocks.shape[0], blocks.shape[1], blocks.shape[2], 3465,
        names, [ids[str(value)] for value in flat],
    )


def _decode(payload: bytes) -> np.ndarray:
    schematic = read_sponge_schematic(payload, 64 * 1_024 * 1_024)
    palette = np.asarray(schematic.palette, dtype=object)
    flat = palette[np.asarray(schematic.block_data, dtype=np.int64)]
    return np.ascontiguousarray(
        flat.reshape(schematic.height, schematic.length, schematic.width).transpose(2, 0, 1)
    )


def test_the_plants_of_a_1_21_plains_are_vegetation_not_structures():
    """A bush on a plains start refused a cottage's site as "non-terrain" (agent repo w5b)."""
    from settlement_planner.terraform import is_natural_terrain, is_vegetation

    for plant in (
        "minecraft:bush", "minecraft:firefly_bush", "minecraft:dead_bush", "minecraft:leaf_litter[facing=north,segment_amount=1]",
        "minecraft:wildflowers[facing=east,flower_amount=2]", "minecraft:short_dry_grass", "minecraft:tall_dry_grass",
        "minecraft:torchflower", "minecraft:sunflower[half=lower]", "minecraft:open_eyeblossom", "minecraft:pumpkin",
        "minecraft:short_grass", "minecraft:poppy",
    ):
        assert is_vegetation(plant), plant
    for ground in ("minecraft:grass_block[snowy=false]", "minecraft:moss_block", "minecraft:dirt"):
        assert is_natural_terrain(ground) and not is_vegetation(ground), ground
    for built in ("minecraft:torch", "minecraft:cobblestone", "minecraft:oak_planks"):
        assert not is_vegetation(built) and not is_natural_terrain(built), built


def test_the_ground_of_a_capture_and_of_the_prepared_site_is_read_for_the_survey_to_follow() -> None:
    """ct34: what the stale-survey check compares, as an array; and the ground the earthwork leaves."""
    from settlement_planner.terraform import NO_GROUND, capture_ground, prepare_terraform_capture

    surface = np.full((18, 18), 64, dtype=np.int64)
    surface[12:, :] = 68
    terrain = Terrain((0, 0), surface, np.zeros_like(surface, dtype=bool))
    plan = plan_terraform(
        terrain,
        ((6, 65, 6), (9, 72, 9)),
        plane_y=64,
        policy=TerraformPolicy(transition=3, cleanup_halo=1, tree_capture_halo=0, canopy_clearance=5),
    )
    world = _world_for(plan)
    lx, lz = 6 - plan.origin[0], 6 - plan.origin[1]
    # As captured: the survey's heights where the ground is terrain ...
    ground = capture_ground(_encode(world), plan)
    assert ground.shape == plan.shape
    assert np.array_equal(ground, plan.original)
    # ... a column of dirt somebody left counts (it is terrain by its block), a kerb of stone bricks does not.
    for y in (65, 66, 67):
        _set(world, plan, 6, y, 6, "minecraft:dirt")
    _set(world, plan, plan.origin[0], 65, plan.origin[1], "minecraft:stone_bricks")
    ground = capture_ground(_encode(world), plan)
    assert ground[lx, lz] == 67
    assert ground[0, 0] == NO_GROUND
    # Prepared: every column the earthwork owns stands at its target.
    clean = _world_for(plan)
    prepared = prepare_terraform_capture(_encode(clean), plan)
    assert prepared.ground is not None
    changed = plan.target != plan.original
    assert changed.any()
    assert np.array_equal(prepared.ground[changed], plan.target[changed])
    assert np.array_equal(prepared.ground[plan.footprint_mask], np.full(int(plan.footprint_mask.sum()), 64))
