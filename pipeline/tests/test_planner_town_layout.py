"""The town call's validation and the districts' layout (ct1): pure, no model, no world."""
from __future__ import annotations

import copy

import pytest

from settlement_planner.llm import StaticLlm
from settlement_planner.program import ProgramError
from settlement_planner.town import (
    EXAMPLE_TOWN,
    TownFailed,
    build_town_system_prompt,
    compose_town,
    district_prompt,
    validate_town,
)
from settlement_planner.town_layout import (
    CLAIMED,
    FIXED,
    MIN_GATE,
    SKETCHED,
    Gate,
    Rect,
    Slot,
    bounds,
    holds,
    keeps_neighbours,
    lay_out,
    make_gates,
    next_side,
    resize,
    shared_edge,
    side_for_count,
    side_for_sizes,
)


# ------------------------------------------------------------------ the town call


def test_the_example_the_model_is_shown_is_a_valid_town():
    town = validate_town(EXAMPLE_TOWN, buildings=48)
    assert [d.key for d in town.districts] == ["market", "harbour", "craft"]
    assert town.buildings == 48 and town.main_road.width == 5
    assert town.districts[0].near is None and town.districts[1].side == "south"
    # And it is in the prompt as it is validated here.
    assert '"key": "harbour"' in build_town_system_prompt(buildings=48)


def change(**fields) -> dict:
    raw = copy.deepcopy(EXAMPLE_TOWN)
    for path, value in fields.items():
        target = raw
        *parents, last = path.split("__")
        for step in parents:
            target = target[int(step)] if step.isdigit() else target[step]
        if value is ...:
            del target[int(last) if last.isdigit() else last]
        else:
            target[int(last) if last.isdigit() else last] = value
    return raw


@pytest.mark.parametrize(
    "raw, says",
    [
        (change(districts__1__buildings=60), "2..40 buildings in one district"),
        (change(districts__1__near="docks"), "'docks' is not a district listed before"),
        (change(districts__1__side="up"), "one of north, east, south, west"),
        (change(districts__0__near="harbour"), "the first district is the town's heart"),
        (change(districts__2__key="harbour"), "'harbour' is used twice"),
        (change(districts__1__character="Boats."), "what stands in this district"),
        (change(style=""), "style"),
        (change(districts__1__x=4), "unknown field(s) x"),
        (change(main_road__surface="a nice stone"), "main_road.surface"),
    ],
)
def test_a_town_that_is_wrong_is_refused_with_the_place_and_the_reason(raw, says):
    with pytest.raises(ProgramError) as refused:
        validate_town(raw)
    assert says in str(refused.value)


def test_the_districts_numbers_have_to_come_to_what_was_asked_for():
    assert validate_town(EXAMPLE_TOWN, buildings=50).buildings == 48  # within a tenth
    with pytest.raises(ProgramError) as refused:
        validate_town(EXAMPLE_TOWN, buildings=160)
    assert "come to 48, the town was asked for 160" in str(refused.value)


def test_a_wrong_town_is_asked_for_once_more_with_what_was_wrong():
    wrong = change(districts__1__buildings=60)
    llm = StaticLlm([wrong, EXAMPLE_TOWN])
    composition = compose_town(llm, "a harbour town", buildings=48)
    assert composition.repaired and "2..40 buildings" in composition.repair_reason
    assert llm.calls == 2
    with pytest.raises(TownFailed) as failed:
        compose_town(StaticLlm([wrong]), "a harbour town", buildings=48)
    assert failed.value.attempts == 2


def test_the_town_calls_prompt_stays_small():
    # The town call is the cheap one: a prompt of this size, an answer of 150 tokens a district.
    # (1,500 until ct19 to ct22 gave it three more things to decide: a wall, the density, a
    # district's proportion. About 1,510 now.)
    assert len(build_town_system_prompt(buildings=1000)) / 4 < 1_600


def test_a_districts_composition_is_asked_in_the_towns_words():
    town = validate_town(EXAMPLE_TOWN)
    prompt = district_prompt(town, "harbour", town_name="Saltmere", gates={"north": "Market quarter"})
    assert "Harbour, a district of the town Saltmere: 18 buildings." in prompt
    assert "Weathered spruce and cobblestone" in prompt  # the town's style, in every district
    assert "net lofts" in prompt  # its own character
    assert "main street enters in the middle of the north edge, from Market quarter" in prompt
    assert "Craft quarter" in prompt and "plan only this district's own buildings" in prompt


# ------------------------------------------------------------------------ sizes


def test_the_sizes_are_the_agents_own():
    # src/build/packageTools.ts: squareFor(5) is 47; five 9 by 9 houses need 44.
    assert side_for_count(5) == 47 and side_for_count(40) == 133 and side_for_count(1) == 21
    assert side_for_sizes([[9, 7, 9]] * 5) == 39
    assert next_side(47, 60, 2, 0) == 64  # something unplaced: larger
    assert next_side(100, 40, 0, 0) == 44  # far too wide, the first time: down to what they need
    assert next_side(100, 40, 0, 1) is None and next_side(47, 44, 0, 0) is None


