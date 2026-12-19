"""The abstract planning stage, with no LLM and no network anywhere.

Everything below the model call is deterministic numpy over a heightmap, which
is the whole point of splitting the stage where it is split: what an LLM may
say is a schema, and what those words mean on a hillside is arithmetic. Both
halves are testable without spending anything.
"""
from __future__ import annotations

import json

import numpy as np
import pytest

from settlement_planner.composer import (
    EXAMPLE_PROGRAM,
    ComposeFailed,
    build_system_prompt,
    compose_settlement,
)
from settlement_planner.llm import LlmError, StaticLlm, extract_json_object
from settlement_planner.program import (
    MAX_PLOTS,
    ProgramError,
    slug,
    validate_program,
)
from settlement_planner.site import Occupancy, Terrain, UNKNOWN_SURFACE
from settlement_planner.site_summary import (
    FEATURES,
    SECTORS,
    SiteSummary,
    feature_score,
    sector_centre,
)
from settlement_planner.zoning import resolve_program, resolve_zones


# --------------------------------------------------------------------- ground


def river_terrain(size: int = 96) -> Terrain:
    """A river across the middle and a hill in the north-east.

    Enough shape that "by the water", "the high ground" and "the flat middle"
    are three genuinely different answers, which is what makes a resolver test
    mean anything.
    """
    surface = np.full((size, size), 64, dtype=np.int64)
    water = np.zeros((size, size), dtype=bool)
    water[:, 44:52] = True
    surface[:, 44:52] = 60
    xs, zs = np.meshgrid(np.arange(size), np.arange(size), indexing="ij")
    surface = surface + ((xs > 60) & (zs < 30)) * 14
    return Terrain(origin=(-100, 200), surface=surface, water=water)


def program(**overrides) -> dict:
    base = {
        "plots": [
            {"key": "hall", "prompt": "a hall", "size": [12, 8, 12]},
        ]
    }
    base.update(overrides)
    return base


# --------------------------------------------------------------------- schema


def test_the_schema_has_nowhere_to_write_a_coordinate():
    """The guarantee is structural, not a matter of prompt discipline."""
    with pytest.raises(ProgramError) as error:
        validate_program(
            program(
                plots=[
                    {"key": "hall", "prompt": "a hall", "size": [12, 8, 12], "origin": [10, 64, 10]}
                ]
            )
        )
    assert "unknown field" in str(error.value)
    assert "origin" in str(error.value)


def test_a_building_can_say_it_wants_no_road():
    """For the things a path cannot reach: a moored boat, an airship."""
    result = validate_program(
        program(
            plots=[
                {"key": "hall", "prompt": "a hall", "size": [12, 8, 12]},
                {
                    "key": "moored-barge",
                    "prompt": "a barge tied up at the quay",
                    "size": [8, 6, 20],
                    "connect": False,
                },
            ]
        )
    )

    assert result.plots[0].connect is True   # the default is a road
    assert result.plots[1].connect is False


def test_a_connect_that_is_not_a_boolean_is_refused():
    """A model that wrote "true" guessed at the schema instead of reading it."""
    with pytest.raises(ProgramError) as error:
        validate_program(
            program(plots=[{"key": "hall", "prompt": "p", "size": [12, 8, 12], "connect": "true"}])
        )

    assert "connect" in str(error.value)
    assert "true or false" in str(error.value)


def test_the_composer_offers_water_and_connect_to_the_model():
    """Both halves of the answer: the schema field and what it is for.

    The site table already reported per-sector water; nothing told the model it
    could build on it, so it planned around the lake and the prompts it wrote
    for the shore asked for stone plinths.
    """
    terrain = river_terrain()
    prompt = build_system_prompt(SiteSummary.of(terrain), max_plots=MAX_PLOTS)

    assert "connect" in prompt
    assert "stilt" in prompt
    assert "Water is buildable ground" in prompt


