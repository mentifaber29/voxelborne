"""Site model and placement solver, against synthetic terrain.

The whole point of keeping these deterministic and Minecraft-free is that the
hard question -- does this plot actually fit on this hillside? -- can be
answered in a unit test instead of by looking at a screenshot.
"""
from __future__ import annotations

import numpy as np
import pytest

from settlement_planner import (
    Occupancy,
    Placement,
    PlotRequest,
    Terrain,
    UNKNOWN_SURFACE,
    place_plots,
    road_graph,
    with_margin,
)
from settlement_planner.placement import TerrainFit


def terraced(size=(40, 40), *, step_at=20, low=64, high=70) -> Terrain:
    """Two plateaus with a cliff between them."""
    surface = np.full(size, low, dtype=np.int64)
    surface[step_at:, :] = high
    return Terrain(origin=(0, 0), surface=surface, water=np.zeros(size, dtype=bool))


# --------------------------------------------------------------------- site


def test_flat_terrain_has_no_slope_and_no_relief() -> None:
    terrain = Terrain.flat((16, 16))

    assert terrain.slope().max() == 0
    assert terrain.relief((4, 4)).max() == 0
    assert terrain.buildable((4, 4)).all()


def test_relief_is_indexed_by_the_minimum_corner() -> None:
    terrain = terraced((10, 4), step_at=5)
    relief = terrain.relief((2, 2))

    assert relief.shape == (9, 3)
    assert relief[0, 0] == 0  # entirely on the lower plateau
    assert relief[4, 0] == 6  # straddles the step
    assert relief[5, 0] == 0  # entirely on the upper one


def test_a_cliff_is_not_buildable_but_its_plateaus_are() -> None:
    terrain = terraced()
    buildable = terrain.buildable((6, 6), max_relief=2)

    assert buildable[0, 0]
    assert buildable[25, 0]
    assert not buildable[16, 0]  # the window covers the step


def test_the_region_edge_is_not_a_cliff() -> None:
    """An unknown neighbour means we did not look, not that the ground drops."""
    terrain = Terrain.flat((8, 8))

    assert terrain.slope()[0, 0] == 0
    assert terrain.slope()[-1, -1] == 0


def test_unknown_columns_are_never_buildable() -> None:
    surface = np.full((10, 10), 64, dtype=np.int64)
    surface[5, 5] = UNKNOWN_SURFACE
    terrain = Terrain(origin=(0, 0), surface=surface, water=np.zeros((10, 10), dtype=bool))

    buildable = terrain.buildable((3, 3))

    assert not buildable[3:6, 3:6].any()
    assert buildable[0, 0]


def test_water_blocks_building_but_stays_visible() -> None:
    water = np.zeros((10, 10), dtype=bool)
    water[4:6, 4:6] = True
    terrain = Terrain(origin=(0, 0), surface=np.full((10, 10), 62, dtype=np.int64), water=water)

    assert not terrain.buildable((2, 2))[4, 4]
    assert terrain.buildable((2, 2), allow_water=True)[4, 4]
    assert terrain.water.any()  # a bridge stage still needs to know it is there


def test_ground_is_a_robust_plane_not_the_highest_column() -> None:
    """Half a high step may be cut; it no longer lifts every low column."""
    terrain = terraced((10, 4), step_at=5, low=64, high=70)

    assert terrain.ground((2, 2))[4, 0] == 64


def test_foundation_reports_cut_fill_and_seaming_depth() -> None:
    surface = np.full((4, 4), 64, dtype=np.int64)
    surface[0, 0] = 70
    terrain = Terrain(origin=(0, 0), surface=surface, water=np.zeros((4, 4), dtype=bool))

    foundation = terrain.foundation((4, 4))

    assert foundation.ground[0, 0] == 64
    assert foundation.cut_volume[0, 0] == 6
    assert foundation.fill_volume[0, 0] == 0
    assert foundation.max_cut_depth[0, 0] == 6
    assert foundation.max_fill_depth[0, 0] == 0
    assert foundation.deep_cut_fraction[0, 0] == pytest.approx(1 / 16)


