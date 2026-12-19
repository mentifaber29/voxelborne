"""Draft-plan editing: the rules a person bumps into while moving buildings."""
from __future__ import annotations

from dataclasses import replace

import numpy as np
import pytest

from settlement_planner.program import EntranceIntent
from settlement_planner.service.models import (
    Plot,
    PlotStatus,
    TransitionError,
    check_plot_transition,
)
from settlement_planner.service.planning import (
    Collision,
    PlanningError,
    collisions,
    move_plot,
    resolve_entrances,
    solve_one,
    solve_plan,
)
from settlement_planner.site import Terrain, UNKNOWN_SURFACE


def make_plot(key: str, size=(8, 4, 8), **kwargs) -> Plot:
    return Plot(id=key, plan_id="plan", key=key, prompt=f"a {key}", size=size, **kwargs)


def flat(size=(64, 64)) -> Terrain:
    return Terrain.flat(size, height=64)


def by_key(plots: list[Plot]) -> dict[str, Plot]:
    return {plot.key: plot for plot in plots}


def lake(size=(64, 64), *, dry_band: int = 8) -> Terrain:
    """Flat ground that is water everywhere except a strip along -z."""
    surface = np.full(size, 64, dtype=np.int32)
    water = np.ones(size, dtype=bool)
    water[:, :dry_band] = False
    # A survey reports the bed of a water column, not the waterline.
    surface[water] = 60
    return Terrain(origin=(0, 0), surface=surface, water=water)


def placed_at(plot: Plot, origin_xz, ground: int = 64) -> Plot:
    from settlement_planner.placement import Placement, TerrainFit

    return replace(
        plot,
        origin=(origin_xz[0], ground + 1, origin_xz[1]),
        ground=ground,
        fit=TerrainFit(ground=ground, lowest=ground, relief=0, water_fraction=1.0),
    )


# ---------------------------------------------------- entrances over water


def test_a_building_out_in_the_water_still_gets_an_entrance():
    """The regression: it got none, and the plan could not be released.

    Every facade of a stilt house opens onto water, and water was refused
    outright. The router already spans a wet column at the incoming grade, so
    the door is reachable -- by a jetty, which becomes a bridge plot.
    """
    terrain = lake()
    plot = placed_at(make_plot("stilt-house"), (30, 40))

    resolved = by_key(resolve_entrances(terrain, [plot]))["stilt-house"]

    assert resolved.resolved_entrance is not None
    assert resolved.rejection == ""


def test_a_dry_facade_beats_a_wet_one():
    """A cottage at the shore keeps its landward door.

    A wet approach costs no earthwork, so scoring the two together would make
    the water side look cheaper than the road side.
    """
    terrain = lake(dry_band=10)
    # Footprint at z=10..17: dry ground is z<10, so only the north facade is
    # on land and the other three open onto the lake.
    plot = placed_at(make_plot("shore-cottage"), (30, 10))

    resolved = by_key(resolve_entrances(terrain, [plot]))["shore-cottage"]

    assert resolved.resolved_entrance.side == "north"


def test_a_plot_that_wants_no_road_needs_no_reachable_ground():
    terrain = lake(dry_band=0)
    plot = placed_at(replace(make_plot("moored-boat"), connect=False), (30, 40))

    resolved = by_key(resolve_entrances(terrain, [plot]))["moored-boat"]

    # A facade is still frozen -- the draft stage keeps an opening there either
    # way -- but nothing had to be able to walk up to it.
    assert resolved.resolved_entrance is not None
    assert resolved.rejection == ""


def test_a_connected_plot_with_nowhere_to_go_is_still_refused():
    """`connect` is the switch, not water: an unsurveyed island still fails."""
    surface = np.full((64, 64), UNKNOWN_SURFACE, dtype=np.int32)
    # Exactly the footprint, so all four portal cells fall on unsurveyed rock.
    surface[30:38, 40:48] = 64
    terrain = Terrain(
        origin=(0, 0), surface=surface, water=np.zeros((64, 64), dtype=bool)
    )
    plot = placed_at(make_plot("island-hut"), (30, 40))

    resolved = by_key(resolve_entrances(terrain, [plot]))["island-hut"]

    assert resolved.resolved_entrance is None
    assert "entrance" in resolved.rejection


# ------------------------------------------------------------------ solving