# ----------------------------------------------------------------------- layout


def town(*sides: int) -> list[Slot]:
    """A heart and districts against it: south, east, north, west, then more against the second."""
    where = ["south", "east", "north", "west"]
    slots = [Slot("d0", sides[0])]
    for index, side in enumerate(sides[1:], start=1):
        if index <= 4:
            slots.append(Slot(f"d{index}", side, near="d0", side=where[index - 1]))
        else:
            slots.append(Slot(f"d{index}", side, near="d1", side="east"))
    return slots


def overlapping(slots: list[Slot]) -> list[tuple[str, str]]:
    return [(a.key, b.key) for i, a in enumerate(slots) for b in slots[i + 1 :] if a.rect.overlaps(b.rect)]


def test_the_heart_lies_on_the_towns_place_and_the_others_against_it():
    slots = town(100, 80, 80, 80, 80)
    assert lay_out(slots, (1000, -500)) == []
    assert slots[0].rect == Rect(950, -550, 100, 100)
    assert overlapping(slots) == []
    assert [shared_edge(slots[0].rect, s.rect)[0] for s in slots[1:]] == ["south", "east", "north", "west"]


def test_districts_wider_than_the_heart_lie_round_it_as_a_pinwheel():
    """Centred, each would hang over both corners and the fourth would find no room."""
    slots = town(60, 130, 130, 130, 130)
    assert lay_out(slots, (0, 0)) == []
    assert overlapping(slots) == []
    assert all(shared_edge(slots[0].rect, s.rect) is not None for s in slots[1:])


def test_a_district_with_no_room_on_its_side_takes_the_next_side_round():
    slots = [Slot("a", 50), Slot("b", 50, "a", "east"), Slot("c", 50, "a", "east")]
    lay_out(slots, (0, 0))
    assert overlapping(slots) == []
    assert shared_edge(slots[0].rect, slots[1].rect)[0] == "east"
    assert shared_edge(slots[0].rect, slots[2].rect)[0] == "south"


def test_a_gate_is_two_cells_that_touch_across_the_shared_edge():
    slots = town(100, 80)
    lay_out(slots, (0, 0))
    slots[0].state = FIXED
    assert make_gates(slots, "d0") == []
    mine, theirs = slots[0].gate_to("d1"), slots[1].gate_to("d0")
    assert mine.side == "south" and theirs.side == "north"
    assert holds(slots[0].rect, mine) and holds(slots[1].rect, theirs)
    assert theirs.cell == (mine.cell[0], mine.cell[1] + 1)
    assert mine.mirror("d0") == theirs


def test_a_gate_moves_along_the_edge_to_ground_that_is_usable():
    slots = town(100, 80)
    lay_out(slots, (0, 0))
    wet = {(x, 49) for x in range(-20, 21)}  # the middle of the heart's south edge is water
    make_gates(slots, "d0", usable=lambda cell: cell not in wet)
    gate = slots[0].gate_to("d1")
    assert gate.cell[1] == 49 and abs(gate.cell[0]) == 21
    # No usable ground on the edge at all: no gate, and a note that says so.
    dry = town(100, 80)
    lay_out(dry, (0, 0))
    notes = make_gates(dry, "d0", usable=lambda cell: False)
    assert dry[0].gates == [] and "no gate between them" in notes[0]


def test_two_districts_that_only_touch_at_a_corner_get_no_gate():
    a, b = Slot("a", 50, rect=Rect(0, 0, 50, 50), state=FIXED), Slot("b", 50, rect=Rect(50, 46, 50, 50))
    assert shared_edge(a.rect, b.rect) == ("east", 46, 49)  # four cells: under MIN_GATE
    assert MIN_GATE > 4 and make_gates([a, b], "a") == [] and a.gates == []


def test_a_sketched_district_is_laid_out_again_with_its_gate_on_its_edge():
    slots = town(100, 80, 80)
    lay_out(slots, (0, 0))
    before = slots[1].rect
    # The heart is planned and needs more room: it grows, and the sketched ones move with it.
    slots[0].state = CLAIMED
    grown = resize(slots, "d0", 140)
    assert grown == Rect(-70, -70, 140, 140)
    slots[0].rect = grown
    lay_out(slots, (0, 0))
    slots[0].state = FIXED
    make_gates(slots, "d0")
    assert slots[1].rect != before and overlapping(slots) == []
    # Whatever is laid out afterwards keeps the gate the heart set.
    slots[1].side_length = 120
    assert lay_out(slots, (0, 0)) == []
    assert holds(slots[1].rect, slots[1].gate_to("d0")) and overlapping(slots) == []