def test_world_and_grid_coordinates_round_trip() -> None:
    terrain = Terrain.flat((8, 8), origin=(-100, 250))

    assert terrain.to_world((0, 0)) == (-100, 250)
    assert terrain.to_grid((-100, 250)) == (0, 0)
    assert terrain.to_grid(terrain.to_world((3, 4))) == (3, 4)
    assert terrain.contains_world((-100, 250))
    assert not terrain.contains_world((-101, 250))


# ---------------------------------------------------------------- occupancy


def test_a_reservation_covers_its_margin() -> None:
    occupancy = Occupancy.empty((20, 20))
    occupancy.reserve("house", (10, 10), (4, 4), margin=2)

    assert occupancy.taken[10, 10]
    assert occupancy.taken[8, 8]  # inside the margin
    assert not occupancy.taken[7, 7]


def test_free_for_rejects_any_overlap() -> None:
    occupancy = Occupancy.empty((20, 20))
    occupancy.reserve("house", (10, 10), (4, 4))
    free = occupancy.free_for((2, 2))

    assert not free[10, 10]
    assert not free[9, 9]  # a 2x2 at (9,9) still touches (10,10)
    assert free[0, 0]


# ---------------------------------------------------------------- placement


def test_a_plot_lands_on_its_anchor_when_the_ground_allows() -> None:
    terrain = Terrain.flat((60, 60))
    request = PlotRequest(key="market", size=(10, 8, 10), anchor=(30, 30))

    result = place_plots(terrain, [request])

    assert not result.rejected
    placed = result.placements[0]
    # The anchor names the centre, so the box straddles it.
    assert placed.centre == (30, 30)
    assert placed.origin[1] == 65  # one above the surface


def test_plots_do_not_overlap_and_keep_their_clearance() -> None:
    terrain = Terrain.flat((60, 60))
    requests = [
        PlotRequest(key=f"house-{index}", size=(8, 6, 8), anchor=(30, 30), clearance=3)
        for index in range(6)
    ]

    result = place_plots(terrain, requests)

    assert not result.rejected, result.summary()
    for first in result.placements:
        for second in result.placements:
            if first.key >= second.key:
                continue
            gap_x = max(
                first.origin[0] - (second.origin[0] + second.size[0]),
                second.origin[0] - (first.origin[0] + first.size[0]),
            )
            gap_z = max(
                first.origin[2] - (second.origin[2] + second.size[2]),
                second.origin[2] - (first.origin[2] + first.size[2]),
            )
            assert max(gap_x, gap_z) >= 3, f"{first.key} and {second.key} are too close"


def test_buildings_that_name_no_gap_leave_room_for_a_road_with_its_kerb() -> None:
    """Five free blocks, not three: the stock road is three wide and kerbed.

    At three, a road between two neighbours laid its kerb on a footprint, and
    the settlement read as houses crowding each other (the owner, 2026-11-29).
    """
    terrain = Terrain.flat((80, 80))
    requests = [PlotRequest(key=f"house-{index}", size=(8, 6, 8), anchor=(40, 40)) for index in range(4)]

    result = place_plots(terrain, requests)

    assert not result.rejected
    boxes = [(p.origin[0], p.origin[2], p.origin[0] + 8, p.origin[2] + 8) for p in result.placements]
    for index, first in enumerate(boxes):
        for second in boxes[index + 1 :]:
            gap_x = max(first[0], second[0]) - min(first[2], second[2])
            gap_z = max(first[1], second[1]) - min(first[3], second[3])
            assert max(gap_x, gap_z) >= 5, (first, second)