def test_identifiers_and_references_are_normalised_together():
    """A program that meant to work is not turned into a paid retry."""
    result = validate_program(
        {
            "zones": [{"id": "The Market", "feature": "flat"}],
            "plots": [
                {"key": "Market Square", "prompt": "p", "size": [12, 6, 12], "zone": "the-market"},
                {"key": "smithy", "prompt": "p", "size": [8, 6, 8], "near": ["MARKET SQUARE"]},
            ],
        }
    )
    assert result.zone_ids == ("the-market",)
    assert result.plot_keys == ("market-square", "smithy")
    assert result.plots[1].near == ("market-square",)


def test_abstract_planner_can_request_a_real_below_grade_level():
    result = validate_program(
        program(
            plots=[
                {
                    "key": "crypt",
                    "prompt": "a chapel with a crypt",
                    "size": [12, 14, 12],
                    "grade_y": 6,
                }
            ]
        )
    )
    assert result.plots[0].grade_y == 6

    with pytest.raises(ProgramError, match="grade_y"):
        validate_program(
            program(
                plots=[
                    {"key": "bad", "prompt": "p", "size": [8, 8, 8], "grade_y": 7}
                ]
            )
        )


def test_program_fixes_an_abstract_main_entrance_and_slope_materials():
    result = validate_program(
        {
            "plots": [
                {
                    "key": "hall",
                    "prompt": "a hall",
                    "size": [12, 8, 12],
                    "entrance": {"side": "east", "alignment": "right"},
                }
            ],
            "roads": {
                "slope_mode": "auto",
                "slab": "stone_brick_slab",
                "stairs": "stone_brick_stairs",
            },
        }
    )

    assert result.plots[0].entrance.side == "east"
    assert result.plots[0].entrance.alignment == "right"
    assert result.roads.slab == "minecraft:stone_brick_slab"
    assert result.roads.stairs == "minecraft:stone_brick_stairs"

    with pytest.raises(ProgramError, match="entrance.side"):
        validate_program(
            program(
                plots=[
                    {
                        "key": "bad",
                        "prompt": "p",
                        "size": [8, 8, 8],
                        "entrance": {"side": "up"},
                    }
                ]
            )
        )


def test_slug_is_the_one_normalisation_both_sides_use():
    assert slug("  Fish Market!! ") == "fish-market"
    assert slug("house_3") == "house-3"


def test_a_relation_may_name_a_building_that_already_stands():
    """The prompt offers this, so the schema must not charge a retry for it."""
    result = validate_program(
        program(
            plots=[
                {"key": "granary", "prompt": "p", "size": [10, 8, 10], "near": ["old-mill"]},
            ]
        ),
        external_keys=frozenset({"old-mill"}),
    )
    assert result.plots[0].near == ("old-mill",)

    # Without the standing building it is still a dangling reference.
    with pytest.raises(ProgramError):
        validate_program(
            program(
                plots=[{"key": "granary", "prompt": "p", "size": [10, 8, 10], "near": ["old-mill"]}]
            )
        )


def test_a_standing_building_is_something_a_new_one_is_placed_against():
    terrain = Terrain.flat((128, 128), origin=(0, 0))
    reserved = Occupancy.empty(terrain.shape)
    reserved.reserve("old-mill", (20, 20), (12, 12), margin=3)
    from settlement_planner.placement import Placement

    mill = Placement(key="old-mill", origin=(20, 65, 20), size=(12, 8, 12), ground=64)
    parsed = validate_program(
        program(
            plots=[{"key": "granary", "prompt": "p", "size": [10, 8, 10], "near": ["old-mill"]}]
        ),
        external_keys=frozenset({"old-mill"}),
    )

    result = resolve_program(terrain, parsed, occupancy=reserved, standing={"old-mill": mill})

    # It aimed at the mill rather than drifting back to the region centre, and
    # the mill is not reported as something this run placed.
    assert result.anchors["granary"] == mill.centre
    assert [p.key for p in result.placements] == ["granary"]
    assert result.notes == []