def test_solve_plan_places_everything_without_overlap():
    terrain = flat()
    plots = [make_plot(f"house-{index}") for index in range(6)]

    solved = solve_plan(terrain, plots)

    assert all(plot.placed for plot in solved)
    for plot in solved:
        others = [other for other in solved if other.key != plot.key]
        assert not collisions(others, plot.key, (plot.origin[0], plot.origin[2]), plot.footprint)


def test_solve_plan_preserves_the_input_order():
    terrain = flat()
    plots = [
        make_plot("shed", priority=1),
        make_plot("market", priority=10),
        make_plot("hall", priority=5),
    ]

    solved = solve_plan(terrain, plots)

    # The solver sorts by priority internally; the plan's own order is what the
    # user arranged and must survive the round trip.
    assert [plot.key for plot in solved] == ["shed", "market", "hall"]


def test_solve_freezes_an_exact_main_entrance_and_honours_manual_facades():
    terrain = flat()
    plots = [
        make_plot("smithy", entrance=EntranceIntent(side="east", alignment="right")),
        make_plot("inn", anchor=(48, 32)),
    ]

    solved = solve_plan(terrain, plots)
    smithy = by_key(solved)["smithy"]

    assert smithy.resolved_entrance.side == "east"
    assert smithy.resolved_entrance.offset == smithy.size[2] - 2
    assert smithy.entrance_world == (
        smithy.origin[0] + smithy.size[0],
        smithy.ground,
        smithy.origin[2] + smithy.size[2] - 2,
    )


def test_an_explicit_unreachable_entrance_is_reported_not_moved_to_another_side():
    terrain = flat((32, 32))
    editable = np.ones(terrain.shape, dtype=bool)
    # The requested north portal of a centred 8x8 plot is protected.
    editable[:, :16] = False
    protected = Terrain(
        origin=terrain.origin,
        surface=terrain.surface,
        water=terrain.water,
        editable=editable,
    )
    plot = make_plot(
        "hall",
        anchor=(16, 16),
        entrance=EntranceIntent(side="north", alignment="center"),
    )

    solved = solve_plan(protected, [plot])[0]

    assert solved.resolved_entrance is None
    assert "north facade" in solved.rejection


def test_an_entrance_accepts_a_three_block_drop_as_successive_road_steps():
    terrain = flat((32, 32))
    plot = make_plot(
        "hillside-house",
        anchor=(16, 16),
        entrance=EntranceIntent(side="south", alignment="center"),
    )
    placed = solve_plan(terrain, [plot])[0]
    exterior = (
        placed.origin[0] + placed.size[0] // 2,
        placed.origin[2] + placed.size[2],
    )
    portal = terrain.to_grid(exterior)
    outward = (portal[0], portal[1] + 1)
    surface = terrain.surface.copy()
    surface[portal] = int(placed.ground) - 3
    surface[outward] = int(placed.ground) - 3
    hillside = Terrain(
        origin=terrain.origin,
        surface=surface,
        water=terrain.water,
        editable=terrain.editable,
    )

    resolved = resolve_entrances(
        hillside, [replace(placed, resolved_entrance=None)]
    )[0]

    assert resolved.resolved_entrance is not None
    assert resolved.resolved_entrance.side == "south"


def test_an_entrance_rejects_a_drop_that_the_first_road_step_cannot_reach():
    terrain = flat((32, 32))
    plot = make_plot(
        "overhang-house",
        anchor=(16, 16),
        entrance=EntranceIntent(side="south", alignment="center"),
    )
    placed = solve_plan(terrain, [plot])[0]
    exterior = (
        placed.origin[0] + placed.size[0] // 2,
        placed.origin[2] + placed.size[2],
    )
    portal = terrain.to_grid(exterior)
    outward = (portal[0], portal[1] + 1)
    surface = terrain.surface.copy()
    surface[portal] = int(placed.ground) - 4
    surface[outward] = int(placed.ground) - 4
    cliff = Terrain(
        origin=terrain.origin,
        surface=surface,
        water=terrain.water,
        editable=terrain.editable,
    )

    resolved = resolve_entrances(
        cliff, [replace(placed, resolved_entrance=None)]
    )[0]

    assert resolved.resolved_entrance is None
    assert "south facade" in resolved.rejection