def test_priority_wins_the_good_spot() -> None:
    """A shed earlier in the list must not push the market off its anchor."""
    terrain = Terrain.flat((40, 40))
    requests = [
        PlotRequest(key="shed", size=(8, 4, 8), anchor=(20, 20), priority=0),
        PlotRequest(key="market", size=(8, 6, 8), anchor=(20, 20), priority=10),
    ]

    result = place_plots(terrain, requests)
    by_key = {placement.key: placement for placement in result.placements}

    assert by_key["market"].centre == (20, 20)
    assert by_key["shed"].centre != (20, 20)


def test_a_plot_avoids_the_cliff_and_takes_a_plateau() -> None:
    terrain = terraced((40, 40), step_at=20)
    request = PlotRequest(key="hall", size=(8, 6, 8), anchor=(20, 20), max_relief=2)

    result = place_plots(terrain, [request])

    assert not result.rejected
    placed = result.placements[0]
    footprint = terrain.surface[
        placed.origin[0] : placed.origin[0] + placed.size[0],
        placed.origin[2] : placed.origin[2] + placed.size[2],
    ]
    assert int(footprint.max() - footprint.min()) <= 2


def test_rough_ground_is_a_preference_not_a_veto() -> None:
    """The pipeline is built for slopes, so refusing them would waste a world.

    The draft prompt is told what the box stands in and the voxel model
    generates the world-contact slabs that join the build to it. A planner that
    only accepts plateaus would reject most real terrain for no gain.
    """
    noisy = np.tile(np.array([64, 70, 62, 68], dtype=np.int64), (20, 5))
    terrain = Terrain(origin=(0, 0), surface=noisy, water=np.zeros(noisy.shape, dtype=bool))
    assert not terrain.buildable((6, 6), max_relief=2).any(), "the fixture is not rough"

    result = place_plots(terrain, [PlotRequest(key="house", size=(6, 5, 6))])

    assert not result.rejected, result.summary()
    assert result.placements[0].fit.relief > 2


def test_a_lake_is_still_buildable_when_it_is_all_there_is() -> None:
    """Not forbidden -- only expensive. On an island world that matters."""
    terrain = Terrain(
        origin=(0, 0),
        surface=np.full((20, 20), 62, dtype=np.int64),
        water=np.ones((20, 20), dtype=bool),
    )

    result = place_plots(terrain, [PlotRequest(key="mill", size=(6, 5, 6))])

    assert not result.rejected, result.summary()
    assert result.placements[0].fit.water_fraction == 1.0
    assert result.placements[0].fit.descriptor == "over water"


def test_a_water_build_is_graded_at_the_water_surface_not_the_bed() -> None:
    terrain = Terrain(
        origin=(0, 0),
        surface=np.full((20, 20), 48, dtype=np.int64),
        water=np.ones((20, 20), dtype=bool),
        water_surface=np.full((20, 20), 63, dtype=np.int64),
    )

    result = place_plots(
        terrain,
        [PlotRequest(key="floating-house", size=(6, 5, 6), water_pull=0.0)],
    )

    assert not result.rejected
    placed = result.placements[0]
    assert placed.ground == 63
    assert placed.origin[1] == 64
    assert placed.fit.lowest == 63
    assert placed.fit.highest == 63


def test_water_loses_a_tie_unless_the_planner_asks_for_it() -> None:
    water = np.zeros((60, 60), dtype=bool)
    water[:, 30:] = True
    terrain = Terrain(origin=(0, 0), surface=np.full((60, 60), 62, dtype=np.int64), water=water)
    over_the_lake = (30, 50)

    house = place_plots(terrain, [PlotRequest(key="house", size=(6, 5, 6), anchor=over_the_lake)])
    # A pier is meant to be over water, so the planner drops the penalty.
    pier = place_plots(
        terrain, [PlotRequest(key="pier", size=(6, 5, 6), anchor=over_the_lake, water_pull=0.0)]
    )

    assert house.placements[0].fit.water_fraction == 0.0, "the default drifted to dry land"
    assert pier.placements[0].fit.water_fraction == 1.0
    assert pier.placements[0].centre == over_the_lake