def test_a_dangling_reference_names_what_is_missing():
    with pytest.raises(ProgramError) as error:
        validate_program(
            program(
                plots=[{"key": "smithy", "prompt": "p", "size": [8, 6, 8], "near": ["market"]}]
            )
        )
    assert "plots[0].near" in str(error.value)
    assert "market" in str(error.value)


def test_an_unknown_zone_says_which_zones_exist():
    with pytest.raises(ProgramError) as error:
        validate_program(
            {
                "zones": [{"id": "harbour", "feature": "water_edge"}],
                "plots": [{"key": "inn", "prompt": "p", "size": [8, 6, 8], "zone": "market"}],
            }
        )
    assert "plots[0].zone" in str(error.value)
    assert "harbour" in str(error.value)


def test_an_anchor_cycle_is_refused_and_named():
    with pytest.raises(ProgramError) as error:
        validate_program(
            program(
                plots=[
                    {"key": "a", "prompt": "p", "size": [8, 6, 8], "near": ["b"]},
                    {"key": "b", "prompt": "p", "size": [8, 6, 8], "near": ["a"]},
                ]
            )
        )
    message = str(error.value)
    assert "cycle" in message
    assert "a -> b -> a" in message or "b -> a -> b" in message


def test_mutual_away_from_is_allowed_because_it_is_a_cost_not_an_anchor():
    result = validate_program(
        program(
            plots=[
                {"key": "a", "prompt": "p", "size": [8, 6, 8], "away_from": ["b"]},
                {"key": "b", "prompt": "p", "size": [8, 6, 8], "away_from": ["a"]},
            ]
        )
    )
    assert result.plot_keys == ("a", "b")


def test_a_zone_cycle_is_refused():
    with pytest.raises(ProgramError) as error:
        validate_program(
            {
                "zones": [
                    {"id": "a", "near": "b"},
                    {"id": "b", "near": "a"},
                ],
                "plots": [{"key": "hall", "prompt": "p", "size": [8, 6, 8]}],
            }
        )
    assert "cycle" in str(error.value)


def test_sizes_are_bounded_per_axis_and_by_volume():
    with pytest.raises(ProgramError) as error:
        validate_program(program(plots=[{"key": "a", "prompt": "p", "size": [200, 8, 8]}]))
    assert "plots[0].size[0]" in str(error.value)

    with pytest.raises(ProgramError) as error:
        validate_program(program(plots=[{"key": "a", "prompt": "p", "size": [2, 8, 8]}]))
    assert "4..64" in str(error.value)


def test_the_caller_may_cap_the_plot_count_below_the_schema():
    wishes = [
        {"key": f"house-{index}", "prompt": "p", "size": [8, 6, 8]} for index in range(6)
    ]
    with pytest.raises(ProgramError) as error:
        validate_program(program(plots=wishes), max_plots=4)
    assert "at most 4" in str(error.value)
    assert validate_program(program(plots=wishes), max_plots=MAX_PLOTS)


def test_road_blocks_get_their_namespace_and_prose_is_refused():
    result = validate_program(program(roads={"surface": "gravel", "width": 5}))
    assert result.roads.surface == "minecraft:gravel"
    assert result.roads.width == 5

    with pytest.raises(ProgramError) as error:
        validate_program(program(roads={"surface": "something cobbled and mossy"}))
    assert "roads.surface" in str(error.value)


def test_a_program_that_is_not_an_object_says_so():
    with pytest.raises(ProgramError):
        validate_program([{"key": "a"}])
    with pytest.raises(ProgramError):
        validate_program(program(plots=[]))


# ------------------------------------------------------------------ site text


def test_the_site_description_contains_no_coordinate():
    """The model is never shown an address, so it cannot learn to write one."""
    terrain = river_terrain()
    text = SiteSummary.of(terrain).text()

    # The region sits at (-100, 200); neither number, nor any world x/z, may
    # appear. Heights may -- y is not a position on the map.
    assert "-100" not in text
    assert "200" not in text
    assert all(name in text for name in SECTORS)
    assert all(name in text for name in FEATURES)


def test_the_site_description_is_deterministic():
    first = SiteSummary.of(river_terrain()).text()
    second = SiteSummary.of(river_terrain()).text()
    assert first == second