def test_a_claimed_district_grows_away_from_what_is_fixed_and_keeps_its_gates():
    slots = town(100, 80, 80)
    lay_out(slots, (0, 0))
    slots[0].state = FIXED
    make_gates(slots, "d0")
    slots[1].state = CLAIMED
    grown = resize(slots, "d1", 130)
    assert grown is not None and not grown.overlaps(slots[0].rect)
    assert holds(grown, slots[1].gate_to("d0"))
    # It may cover a sketched district (that one is laid out again), never a fixed one.
    slots[1].rect = grown
    lay_out(slots, (0, 0))
    assert overlapping(slots) == []
    boxed = [
        Slot("a", 50, rect=Rect(0, 0, 50, 50), state=FIXED),
        Slot("b", 50, near="a", side="east", rect=Rect(50, 0, 50, 50), state=CLAIMED, gates=[Gate("a", "west", (50, 25))]),
        Slot("c", 50, rect=Rect(100, -50, 50, 150), state=FIXED),
        Slot("d", 50, rect=Rect(50, -50, 50, 50), state=FIXED),
        Slot("e", 50, rect=Rect(50, 50, 50, 50), state=FIXED),
    ]
    assert resize(boxed, "b", 80) is None  # fixed neighbours on every side: it cannot grow


def test_a_gate_set_by_a_fixed_neighbour_is_the_other_districts_gate_too():
    slots = town(100, 80)
    lay_out(slots, (0, 0))
    slots[0].state = FIXED
    make_gates(slots, "d0")
    # The second district is planned later: its end is the cell across, not a new gate.
    slots[1].state = FIXED
    assert make_gates(slots, "d1") == []
    assert slots[1].gate_to("d0").cell == slots[0].gate_to("d1").mirror("d0").cell
    assert len(slots[0].gates) == 1 and len(slots[1].gates) == 1


def test_a_district_that_comes_to_lie_against_a_fixed_one_without_a_gate_says_so():
    a = Slot("a", 50, rect=Rect(0, 0, 50, 50), state=FIXED)
    b = Slot("b", 50, rect=Rect(50, 0, 50, 50), state=CLAIMED)
    notes = make_gates([a, b], "b")
    assert b.gates == [] and a.gates == []
    assert "a is planned already and has no street towards b" in notes[0]


def test_the_towns_ground_is_what_its_districts_cover():
    slots = town(100, 80, 80, 80, 80)
    lay_out(slots, (0, 0))
    area = bounds(slots)
    assert all(area.contains((s.rect.x, s.rect.z)) and area.contains((s.rect.x1 - 1, s.rect.z1 - 1)) for s in slots)
    assert area.w >= 260 and area.d >= 260


def test_twenty_five_districts_of_forty_find_their_places():
    """A thousand buildings: the layout holds at the size the owner asked about."""
    slots = [Slot("d0", side_for_count(40))]
    where = ["south", "east", "north", "west"]
    for index in range(1, 25):
        slots.append(Slot(f"d{index}", side_for_count(40), near=f"d{(index - 1) // 4}", side=where[index % 4]))
    lay_out(slots, (0, 0))
    assert overlapping(slots) == []
    assert all(s.rect is not None for s in slots)
    area = bounds(slots)
    assert area.w * area.d >= 25 * 133 * 133


def test_a_heart_set_anew_stays_against_the_district_that_was_laid_against_it():
    """ct51, the run town5-s7 (2026-12-03): the heart was tried on 41 by 41 and taken on 37 by 37 about its
    middle, after the district west of it had been laid against its 41: two columns between them, no
    shared edge, no gate, and each district a town of its own inside its own wall."""
    heart = Slot("castle", 41, rect=Rect(386, -1077, 41, 41), state=CLAIMED)
    west = Slot("crafts", 41, near="castle", side="west", rect=Rect(345, -1090, 41, 41), state=CLAIMED)
    assert shared_edge(heart.rect, west.rect) == ("west", -1077, -1050)
    # As it was: about its middle, Rect(388, -1075, 37, 37), two columns from its neighbour.
    smaller = resize([heart, west], "castle", 37)
    assert smaller is not None and (smaller.w, smaller.d) == (37, 37)
    assert smaller.x == 386 and shared_edge(smaller, west.rect) is not None, smaller
    assert not smaller.overlaps(west.rect)
    # Larger, it grows away from the neighbour and stays against it.
    larger = resize([heart, west], "castle", 49)
    assert larger is not None and larger.x == 386 and not larger.overlaps(west.rect)
    # A neighbour that is only sketched does not hold it: it is laid out again round the heart.
    west.state = SKETCHED
    assert resize([heart, west], "castle", 37) == Rect(388, -1075, 37, 37)
    # With a neighbour on either side, each kept where one rectangle can keep both.
    west.state = CLAIMED
    east = Slot("market", 41, near="castle", side="east", rect=Rect(427, -1077, 41, 41), state=FIXED)
    both = resize([heart, west, east], "castle", 37)
    assert both is not None and not both.overlaps(west.rect) and not both.overlaps(east.rect)
    # Narrower than the room between them it cannot lie against both: it takes a ground all the same.
    assert shared_edge(both, west.rect) is not None or shared_edge(both, east.rect) is not None
    # A try made before the neighbour was laid against the ground is not taken when it would stand off from it.
    assert not keeps_neighbours([heart, west], "castle", Rect(388, -1075, 37, 37))
    assert keeps_neighbours([heart, west], "castle", Rect(386, -1073, 37, 37))
    west.state = SKETCHED
    assert keeps_neighbours([heart, west], "castle", Rect(388, -1075, 37, 37))