def test_max_relief_still_refuses_when_a_caller_insists() -> None:
    """Off by default, but a planner may want a plateau for a market square."""
    steep = np.arange(40, dtype=np.int64)[:, None] * 3 + np.zeros((40, 40), dtype=np.int64)
    terrain = Terrain(origin=(0, 0), surface=steep, water=np.zeros((40, 40), dtype=bool))

    lenient = place_plots(terrain, [PlotRequest(key="house", size=(6, 5, 6))])
    strict = place_plots(terrain, [PlotRequest(key="market", size=(6, 5, 6), max_relief=2)])

    assert not lenient.rejected
    assert strict.rejected
    assert "max_relief" in strict.rejected[0].reason


def test_the_fit_describes_the_site_for_the_draft() -> None:
    """What the build has to be designed around, measured before any capture."""
    terrain = terraced((40, 40), step_at=20, low=64, high=76)

    result = place_plots(
        terrain, [PlotRequest(key="hall", size=(8, 6, 8), anchor=(20, 20), flatness_pull=0.0)]
    )
    fit = result.placements[0].fit

    assert fit.highest - fit.lowest == fit.relief
    assert fit.relief == 12
    assert fit.ground == 64
    assert fit.max_cut_depth == 12
    assert fit.max_fill_depth == 0
    # The safety envelope shifts the footprint until at most two of its eight
    # x-columns need this deep cut: 2 * 8 * 12 blocks.
    assert fit.cut_volume == 192
    assert fit.fill_volume == 0
    assert fit.descriptor == "on steep ground"


def test_a_200_by_200_build_ignores_one_small_hill() -> None:
    surface = np.full((220, 220), 64, dtype=np.int64)
    surface[110, 110] = 70
    terrain = Terrain(
        origin=(0, 0), surface=surface, water=np.zeros(surface.shape, dtype=bool)
    )

    result = place_plots(
        terrain,
        [PlotRequest(key="citadel", size=(200, 40, 200), anchor=(110, 110))],
    )

    assert not result.rejected, result.summary()
    placed = result.placements[0]
    assert placed.origin == (10, 65, 10)
    assert placed.fit.ground == 64
    assert placed.fit.cut_volume == 6
    assert placed.fit.fill_volume == 0
    assert placed.fit.earthwork_per_block == pytest.approx(6 / 40_000)


def test_solver_moves_a_build_off_terrain_beyond_the_seaming_limits() -> None:
    surface = np.full((120, 60), 64, dtype=np.int64)
    surface[:60, :] = np.arange(60, dtype=np.int64)[:, None] * 2
    terrain = Terrain(
        origin=(0, 0), surface=surface, water=np.zeros(surface.shape, dtype=bool)
    )

    result = place_plots(
        terrain,
        [PlotRequest(key="hall", size=(20, 8, 20), anchor=(30, 30), flatness_pull=0.0)],
    )

    assert not result.rejected, result.summary()
    assert result.placements[0].origin[0] >= 60
    assert result.placements[0].ground == 64


def test_every_extreme_foundation_is_rejected_until_terraforming_exists() -> None:
    surface = np.arange(80, dtype=np.int64)[:, None] * 2 + np.zeros(
        (80, 80), dtype=np.int64
    )
    terrain = Terrain(
        origin=(0, 0), surface=surface, water=np.zeros(surface.shape, dtype=bool)
    )

    result = place_plots(terrain, [PlotRequest(key="keep", size=(40, 10, 40))])

    assert result.rejected
    assert "foundation earthwork limits" in result.rejected[0].reason