def test_an_absent_feature_is_advertised_as_absent():
    dry = Terrain.flat((64, 64))
    text = SiteSummary.of(dry).text()
    assert "water_edge" in text
    assert "NOT PRESENT" in text
    assert "water_edge" not in SiteSummary.of(dry).features_present


def test_unsurveyed_ground_never_wins_a_feature_score():
    surface = np.full((32, 32), 64, dtype=np.int64)
    surface[:16, :] = UNKNOWN_SURFACE
    terrain = Terrain(origin=(0, 0), surface=surface, water=np.zeros((32, 32), dtype=bool))

    for feature in FEATURES:
        scores = feature_score(terrain, feature)
        assert scores[:16, :].max() < 0
        assert scores[16:, :].min() >= 0


def test_sector_centres_land_in_their_own_sector():
    shape = (96, 96)
    from settlement_planner.site_summary import sector_mask

    for name in SECTORS:
        centre = sector_centre(shape, name)
        assert sector_mask(shape, name)[centre]


# -------------------------------------------------------------------- zoning


def test_a_water_zone_lands_beside_water_and_a_high_zone_on_the_hill():
    terrain = river_terrain()
    resolved = resolve_zones(
        terrain,
        validate_program(
            {
                "zones": [
                    {"id": "harbour", "feature": "water_edge"},
                    {"id": "keep", "feature": "high"},
                ],
                "plots": [{"key": "hall", "prompt": "p", "size": [8, 6, 8]}],
            }
        ).zones,
    )

    harbour = terrain.to_grid(resolved["harbour"].anchor)
    assert terrain.near_water(6)[harbour]
    assert not terrain.water[harbour]

    keep = terrain.to_grid(resolved["keep"].anchor)
    assert terrain.surface[keep] == terrain.surface.max()


def test_a_sector_puts_a_zone_in_that_third_of_the_region():
    terrain = Terrain.flat((96, 96), origin=(0, 0))
    from settlement_planner.site_summary import sector_mask

    for sector in ("nw", "se", "centre"):
        resolved = resolve_zones(
            terrain,
            validate_program(
                {
                    "zones": [{"id": "z", "feature": "any", "sector": sector}],
                    "plots": [{"key": "hall", "prompt": "p", "size": [8, 6, 8]}],
                }
            ).zones,
        )
        cell = terrain.to_grid(resolved["z"].anchor)
        assert sector_mask(terrain.shape, sector)[cell], sector


def test_a_zone_with_no_preference_does_not_end_up_in_a_corner():
    """A tie broken by row-major order is a tie broken by an implementation."""
    terrain = Terrain.flat((96, 96), origin=(0, 0))
    resolved = resolve_zones(
        terrain,
        validate_program(
            {
                "zones": [{"id": "z", "feature": "any"}],
                "plots": [{"key": "hall", "prompt": "p", "size": [8, 6, 8]}],
            }
        ).zones,
    )
    cell = terrain.to_grid(resolved["z"].anchor)
    assert 40 <= cell[0] <= 55 and 40 <= cell[1] <= 55


def test_a_harbour_in_a_dry_region_says_so_instead_of_pretending():
    terrain = Terrain.flat((64, 64), origin=(0, 0))
    result = resolve_program(
        terrain,
        validate_program(
            {
                "zones": [{"id": "harbour", "feature": "water_edge"}],
                "plots": [{"key": "loft", "prompt": "p", "size": [8, 6, 8], "zone": "harbour"}],
            }
        ),
    )
    assert result.placements
    assert any("water edge" in note for note in result.notes)