def test_solve_plan_leaves_a_pinned_plot_exactly_where_it_is():
    terrain = flat()
    pinned = make_plot("smithy", pinned=True)
    pinned = pinned.with_placement(
        _placement_at(pinned, terrain, centre=(20, 20))
    )
    original = pinned.origin
    plots = [pinned, *[make_plot(f"house-{index}") for index in range(8)]]

    solved = by_key(solve_plan(terrain, plots))

    assert solved["smithy"].origin == original
    # And nothing else took its ground.
    for key, plot in solved.items():
        if key == "smithy":
            continue
        assert "smithy" not in collisions(
            [solved["smithy"]], key, (plot.origin[0], plot.origin[2]), plot.footprint
        )


def test_solve_plan_never_moves_a_plot_that_exists_in_the_world():
    terrain = flat()
    applied = make_plot("hall")
    applied = applied.with_placement(_placement_at(applied, terrain, centre=(30, 30)))
    applied = applied.with_status(PlotStatus.QUEUED).with_status(
        PlotStatus.GENERATING
    ).with_status(PlotStatus.PREVIEW).with_status(PlotStatus.APPLIED)
    original = applied.origin

    solved = by_key(solve_plan(terrain, [applied, *[make_plot(f"h{i}") for i in range(6)]]))

    assert solved["hall"].origin == original
    assert solved["hall"].status is PlotStatus.APPLIED


def test_solve_plan_reports_a_plot_that_cannot_fit():
    terrain = flat((16, 16))
    plots = [make_plot("cathedral", size=(40, 20, 40))]

    solved = solve_plan(terrain, plots)

    assert not solved[0].placed
    assert "larger than the surveyed region" in solved[0].rejection


def test_solve_one_touches_only_its_own_plot():
    terrain = flat()
    plots = solve_plan(terrain, [make_plot(f"house-{index}") for index in range(5)])
    before = by_key(plots)

    after = by_key(solve_one(terrain, plots, "house-2"))

    for key, plot in before.items():
        if key == "house-2":
            continue
        assert after[key].origin == plot.origin, f"{key} must not move"


def test_solve_one_drops_the_pin_because_the_solver_chose_the_spot():
    terrain = flat()
    plots = solve_plan(terrain, [make_plot("inn")])
    plots = move_plot(terrain, plots, "inn", centre=(24, 24))
    assert by_key(plots)["inn"].pinned

    after = by_key(solve_one(terrain, plots, "inn"))

    assert not after["inn"].pinned


# ------------------------------------------------------------------- moving


def test_move_plot_lands_on_the_requested_centre_exactly():
    terrain = flat()
    plots = solve_plan(terrain, [make_plot("market", size=(14, 6, 14))])

    moved = by_key(move_plot(terrain, plots, "market", centre=(30, 40)))["market"]

    # A drag is a decision, so the building goes where it was dropped and not
    # somewhere the solver liked better.
    assert moved.centre == (30, 40)
    assert moved.pinned
    assert moved.anchor == (30, 40)
    assert moved.origin[1] == 65, "the box starts on top of the surface"


def test_move_plot_uses_the_same_robust_foundation_as_the_solver():
    surface = np.full((64, 64), 64, dtype=np.int64)
    surface[30, 40] = 70
    terrain = Terrain(
        origin=(0, 0), surface=surface, water=np.zeros(surface.shape, dtype=bool)
    )
    plots = solve_plan(terrain, [make_plot("market", size=(14, 6, 14))])

    moved = by_key(move_plot(terrain, plots, "market", centre=(30, 40)))["market"]

    assert moved.ground == 64
    assert moved.origin[1] == 65
    assert moved.fit.cut_volume == 6
    assert moved.fit.fill_volume == 0


def test_move_plot_refuses_a_foundation_beyond_the_seaming_limits():
    surface = np.arange(80, dtype=np.int64)[:, None] * 2 + np.zeros(
        (80, 80), dtype=np.int64
    )
    terrain = Terrain(
        origin=(0, 0), surface=surface, water=np.zeros(surface.shape, dtype=bool)
    )
    plots = [make_plot("keep", size=(40, 10, 40))]

    with pytest.raises(PlanningError, match="more cut/fill"):
        move_plot(terrain, plots, "keep", centre=(40, 40))


def test_move_plot_refuses_a_collision_and_names_what_it_hit():
    terrain = flat()
    plots = solve_plan(terrain, [make_plot("hall"), make_plot("smithy")])
    hall = by_key(plots)["hall"]

    with pytest.raises(Collision) as failure:
        move_plot(terrain, plots, "smithy", centre=hall.centre)

    assert failure.value.keys == ["hall"]