def test_flatness_pull_trades_position_for_ground() -> None:
    """The weight is in blocks of drift, so the trade is legible."""
    terrain = terraced((60, 20), step_at=30, low=64, high=72)
    at_the_step = (30, 10)

    stubborn = place_plots(
        terrain, [PlotRequest(key="a", size=(6, 5, 6), anchor=at_the_step, flatness_pull=0.0)]
    )
    picky = place_plots(
        terrain, [PlotRequest(key="b", size=(6, 5, 6), anchor=at_the_step, flatness_pull=8.0)]
    )

    assert stubborn.placements[0].fit.relief > picky.placements[0].fit.relief
    assert picky.placements[0].fit.relief == 0


def test_unsurveyed_ground_is_still_refused() -> None:
    """Different in kind from rough: we cannot describe what we did not see."""
    surface = np.full((20, 20), UNKNOWN_SURFACE, dtype=np.int64)
    terrain = Terrain(origin=(0, 0), surface=surface, water=np.zeros((20, 20), dtype=bool))

    result = place_plots(terrain, [PlotRequest(key="house", size=(6, 5, 6))])

    assert result.rejected[0].reason.startswith("region not surveyed")


def test_an_impossible_plot_is_reported_not_raised() -> None:
    terrain = Terrain.flat((10, 10))
    result = place_plots(terrain, [PlotRequest(key="keep", size=(40, 10, 40))])

    assert not result.placements
    assert result.rejected[0].key == "keep"
    assert "larger than" in result.rejected[0].reason


def test_a_full_region_rejects_the_rest_but_keeps_what_fit() -> None:
    terrain = Terrain.flat((24, 24))
    requests = [PlotRequest(key=f"p{i}", size=(10, 4, 10), clearance=2) for i in range(5)]

    result = place_plots(terrain, requests)

    assert result.placements
    assert result.rejected
    assert "free ground" in result.rejected[0].reason


def test_placement_is_reproducible() -> None:
    terrain = terraced()
    requests = [
        PlotRequest(key="a", size=(6, 5, 6), anchor=(10, 10)),
        PlotRequest(key="b", size=(6, 5, 6), anchor=(30, 30)),
        PlotRequest(key="c", size=(8, 5, 8)),
    ]

    first = place_plots(terrain, requests)
    second = place_plots(terrain, requests)

    assert [p.origin for p in first.placements] == [p.origin for p in second.placements]


def test_placing_in_two_runs_matches_placing_at_once() -> None:
    """What an open-ended planner does when it extends an existing settlement."""
    terrain = Terrain.flat((60, 60))
    first_batch = [PlotRequest(key="a", size=(8, 5, 8), anchor=(20, 20))]
    second_batch = [PlotRequest(key="b", size=(8, 5, 8), anchor=(20, 20))]

    together = place_plots(terrain, first_batch + second_batch)
    step_one = place_plots(terrain, first_batch)
    step_two = place_plots(terrain, second_batch, occupancy=step_one.occupancy)

    assert [p.origin for p in together.placements] == [
        p.origin for p in step_one.placements + step_two.placements
    ]


def test_existing_occupancy_is_respected() -> None:
    terrain = Terrain.flat((40, 40))
    occupancy = Occupancy.empty(terrain.shape)
    occupancy.reserve("old-build", (18, 18), (8, 8), margin=2)

    result = place_plots(
        terrain, [PlotRequest(key="new", size=(8, 5, 8), anchor=(22, 22))], occupancy=occupancy
    )

    placed = result.placements[0]
    assert not (
        18 <= placed.origin[0] < 26 and 18 <= placed.origin[2] < 26
    ), "the new plot landed on the existing build"


def test_a_plot_lands_beside_what_is_already_built_on_its_anchor() -> None:
    """Placing never fails on what stands there: the site is found beside it.

    The survey marks ground whose top is not terrain. A footprint over such a
    column is refused by the terraformer when the build runs, so the solver
    does not offer it: the plot moves a little, as it does for a neighbour.
    """
    editable = np.ones((60, 60), dtype=bool)
    editable[28:33, 28:33] = False  # a well, a path, somebody's hut
    surface = np.full((60, 60), 64, dtype=np.int64)
    terrain = Terrain((0, 0), surface, np.zeros_like(surface, dtype=bool), editable=editable)

    result = place_plots(terrain, [PlotRequest(key="hall", size=(10, 8, 10), anchor=(30, 30))])

    assert not result.rejected
    placed = result.placements[0]
    x0, z0 = placed.origin[0], placed.origin[2]
    assert editable[x0 : x0 + 10, z0 : z0 + 10].all(), "the plot stands on something built"
    # A little, not across the map.
    assert abs(placed.centre[0] - 30) + abs(placed.centre[1] - 30) <= 12