def test_between_puts_a_plot_on_the_line_between_two_others():
    terrain = Terrain.flat((128, 128), origin=(0, 0))
    result = resolve_program(
        terrain,
        validate_program(
            {
                "zones": [
                    {"id": "west", "feature": "any", "sector": "w"},
                    {"id": "east", "feature": "any", "sector": "e"},
                ],
                "plots": [
                    {"key": "a", "prompt": "p", "size": [8, 6, 8], "zone": "west", "priority": 9},
                    {"key": "b", "prompt": "p", "size": [8, 6, 8], "zone": "east", "priority": 9},
                    {"key": "mid", "prompt": "p", "size": [8, 6, 8], "between": ["a", "b"]},
                ],
            }
        ),
    )
    ends = {p.key: p.centre for p in result.placements}
    midpoint = ((ends["a"][0] + ends["b"][0]) // 2, (ends["a"][1] + ends["b"][1]) // 2)
    assert result.anchors["mid"] == midpoint
    # And it is genuinely between them, not merely aimed there.
    assert min(ends["a"][0], ends["b"][0]) < ends["mid"][0] < max(ends["a"][0], ends["b"][0])


def test_a_referenced_plot_is_always_placed_first():
    terrain = Terrain.flat((128, 128), origin=(0, 0))
    result = resolve_program(
        terrain,
        validate_program(
            program(
                plots=[
                    # Declared last on purpose: order must follow the relation,
                    # not the list.
                    {"key": "shed", "prompt": "p", "size": [8, 6, 8], "near": ["hall"]},
                    {"key": "hall", "prompt": "p", "size": [12, 8, 12]},
                ]
            )
        ),
    )
    assert result.order.index("hall") < result.order.index("shed")
    assert result.notes == []


def test_away_from_pushes_a_plot_away_without_forbidding_anything():
    terrain = Terrain.flat((128, 128), origin=(0, 0))

    def distance(away: bool) -> float:
        plots = [
            {"key": "tannery", "prompt": "p", "size": [10, 6, 10], "priority": 9},
            {"key": "inn", "prompt": "p", "size": [10, 6, 10]},
        ]
        if away:
            plots[1]["away_from"] = ["tannery"]
        result = resolve_program(terrain, validate_program(program(plots=plots)))
        centres = {p.key: p.centre for p in result.placements}
        return float(
            np.hypot(
                centres["inn"][0] - centres["tannery"][0],
                centres["inn"][1] - centres["tannery"][1],
            )
        )

    assert distance(away=True) > distance(away=False)


def test_away_from_is_carried_so_a_later_solve_still_honours_it():
    terrain = Terrain.flat((128, 128), origin=(0, 0))
    result = resolve_program(
        terrain,
        validate_program(
            program(
                plots=[
                    {"key": "tannery", "prompt": "p", "size": [10, 6, 10], "priority": 9},
                    {"key": "inn", "prompt": "p", "size": [10, 6, 10], "away_from": ["tannery"]},
                ]
            )
        ),
    )
    tannery = result.placement("tannery")
    assert result.avoided["inn"] == (tannery.centre,)


def test_resolution_is_reproducible_from_the_program_alone():
    terrain = river_terrain()
    parsed = validate_program(EXAMPLE_PROGRAM)
    first = resolve_program(terrain, parsed)
    second = resolve_program(terrain, parsed)
    assert [p.origin for p in first.placements] == [p.origin for p in second.placements]
    assert first.order == second.order


def test_an_existing_settlement_is_not_disturbed_by_a_second_composition():
    """Composing again extends a town; it does not propose a second one."""
    terrain = Terrain.flat((128, 128), origin=(0, 0))
    reserved = Occupancy.empty(terrain.shape)
    reserved.reserve("standing", (60, 60), (12, 12), margin=3)

    result = resolve_program(
        terrain,
        validate_program(
            program(plots=[{"key": "new", "prompt": "p", "size": [10, 6, 10]}])
        ),
        occupancy=reserved,
    )
    placed = result.placements[0]
    low_x, low_z = placed.origin[0], placed.origin[2]
    # No overlap with the reserved footprint plus its margin.
    assert low_x + 10 <= 57 or low_x >= 75 or low_z + 10 <= 57 or low_z >= 75


def test_a_plot_larger_than_the_region_is_reported_not_dropped():
    terrain = Terrain.flat((16, 16), origin=(0, 0))
    result = resolve_program(
        terrain,
        validate_program(program(plots=[{"key": "keep", "prompt": "p", "size": [64, 20, 64]}])),
    )
    assert not result.placements
    assert result.rejected[0].key == "keep"
    assert "larger than" in result.rejected[0].reason


# ------------------------------------------------------------------- composer


def test_a_road_style_that_says_nothing_about_lamps_is_lit():
    """ct46: the castle town of 2026-12-02 had no lamp on any street; nobody had asked for none."""
    from settlement_planner.program import validate_road_style

    for silent in (None, {}, {"surface": "minecraft:cobblestone", "width": 3}):
        style = validate_road_style(silent)
        assert (style.lamp, style.lamp_spacing) == ("minecraft:lantern", 10), silent
    # What is said holds: no lamps is the plan's to say, either way.
    assert validate_road_style({"lamp_spacing": 0}).lamp == ""
    assert validate_road_style({"lamp_spacing": 0}).lamp_spacing == 0
    assert validate_road_style({"lamp": ""}).lamp_spacing == 0
    assert validate_road_style({"lamp": "", "lamp_spacing": 0}).lamp == ""
    # One of the two said: the other follows it (a lamp named with no spacing stood nowhere before).
    torch = validate_road_style({"lamp": "minecraft:torch"})
    assert (torch.lamp, torch.lamp_spacing) == ("minecraft:torch", 10)
    wide = validate_road_style({"lamp_spacing": 16})
    assert (wide.lamp, wide.lamp_spacing) == ("minecraft:lantern", 16)
    # ct52 (town6-s7): a lamp named with a spacing of 0 is a lamp wanted: every 10, not none.
    named = validate_road_style({"surface": "minecraft:cobblestone", "edge": "", "width": 3, "lamp": "minecraft:lantern", "lamp_spacing": 0})
    assert (named.lamp, named.lamp_spacing) == ("minecraft:lantern", 10)
    # The form of the planner's page sends both fields, empty for none: unchanged.
    form = validate_road_style({"surface": "auto", "edge": "", "width": 3, "lamp": "", "lamp_spacing": 0})
    assert (form.lamp, form.lamp_spacing) == ("", 0)


def test_on_the_planners_page_a_spacing_set_to_0_is_still_no_lamps():
    """ct52: the page sends both lamp fields; the hand's 0 must not be read as the model's slip."""
    from settlement_planner.program import RoadStyle
    from settlement_planner.service.helpers import _merged_road_style
    from settlement_planner.service.schemas import RoadStyleInput

    lit = RoadStyle(surface="minecraft:gravel", edge="", width=3, lamp="minecraft:lantern", lamp_spacing=10)
    # The spacing typed to 0, the lamp still in its field: none.
    off = _merged_road_style(lit, RoadStyleInput(lamp="minecraft:lantern", lamp_spacing=0))
    assert (off.lamp, off.lamp_spacing) == ("", 0)
    # Another field saved on a road that has none: stays none.
    wider = _merged_road_style(off, RoadStyleInput(width=5, lamp="", lamp_spacing=0))
    assert (wider.width, wider.lamp, wider.lamp_spacing) == (5, "", 0)
    # A lamp typed where there was none, the spacing left at 0: lit every 10.
    on = _merged_road_style(off, RoadStyleInput(lamp="minecraft:torch", lamp_spacing=0))
    assert (on.lamp, on.lamp_spacing) == ("minecraft:torch", 10)
    # A spacing typed: as typed.
    near = _merged_road_style(lit, RoadStyleInput(lamp="minecraft:lantern", lamp_spacing=4))
    assert (near.lamp, near.lamp_spacing) == ("minecraft:lantern", 4)


def test_the_prompts_example_is_itself_a_valid_program():
    """An example that does not parse teaches the wrong schema."""
    parsed = validate_program(EXAMPLE_PROGRAM)
    assert len(parsed.plots) >= 3
    # And it must actually exercise the vocabulary it is meant to demonstrate.
    assert any(plot.zone for plot in parsed.plots)
    assert any(plot.near for plot in parsed.plots)
    assert any(plot.away_from for plot in parsed.plots)
    assert any(plot.between for plot in parsed.plots)
    assert any(zone.near for zone in parsed.zones)
    assert parsed.roads.lamp_spacing > 0


def test_the_system_prompt_documents_every_field_the_schema_accepts():
    text = build_system_prompt(SiteSummary.of(river_terrain()))
    for name in SECTORS + FEATURES:
        assert name in text, name
    for field in ("zone", "near", "away_from", "between", "priority", "clearance", "labels"):
        assert field in text, field
    # The example is printed as real JSON, so what it teaches can be checked.
    assert json.dumps(EXAMPLE_PROGRAM, indent=2) in text


def test_the_system_prompt_says_a_plot_prompt_must_stand_alone():
    """The build stage never sees this program, so a prompt referring to it lies."""
    text = build_system_prompt(SiteSummary.of(river_terrain()))
    assert "STAND ALONE" in text
    assert "never sees this program" in text


# The agent repository's round znote1: a zone's free note is offered no more and,
# written all the same, costs no repair.

LONG_NOTE = (
    "The working waterfront where boats are hauled out, nets are mended and the catch is landed every "
    "morning; it sits on the sheltered side of the bay so the jetties are out of the swell, and the smokehouse "
    "and the net lofts stand behind it on firmer ground, upwind of the homes."
)


def test_a_zone_note_of_any_length_is_let_through_and_dropped():
    """On 2026-12-15 ten compositions in a row were asked twice for a note of 228 to 378 characters."""
    assert len(LONG_NOTE) > 200
    result = validate_program(
        program(
            zones=[
                {"id": "harbour", "feature": "water_edge", "note": LONG_NOTE},
                {"id": "market", "feature": "flat", "note": {"why": "a note that is no string"}},
                {"id": "edge", "feature": "any", "note": ""},
            ]
        )
    )

    assert [zone.id for zone in result.zones] == ["harbour", "market", "edge"]
    assert not any(hasattr(zone, "note") for zone in result.zones)


def test_another_unknown_zone_field_is_still_refused():
    """Only the note is tolerated: a field the schema never had is the model guessing."""
    with pytest.raises(ProgramError) as error:
        validate_program(program(zones=[{"id": "harbour", "feature": "water_edge", "purpose": "fishing"}]))

    assert "purpose" in str(error.value)


def test_the_schema_and_its_example_offer_no_zone_note():
    text = build_system_prompt(SiteSummary.of(river_terrain()), max_plots=MAX_PLOTS)
    zones = text[text.index("zones   (list"):text.index("plots   (list")]

    assert "note" not in zones
    assert all("note" not in zone for zone in EXAMPLE_PROGRAM["zones"])
    assert '"note"' not in text


def test_a_reply_with_a_long_zone_note_is_valid_at_the_first_answer():
    """The answer is kept as the model gave it, its note too; the program has none."""
    reply = json.loads(json.dumps(EXAMPLE_PROGRAM))
    reply["zones"][0]["note"] = LONG_NOTE
    llm = StaticLlm([reply])

    composition = compose_settlement(llm, river_terrain(), "a fishing village")

    assert llm.calls == 1
    assert composition.repaired is False
    assert composition.raw["zones"][0]["note"] == LONG_NOTE


def test_composing_returns_a_program_and_what_it_cost():
    composition = compose_settlement(
        StaticLlm([EXAMPLE_PROGRAM]), river_terrain(), "a fishing village"
    )
    assert composition.program.plot_keys
    assert composition.attempts == 1
    assert composition.repaired is False
    # StaticLlm spends nothing and says so; absence of spend has to be
    # distinguishable from unreported spend.
    assert composition.total_tokens == 0


def test_one_repair_retry_gets_the_rejected_reply_and_the_reason():
    broken = {"plots": [{"key": "a", "prompt": "p", "size": [2, 2, 2]}]}
    llm = StaticLlm([broken, EXAMPLE_PROGRAM])

    composition = compose_settlement(llm, river_terrain(), "a village")

    assert llm.calls == 2
    assert composition.repaired is True
    assert "size" in composition.repair_reason


def test_a_second_failure_still_reports_what_the_attempts_cost():
    """The tokens are gone whether or not the answer was usable."""
    broken = {"plots": [{"key": "a", "prompt": "p", "size": [2, 2, 2]}]}
    with pytest.raises(ComposeFailed) as error:
        compose_settlement(StaticLlm([broken]), river_terrain(), "a village")

    assert error.value.attempts == 2
    assert "after one repair" in str(error.value)


def test_prose_around_the_json_is_tolerated():
    text = "Here you go:\n```json\n" + json.dumps(EXAMPLE_PROGRAM) + "\n```\nHope that helps."
    assert extract_json_object(text)["style"] == EXAMPLE_PROGRAM["style"]


def test_a_reply_that_is_not_json_is_a_parse_error_not_a_crash():
    with pytest.raises(LlmError):
        extract_json_object("I cannot plan a settlement without more detail.")


def test_the_provider_never_puts_its_key_in_a_repr():
    from settlement_planner.llm import AnthropicLlm, OpenAiLlm

    for client in (
        OpenAiLlm(api_key="sk-secret-value", model="m"),
        AnthropicLlm(api_key="sk-secret-value", model="m"),
    ):
        assert "sk-secret-value" not in repr(client)


def test_already_standing_buildings_are_named_to_the_model_as_fixed():
    text = build_system_prompt(
        SiteSummary.of(river_terrain()), existing_keys=("old-mill", "chapel")
    )
    assert "ALREADY STANDING" in text
    assert "old-mill" in text and "chapel" in text


def test_the_composer_is_told_the_materials_level_only_when_it_restricts_something():
    """The composer writes the buildings' prompts; a prompt asking for coral
    leaves the drafter to choose between the request and the rule."""
    summary = SiteSummary.of(river_terrain())
    free = build_system_prompt(summary)
    survival = build_system_prompt(summary, materials="survival")
    assert build_system_prompt(summary, materials="any") == free
    assert "MATERIALS" not in free
    assert "11. MATERIALS" in survival and "silk touch" in survival


def test_the_composer_has_no_ceiling_of_its_own_and_plans_all_buildings_where_the_ground_follows() -> None:
    """w14: a town of a thousand buildings is its owner's to ask for."""
    from settlement_planner.composer import _room_directive

    assert MAX_PLOTS >= 1_000_000
    fixed = _room_directive(3, MAX_PLOTS, False)
    assert "room here for roughly 3 ordinary buildings" in fixed
    assert "at most" not in fixed, "no ceiling named where there is none"
    assert "at most 5" in _room_directive(3, 5, False), "a caller's own ceiling is said"
    follows = _room_directive(3, 5, True)
    assert "Plan every building the description asks for" in follows
    assert "roughly 3" not in follows, "what the first guess of an area holds is not the composer's limit"
    assert "You may use at most 5." in follows
    many = validate_program(
        {"plots": [{"key": f"hut-{i}", "prompt": "a hut", "size": [5, 5, 5]} for i in range(300)]},
        max_plots=MAX_PLOTS,
    )
    assert len(many.plots) == 300


def test_a_repaired_program_may_point_at_a_building_that_stands_as_the_first_may():
    """ct1: the repair retry forgot the standing buildings and refused what the prompt offers."""
    from settlement_planner.composer import compose_settlement

    new = {"key": "warehouse", "prompt": "A warehouse of spruce planks on a cobblestone footing, by the old mill.", "size": [10, 8, 12], "near": ["old-mill"]}
    wrong = {"plots": [{**new, "size": [10, 8]}]}
    llm = StaticLlm([wrong, {"plots": [new]}])
    composition = compose_settlement(llm, river_terrain(), "a warehouse by the old mill", existing_keys=("old-mill",))
    assert composition.repaired and llm.calls == 2
    assert composition.program.plots[0].near == ("old-mill",)