def test_move_plot_respects_the_other_plots_clearance_not_just_its_footprint():
    terrain = flat()
    plots = solve_plan(terrain, [make_plot("hall", clearance=6)])
    hall = by_key(plots)["hall"]
    plots = [*plots, make_plot("shed", clearance=0)]

    # Just outside the footprint but well inside the six blocks of clearance
    # the hall reserved: the gap is part of the reservation, not a suggestion.
    touching = (hall.centre[0] + hall.size[0], hall.centre[1])
    with pytest.raises(Collision):
        move_plot(terrain, plots, "shed", centre=touching)


def test_move_plot_refuses_to_leave_the_surveyed_region():
    terrain = flat((64, 64))
    plots = solve_plan(terrain, [make_plot("inn")])

    with pytest.raises(PlanningError, match="leaves the surveyed region"):
        move_plot(terrain, plots, "inn", centre=(62, 62))


def test_move_plot_refuses_ground_nobody_has_looked_at():
    surface = np.full((64, 64), 64, dtype=np.int64)
    surface[40:, :] = UNKNOWN_SURFACE
    terrain = Terrain(origin=(0, 0), surface=surface, water=np.zeros((64, 64), dtype=bool))
    plots = solve_plan(terrain, [make_plot("inn")])

    # Unsurveyed is the one hard terrain gate: a build there would be designed
    # blind, because the draft prompt cannot describe what we never read.
    with pytest.raises(PlanningError, match="not surveyed"):
        move_plot(terrain, plots, "inn", centre=(50, 20))


def test_move_plot_refuses_a_building_that_already_exists_in_the_world():
    terrain = flat()
    plots = solve_plan(terrain, [make_plot("hall")])
    applied = (
        by_key(plots)["hall"]
        .with_status(PlotStatus.QUEUED)
        .with_status(PlotStatus.GENERATING)
        .with_status(PlotStatus.PREVIEW)
        .with_status(PlotStatus.APPLIED)
    )

    with pytest.raises(PlanningError, match="exists in the world"):
        move_plot(terrain, [applied], "hall", centre=(30, 30))


def test_move_plot_refuses_a_building_with_work_in_flight():
    terrain = flat()
    plots = solve_plan(terrain, [make_plot("hall")])
    queued = by_key(plots)["hall"].with_status(PlotStatus.QUEUED)

    # Moving now would generate against one box and place into another.
    with pytest.raises(PlanningError, match="cancel it before moving"):
        move_plot(terrain, [queued], "hall", centre=(30, 30))


def test_moving_an_unknown_plot_says_so():
    terrain = flat()
    with pytest.raises(PlanningError, match="no plot named"):
        move_plot(terrain, [], "ghost", centre=(1, 1))


# ------------------------------------------------------------- status rules


def test_plot_status_machine_allows_the_normal_run_and_refuses_shortcuts():
    plot = make_plot("hall")
    for target in (
        PlotStatus.QUEUED,
        PlotStatus.GENERATING,
        PlotStatus.PREVIEW,
        PlotStatus.APPLIED,
        PlotStatus.UNDONE,
    ):
        plot = plot.with_status(target)
    assert plot.status is PlotStatus.UNDONE

    with pytest.raises(TransitionError):
        check_plot_transition(PlotStatus.PLANNED, PlotStatus.APPLIED)
    with pytest.raises(TransitionError):
        check_plot_transition(PlotStatus.APPLIED, PlotStatus.GENERATING)


def test_failure_is_never_terminal():
    # The whole point of a settlement planner is retrying the one that broke.
    check_plot_transition(PlotStatus.FAILED, PlotStatus.QUEUED)
    check_plot_transition(PlotStatus.FAILED, PlotStatus.PLANNED)


def _placement_at(plot: Plot, terrain: Terrain, centre: tuple[int, int]):
    from settlement_planner.placement import Placement, TerrainFit

    footprint = plot.footprint
    origin = (centre[0] - footprint[0] // 2, centre[1] - footprint[1] // 2)
    return Placement(
        key=plot.key,
        origin=(origin[0], 65, origin[1]),
        size=plot.size,
        ground=64,
        labels=plot.labels,
        fit=TerrainFit(ground=64, lowest=64, relief=0, water_fraction=0.0),
    )