def test_ground_that_is_built_on_everywhere_is_reported_not_raised() -> None:
    surface = np.full((30, 30), 64, dtype=np.int64)
    terrain = Terrain(
        (0, 0), surface, np.zeros_like(surface, dtype=bool), editable=np.zeros_like(surface, dtype=bool)
    )

    result = place_plots(terrain, [PlotRequest(key="hall", size=(10, 8, 10))])

    assert [rejection.key for rejection in result.rejected] == ["hall"]
    assert "built on" in result.rejected[0].reason


# -------------------------------------------------------------------- roads


def test_the_road_graph_connects_every_plot_exactly_once() -> None:
    placements = [
        Placement(key=f"p{index}", origin=(index * 20, 65, 0), size=(8, 5, 8), ground=64)
        for index in range(5)
    ]

    edges = road_graph(placements)

    assert len(edges) == len(placements) - 1
    reached = {placements[0].key}
    for first, second in edges:
        assert (first in reached) != (second in reached), "an edge that is not a tree edge"
        reached |= {first, second}
    assert reached == {placement.key for placement in placements}


def test_the_road_graph_prefers_near_neighbours() -> None:
    near = Placement(key="near", origin=(10, 65, 0), size=(4, 4, 4), ground=64)
    far = Placement(key="far", origin=(200, 65, 0), size=(4, 4, 4), ground=64)
    hub = Placement(key="hub", origin=(0, 65, 0), size=(4, 4, 4), ground=64)

    edges = road_graph([hub, near, far])

    assert ("hub", "near") in edges
    assert ("hub", "far") not in edges  # reached via `near`, which is closer


def test_a_lone_plot_needs_no_roads() -> None:
    assert road_graph([]) == []
    assert road_graph([Placement(key="only", origin=(0, 0, 0), size=(4, 4, 4), ground=0)]) == []


def test_the_apply_box_grows_around_the_draft_box() -> None:
    placement = Placement(key="house", origin=(10, 65, 20), size=(8, 6, 8), ground=64)

    grown = with_margin(placement, 4)

    assert grown.origin == (6, 61, 16)
    assert grown.size == (16, 14, 16)
    assert grown.key == placement.key


@pytest.mark.parametrize(
    ("size", "fit", "expected"),
    [
        ((12, 8, 12), None, 1),
        ((30, 12, 24), None, 2),
        ((100, 20, 80), None, 6),
        ((200, 40, 200), None, 8),
        (
            (16, 10, 16),
            TerrainFit(
                ground=64,
                lowest=52,
                relief=12,
                water_fraction=0.0,
                max_cut_depth=12,
                max_fill_depth=3,
            ),
            6,
        ),
    ],
)
def test_dynamic_blend_margin_scales_with_footprint_and_terrain(size, fit, expected) -> None:
    from settlement_planner.placement import recommended_blend_margin

    assert recommended_blend_margin(size, fit, maximum=8) == expected


def test_dynamic_blend_margin_respects_the_plan_cap() -> None:
    from settlement_planner.placement import recommended_blend_margin

    assert recommended_blend_margin((200, 40, 200), None, maximum=4) == 4


@pytest.mark.parametrize("footprint", [(0, 4), (4, 0), (-1, 4)])
def test_a_degenerate_footprint_is_rejected(footprint) -> None:
    with pytest.raises(ValueError, match="footprint"):
        Terrain.flat((10, 10)).relief(footprint)
