"""Model-free draft DSL, state and provider tests."""
from __future__ import annotations

from pathlib import Path

import pytest

np = pytest.importorskip("numpy")

from building_inference.draft.block_states import (
    format_block_state,
    parse_block_state,
)
from building_inference.draft.dsl import DraftValidationError, validate_draft
from building_inference.draft.interpreter import RasterizedDraft, rasterize
from building_inference.draft.prompt_builder import build_system_prompt
from building_inference.draft.state_resolver import resolve_states
from building_inference.draft.provider import StaticDraftProvider
from building_inference.draft.service import generate_draft
from building_inference.draft.settings import DraftBackendSettings


ROLES = {
    "wall": "minecraft:stone_bricks",
    "roof": "minecraft:oak_stairs",
    "fitting": "minecraft:white_bed",
}


def _draft(ops, size=(6, 6, 6), roles=ROLES):
    return {"name": "test", "size": list(size), "palette_roles": roles, "ops": ops}


def test_hollow_box_and_later_place_compose_in_order() -> None:
    parsed = validate_draft(
        _draft(
            [
                {
                    "type": "hollow_box",
                    "min": [0, 0, 0],
                    "max": [4, 4, 4],
                    "block": "wall",
                },
                {
                    "type": "place",
                    "cells": [{"pos": [2, 1, 2], "block": "fitting"}],
                },
            ],
            size=(5, 5, 5),
        ),
        (5, 5, 5),
    )
    result = rasterize(parsed, seed=7)

    assert result.blocks[0, 2, 2] == "minecraft:stone_bricks"
    assert result.blocks[1, 1, 1] == "minecraft:air"
    assert result.blocks[2, 1, 2] == "minecraft:white_bed"
    assert result.written.all()


def test_slopes_require_an_explicit_stairs_id_and_never_substitute() -> None:
    plain = validate_draft(
        _draft(
            [
                {
                    "type": "roof_gable",
                    "min": [0, 1, 0],
                    "max": [4, 3, 4],
                    "block": "wall",
                    "axis": "x",
                }
            ],
            size=(5, 5, 5),
        ),
        (5, 5, 5),
    )
    stair = validate_draft(
        _draft(
            [
                {
                    "type": "roof_gable",
                    "min": [0, 1, 0],
                    "max": [4, 3, 4],
                    "block": "roof",
                    "axis": "x",
                }
            ],
            size=(5, 5, 5),
        ),
        (5, 5, 5),
    )

    plain_result = rasterize(plain, seed=1)
    stair_result = rasterize(stair, seed=1)
    assert set(plain_result.blocks.ravel()) <= {"minecraft:air", "minecraft:stone_bricks"}
    assert "minecraft:oak_stairs" in set(stair_result.blocks.ravel())
    assert any(
        any(item.startswith("facing=") for item in state)
        for state in stair_result.states.ravel()
        if state
    )


def test_arbitrary_real_states_round_trip_without_a_state_vocabulary() -> None:
    entry = "minecraft:white_bed[facing=south,part=head,occupied=false]"
    block, states = parse_block_state(entry)

    assert block == "minecraft:white_bed"
    assert "part=head" in states
    assert "occupied=false" in states
    assert format_block_state(block, states) == entry


def test_palette_roles_require_real_namespaced_resource_ids() -> None:
    with pytest.raises(DraftValidationError, match="namespaced Minecraft block id"):
        validate_draft(
            _draft(
                [{"type": "fill_box", "min": [0, 0, 0], "max": [1, 1, 1], "block": "wall"}],
                size=(2, 2, 2),
                roles={"wall": "invented block", "roof": "minecraft:stone", "fit": "minecraft:torch"},
            ),
            (2, 2, 2),
        )


def test_a_placed_stair_must_say_which_way_it_faces() -> None:
    """The one orientation a finished volume cannot recover.

    A roof slope and a flight of steps have neighbours that say which way they
    run. A single decorative stair -- a chair, a counter, a step under a
    window -- stands free and touches nothing, so an unstated facing decodes
    as vanilla's `facing=north` and a whole interior of furniture ends up
    pointing the same way. Asked for rather than guessed, because the drafter
    is the only stage that knows what the stair is for.
    """
    with pytest.raises(DraftValidationError, match="needs an explicit"):
        validate_draft(
            _draft(
                [{"type": "place", "cells": [{"pos": [2, 1, 2], "block": "roof"}]}],
                size=(5, 5, 5),
            ),
            (5, 5, 5),
        )


def test_a_placed_stair_keeps_the_facing_and_half_it_was_given() -> None:
    parsed = validate_draft(
        _draft(
            [
                {
                    "type": "place",
                    "cells": [
                        {
                            "pos": [2, 1, 2],
                            "block": "roof",
                            "states": {"facing": "west", "half": "top"},
                        },
                        {
                            "pos": [3, 1, 2],
                            "block": "roof",
                            "states": {"facing": "east", "half": "top"},
                        },
                    ],
                }
            ],
            size=(5, 5, 5),
        ),
        (5, 5, 5),
    )
    result = rasterize(parsed, seed=1)

    # A two-block table: the two halves look away from each other.
    assert set(result.states[2, 1, 2]) == {"facing=west", "half=top"}
    assert set(result.states[3, 1, 2]) == {"facing=east", "half=top"}


def test_a_stair_facing_that_is_not_a_direction_is_refused() -> None:
    """Dropped silently by the world, and back to the default it replaced."""
    with pytest.raises(DraftValidationError, match="not a direction"):
        validate_draft(
            _draft(
                [
                    {
                        "type": "place",
                        "cells": [
                            {"pos": [2, 1, 2], "block": "roof", "states": {"facing": "up"}}
                        ],
                    }
                ],
                size=(5, 5, 5),
            ),
            (5, 5, 5),
        )


def test_attach_refuses_a_stairs_role() -> None:
    """`attach` writes one cell repeatedly and carries no per-cell state."""
    with pytest.raises(DraftValidationError, match="is a stair"):
        validate_draft(
            _draft(
                [
                    {"type": "fill_box", "min": [0, 0, 0], "max": [4, 0, 4], "block": "wall"},
                    {
                        "type": "attach",
                        "min": [0, 1, 0],
                        "max": [4, 1, 4],
                        "block": "roof",
                        "surface": "floor",
                        "spacing": 2,
                    },
                ],
                size=(5, 5, 5),
            ),
            (5, 5, 5),
        )


def _synthetic(size: tuple[int, int, int]) -> tuple[np.ndarray, np.ndarray]:
    blocks = np.full(size, "minecraft:air", dtype=object)
    states = np.empty(size, dtype=object)
    for index in np.ndindex(size):
        states[index] = ()
    return blocks, states


def test_a_free_standing_stair_backs_onto_its_only_solid_neighbour() -> None:
    """The safety net under the DSL rule, for stairs that arrive without one.

    A bulk op, a cell salvaged after a failed repair retry or a draft cached
    before the rule can still produce a stair with no facing. Vanilla answers
    north for every one of them; the neighbourhood answers for the ones whose
    back is unambiguous.
    """
    blocks, states = _synthetic((5, 3, 5))
    blocks[2, 1, 1] = "minecraft:stone_bricks"
    blocks[2, 1, 2] = "minecraft:oak_stairs"

    resolved, report = resolve_states(RasterizedDraft(blocks=blocks, states=states))

    assert "facing=north" in resolved.states[2, 1, 2]
    assert report.resolved["facing on a free-standing stair"] == 1


def test_a_stair_with_walls_on_two_sides_keeps_the_default_it_came_with() -> None:
    """Two backs is no back. Guessing would point furniture into the room."""
    blocks, states = _synthetic((5, 3, 5))
    blocks[2, 1, 1] = "minecraft:stone_bricks"
    blocks[1, 1, 2] = "minecraft:stone_bricks"
    blocks[2, 1, 2] = "minecraft:oak_stairs"

    resolved, _ = resolve_states(RasterizedDraft(blocks=blocks, states=states))

    assert not any(state.startswith("facing=") for state in resolved.states[2, 1, 2])


def test_a_stair_that_named_only_its_facing_still_gets_its_corner() -> None:
    """An unwritten `half` is `half=bottom` in the world already.

    Writing it down changes no block and is what lets the corner rule see the
    stair at all: it compares halves, and an unwritten one matches nothing, so
    a hand-placed L of stairs kept its notched corner over a property nobody
    had disagreed about.
    """
    blocks, states = _synthetic((5, 3, 5))
    blocks[2, 1, 2] = "minecraft:oak_stairs"
    states[2, 1, 2] = ("facing=north",)
    blocks[2, 1, 1] = "minecraft:oak_stairs"
    states[2, 1, 1] = ("facing=west",)

    resolved, report = resolve_states(RasterizedDraft(blocks=blocks, states=states))

    assert "half=bottom" in resolved.states[2, 1, 2]
    assert "shape=outer_left" in resolved.states[2, 1, 2]
    assert report.resolved["implied half on a stair"] == 2


def test_prompt_demands_a_facing_on_every_placed_stair() -> None:
    prompt = build_system_prompt(target_size=(12, 8, 10))

    assert 'Stairs you "place" MUST carry a "facing"' in prompt
    assert "FULL-HEIGHT part of the stair sits on" in prompt


def test_prompt_has_no_fixed_palette_or_later_model() -> None:
    prompt = build_system_prompt(target_size=(12, 8, 10))

    assert "You may name ANY block that exists in Minecraft" in prompt
    assert "There is no later model or material substitution" in prompt
    assert "Directly supported" not in prompt
    assert "vanilla-300" not in prompt


def test_a_rejected_reply_is_repaired_exactly_once() -> None:
    """Every draft is designed fresh; only the bad reply is asked about again."""
    good = _draft(
        [{"type": "fill_box", "min": [0, 0, 0], "max": [2, 2, 2], "block": "wall"}],
        size=(3, 3, 3),
    )
    provider = StaticDraftProvider([{"bad": True}, good])
    first = generate_draft(
        provider,
        prompt="tower",
        labels=[],
        target_size=(3, 3, 3),
        seed=1,
        system_prompt="system",
    )
    assert first.trace.repair_used and first.trace.provider_attempts == 2
    assert provider.calls == 2

    second = generate_draft(
        provider,
        prompt="tower",
        labels=[],
        target_size=(3, 3, 3),
        seed=2,
        system_prompt="system",
    )
    # Nothing is reused between requests: the same prompt asks the model again.
    assert not second.trace.repair_used and provider.calls == 3


def test_draft_settings_use_new_prefix_and_scale_token_ceiling(monkeypatch) -> None:
    monkeypatch.setenv("PIPELINE_DRAFT_PROVIDER", "openai")
    monkeypatch.setenv("PIPELINE_DRAFT_API_KEY", "secret")
    settings = DraftBackendSettings(_env_file=None)

    assert settings.provider == "openai"
    assert settings.resolved_api_key().get_secret_value() == "secret"
    assert settings.token_budget((8, 5, 8)) < settings.token_budget((64, 48, 64))


# ------------------------------------------------------- provider prompt cache


class _FakeResponse:
    def __init__(self, status_code: int, payload: dict) -> None:
        self.status_code = status_code
        self._payload = payload
        self.text = str(payload)

    def json(self) -> dict:
        return self._payload


def _anthropic(**kwargs):
    from building_inference.draft.provider import AnthropicDraftProvider

    return AnthropicDraftProvider(
        api_key="sk-test-secret", model="claude-sonnet-5", timeout_seconds=5, max_tokens=999,
        **kwargs,
    )


def _openai(**kwargs):
    from building_inference.draft.provider import OpenAIDraftProvider

    return OpenAIDraftProvider(
        api_key="sk-openai-secret", model="gpt-5.6", timeout_seconds=5, max_tokens=999,
        **kwargs,
    )


def test_split_prompt_keeps_every_request_dependent_byte_in_the_tail() -> None:
    """The cached prefix must not move when the box, grade or site change."""
    from building_inference.draft.prompt_builder import build_split_system_prompt

    plain = build_split_system_prompt(target_size=(12, 8, 10))
    sited = build_split_system_prompt(
        target_size=(32, 24, 32),
        grade_y=5,
        entrance=("north", 7),
        world_context="## World context\nflat grass",
    )
    assert plain.static == sited.static
    assert plain.prefix_digest == sited.prefix_digest
    # A prefix that never carries the request is only worth caching if it is
    # also the bulk of the prompt.
    assert len(plain.static) > 8 * len(plain.dynamic)
    # Neither section, nor any measurement from one, may sit in the prefix.
    for absent in ("## Box contract\n", "12 x 8 x 10", "32 x 24 x 32", "grade_y is exactly"):
        assert absent not in plain.static
    assert "12 x 8 x 10" in plain.dynamic and "[12, 8, 10]" in plain.dynamic
    assert "grade_y" in sited.dynamic and "REQUIRED MAIN ENTRANCE" in sited.dynamic
    # Flattening must reproduce the single-string prompt byte for byte.
    assert plain.text == build_system_prompt(target_size=(12, 8, 10))


def test_prompt_cache_key_is_stable_per_prefix_and_rotates_with_it() -> None:
    from building_inference.draft.prompt_builder import SystemPrompt
    from building_inference.draft.provider import prompt_cache_key

    first = SystemPrompt(static="PREFIX", dynamic="\nbox 1")
    second = SystemPrompt(static="PREFIX", dynamic="\nbox 2")
    assert prompt_cache_key(first, model="gpt-5") == prompt_cache_key(second, model="gpt-5")
    assert prompt_cache_key(first, model="gpt-5") != prompt_cache_key(
        SystemPrompt(static="OTHER", dynamic="\nbox 1"), model="gpt-5"
    )
    assert prompt_cache_key(first, model="gpt-5") != prompt_cache_key(first, model="gpt-4")
    sharded = prompt_cache_key(first, model="gpt-5", shards=8)
    assert sharded == prompt_cache_key(first, model="gpt-5", shards=8)
    assert sharded.rsplit(":", 1)[1].startswith("s")


def test_anthropic_breakpoints_wrap_prefix_and_tail_and_report_the_split(monkeypatch) -> None:
    pytest.importorskip("httpx")
    from building_inference.draft.prompt_builder import SystemPrompt

    seen: dict = {}

    def fake_post(url, *, json, headers, timeout):
        seen.update(payload=json)
        return _FakeResponse(
            200,
            {
                "stop_reason": "end_turn",
                "content": [{"type": "text", "text": "{}"}],
                "usage": {
                    "input_tokens": 40,
                    "cache_creation_input_tokens": 100,
                    "cache_read_input_tokens": 860,
                    "output_tokens": 7,
                },
            },
        )

    monkeypatch.setattr("httpx.post", fake_post)
    provider = _anthropic()
    response = provider.draft(
        "a hall", (), (1, 2, 3), None, system_prompt=SystemPrompt(static="PREFIX", dynamic="\nBOX")
    )

    assert seen["payload"]["system"] == [
        {"type": "text", "text": "PREFIX", "cache_control": {"type": "ephemeral"}},
        {"type": "text", "text": "\nBOX", "cache_control": {"type": "ephemeral"}},
    ]
    usage = response.usage
    assert (usage.input_tokens, usage.cache_read_tokens, usage.cache_write_tokens) == (40, 860, 100)
    assert usage.prompt_tokens == 1000 and usage.cache_hit_rate == pytest.approx(0.86)
    # total_tokens keeps meaning "billed at the full rate", so a budget built
    # on it does not silently start counting cheap cache reads.
    assert usage.total_tokens == 47


def test_anthropic_cache_ttl_and_opt_out(monkeypatch) -> None:
    pytest.importorskip("httpx")
    from building_inference.draft.prompt_builder import SystemPrompt

    seen: dict = {}
    monkeypatch.setattr(
        "httpx.post",
        lambda url, *, json, headers, timeout: (
            seen.update(payload=json),
            _FakeResponse(200, {"stop_reason": "end_turn", "content": [{"type": "text", "text": "{}"}]}),
        )[1],
    )
    prompt = SystemPrompt(static="PREFIX", dynamic="\nBOX")

    _anthropic(cache_ttl="1h").draft("x", (), (1, 1, 1), None, system_prompt=prompt)
    assert all(
        block["cache_control"] == {"type": "ephemeral", "ttl": "1h"}
        for block in seen["payload"]["system"]
    )

    # Opting out restores the historical plain-string request shape.
    _anthropic(cache_prompt=False).draft("x", (), (1, 1, 1), None, system_prompt=prompt)
    assert seen["payload"]["system"] == "PREFIX\nBOX"

    with pytest.raises(ValueError, match="cache_ttl"):
        _anthropic(cache_ttl="10m")


def test_anthropic_warm_cache_prefills_without_generating(monkeypatch) -> None:
    pytest.importorskip("httpx")
    from building_inference.draft.prompt_builder import SystemPrompt

    seen: dict = {}
    monkeypatch.setattr(
        "httpx.post",
        lambda url, *, json, headers, timeout: (
            seen.update(payload=json),
            _FakeResponse(
                200,
                {
                    "stop_reason": "max_tokens",
                    "content": [],
                    "usage": {"input_tokens": 0, "cache_creation_input_tokens": 900},
                },
            ),
        )[1],
    )
    provider = _anthropic()
    usage = provider.warm_cache(SystemPrompt(static="PREFIX", dynamic=""))

    assert seen["payload"]["max_tokens"] == 0
    assert seen["payload"]["messages"] == [{"role": "user", "content": "warmup"}]
    assert seen["payload"]["system"][0]["cache_control"] == {"type": "ephemeral"}
    assert usage.warmup is True and usage.cache_write_tokens == 900
    assert provider.metrics.snapshot()["warmup_calls"] == 1


def test_openai_marks_the_prefix_and_routes_by_a_stable_key(monkeypatch) -> None:
    pytest.importorskip("httpx")
    from building_inference.draft.prompt_builder import SystemPrompt

    seen: dict = {}
    monkeypatch.setattr(
        "httpx.post",
        lambda url, *, json, headers, timeout: (
            seen.update(payload=json),
            _FakeResponse(
                200,
                {
                    "choices": [{"finish_reason": "stop", "message": {"content": "{}"}}],
                    "usage": {
                        "prompt_tokens": 1000,
                        "completion_tokens": 12,
                        "prompt_tokens_details": {"cached_tokens": 900},
                    },
                },
            ),
        )[1],
    )
    response = _openai().draft(
        "x", (), (1, 1, 1), None, system_prompt=SystemPrompt(static="P", dynamic="\nB")
    )

    assert seen["payload"]["messages"][0]["content"] == [
        {"type": "text", "text": "P", "prompt_cache_breakpoint": {"mode": "explicit"}},
        {"type": "text", "text": "\nB", "prompt_cache_breakpoint": {"mode": "explicit"}},
    ]
    assert seen["payload"]["prompt_cache_options"] == {"mode": "explicit"}
    assert seen["payload"]["prompt_cache_key"].startswith("building-draft:gpt-5.6:")
    # OpenAI reports the whole prompt; input_tokens must be the uncached part
    # only, so the two providers can be summed against one budget.
    assert response.usage.input_tokens == 100
    assert response.usage.cache_read_tokens == 900


def test_openai_downgrades_once_when_the_server_rejects_the_cache_fields(monkeypatch) -> None:
    """An OpenAI-compatible server must not take a whole settlement down."""
    pytest.importorskip("httpx")
    from building_inference.draft.prompt_builder import SystemPrompt

    calls: list[dict] = []

    def fake_post(url, *, json, headers, timeout):
        calls.append(json)
        if "prompt_cache_options" in json:
            return _FakeResponse(400, {"error": {"message": "Unknown parameter: prompt_cache_options"}})
        return _FakeResponse(
            200, {"choices": [{"finish_reason": "stop", "message": {"content": "{}"}}]}
        )

    monkeypatch.setattr("httpx.post", fake_post)
    provider = _openai()
    prompt = SystemPrompt(static="P", dynamic="\nB")
    provider.draft("x", (), (1, 1, 1), None, system_prompt=prompt)

    assert len(calls) == 2 and provider.cache_mode == "implicit"
    assert calls[1]["messages"][0]["content"] == "P\nB"
    assert "prompt_cache_options" not in calls[1]
    # Still routed by the same key: only the breakpoints were rejected.
    assert calls[1]["prompt_cache_key"] == calls[0]["prompt_cache_key"]

    # The downgrade sticks: the rejected shape is not probed again.
    calls.clear()
    provider.draft("x", (), (1, 1, 1), None, system_prompt=prompt)
    assert len(calls) == 1


def test_openai_drops_the_cache_key_when_the_server_rejects_it(monkeypatch) -> None:
    pytest.importorskip("httpx")
    from building_inference.draft.prompt_builder import SystemPrompt

    calls: list[dict] = []

    def fake_post(url, *, json, headers, timeout):
        calls.append(json)
        if "prompt_cache_key" in json:
            return _FakeResponse(
                400, {"error": {"message": "Unrecognized request argument: prompt_cache_key"}}
            )
        return _FakeResponse(
            200, {"choices": [{"finish_reason": "stop", "message": {"content": "{}"}}]}
        )

    monkeypatch.setattr("httpx.post", fake_post)
    provider = _openai()
    response = provider.draft(
        "x", (), (1, 1, 1), None, system_prompt=SystemPrompt(static="P", dynamic="\nB")
    )

    assert provider.cache_mode == "off" and len(calls) == 2
    assert "prompt_cache_key" not in calls[1] and "prompt_cache_options" not in calls[1]
    assert response.usage.cache_enabled is False


def test_the_trace_sums_the_cache_split_over_the_repair_retry(monkeypatch) -> None:
    """A repaired draft paid for two calls; a cache hit paid for none."""
    pytest.importorskip("httpx")
    import json as json_module

    good = _draft(
        [{"type": "fill_box", "min": [0, 0, 0], "max": [2, 2, 2], "block": "wall"}], size=(3, 3, 3)
    )
    replies = [
        _FakeResponse(
            200,
            {
                "stop_reason": "end_turn",
                "content": [{"type": "text", "text": json_module.dumps({"name": "broken"})}],
                "usage": {"input_tokens": 30, "cache_creation_input_tokens": 970, "output_tokens": 5},
            },
        ),
        _FakeResponse(
            200,
            {
                "stop_reason": "end_turn",
                "content": [{"type": "text", "text": json_module.dumps(good)}],
                "usage": {"input_tokens": 45, "cache_read_input_tokens": 970, "output_tokens": 300},
            },
        ),
    ]
    monkeypatch.setattr("httpx.post", lambda *args, **kwargs: replies.pop(0))

    result = generate_draft(
        _anthropic(),
        prompt="a hall",
        labels=(),
        target_size=(3, 3, 3),
        seed=None,
        system_prompt="system",
    )
    usage = result.trace.usage
    assert result.trace.repair_used is True
    assert usage.cache_write_tokens == 970 and usage.cache_read_tokens == 970
    assert usage.input_tokens == 75 and usage.output_tokens == 305

    # A provider that reports no usage leaves the trace empty rather than
    # inventing a zero, which a budget could not tell from "spent nothing".
    silent = generate_draft(
        StaticDraftProvider([good]),
        prompt="a hall",
        labels=(),
        target_size=(3, 3, 3),
        seed=None,
        system_prompt="system",
    )
    assert silent.trace.usage is None


def test_worked_example_in_the_prompt_is_a_valid_walkable_draft() -> None:
    """The prompt's example must survive the validator and the rasterizer.

    A broken example teaches broken geometry and the model has no way to tell.
    Everything its prose claims about itself is asserted here, so editing one
    without the other fails loudly.
    """
    import re

    from building_inference.draft.prompt_builder import build_static_system_prompt
    from building_inference.draft.provider import extract_json_object

    prompt = build_static_system_prompt()
    section = prompt.split("## Worked example")[1].split("Why it is ordered")[0]
    match = re.search(r"Ops for a (\d+) x (\d+) x (\d+) box whose grade_y is (\d+)", section)
    assert match, "the example must state the box and grade it was drafted for"
    size = tuple(int(value) for value in match.groups()[:3])
    grade = int(match.group(4))

    example = extract_json_object(section)
    for copied in ("size", "grade_y"):
        assert copied not in example, f"the example must not hand the model a {copied} to copy"
    dsl = validate_draft({**example, "size": list(size), "grade_y": grade}, size, grade)

    blocks = rasterize(dsl, seed=0).blocks
    assert blocks.shape == size
    assert int((blocks != "minecraft:air").sum()) > blocks.size // 8, "not a building"

    staircase = next(op for op in example["ops"] if op["type"] == "staircase")
    (low_x, low_y, low_z), (high_x, high_y, high_z) = staircase["min"], staircase["max"]
    assert staircase["direction"] == "+z", "these assertions assume a +z run"
    assert (high_z - low_z) >= (high_y - low_y) - 1, "run must cover the rise"
    upper_floor = [
        op
        for op in example["ops"]
        if op["type"] == "fill_box" and op["min"][1] == op["max"][1] == high_y
    ]
    assert upper_floor, "the flight must reach a floor that exists"
    for x in range(low_x, high_x + 1):
        # Enter from the lower floor, leave onto the upper one.
        assert blocks[x, low_y, low_z - 1] != "minecraft:air", "nothing to stand on below"
        assert blocks[x, low_y + 1, low_z - 1] == "minecraft:air", "no room to enter"
        assert blocks[x, high_y, high_z + 1] != "minecraft:air", "nothing to step off onto"
        assert blocks[x, high_y + 1, high_z + 1] == "minecraft:air", "the upper landing is blocked"
        # Both storeys walkable: three clear voxels above each floor.
        for level in (low_y, high_y):
            for offset in range(1, 4):
                assert blocks[x, level + offset, low_z - 1] == "minecraft:air"

    # Every placed stair carries the facing the DSL refuses to guess.
    placed = next(op for op in example["ops"] if op["type"] == "place")
    assert all("facing" in cell["states"] for cell in placed["cells"])


def _stairs_without_states(result) -> int:
    count = 0
    for block, state in zip(result.blocks.ravel(), result.states.ravel()):
        if str(block).endswith("_stairs") and not any(str(item).startswith("facing=") for item in (state or ())):
            count += 1
    return count


def test_a_low_gable_roof_caps_flat_and_never_writes_a_stairs_id_without_states() -> None:
    # w2b's settlement run: a cottage 8 wide under a roof box two layers high. Its cap was a whole
    # layer of stairs without states, every one vanilla's default (a bottom stair facing north).
    for extra in ({"gable_block": "wall"}, {}):
        draft = validate_draft(
            _draft(
                [{"type": "roof_gable", "min": [0, 1, 0], "max": [6, 2, 7], "block": "roof", "axis": "x", **extra}],
                size=(7, 4, 8),
            ),
            (7, 4, 8),
        )
        result = rasterize(draft, seed=1)
        assert _stairs_without_states(result) == 0
        # The cap layer (y 2) between the slopes is flat: the full block of the roof's own stairs.
        for z in range(2, 6):
            assert result.blocks[3, 2, z] == "minecraft:oak_planks", (extra, z, result.blocks[3, 2, z])
        # Its two outer rows are not part of the cap: they are the slopes' own stairs, each still
        # climbing toward the ridge. A cap of full blocks from eave to eave read as a lid.
        for z, facing in ((1, "facing=south"), (6, "facing=north")):
            assert result.blocks[3, 2, z] == "minecraft:oak_stairs", (extra, z)
            assert facing in result.states[3, 2, z] and "half=bottom" in result.states[3, 2, z], (extra, z)


def _roof_profile(result, x: int, y: int, depth: int) -> list[str]:
    """One roof layer across the slope, as block names with a stair's half and facing."""
    row = []
    for z in range(depth):
        block = str(result.blocks[x, y, z]).removeprefix("minecraft:")
        states = result.states[x, y, z] or ()
        if block.endswith("_stairs"):
            half = "top" if "half=top" in states else "bottom"
            facing = next(str(item)[len("facing="):] for item in states if str(item).startswith("facing="))
            block = f"stairs:{half}:{facing}"
        row.append(block)
    return row


def test_an_odd_stairs_ridge_closes_between_the_last_stairs_with_no_row_on_top() -> None:
    # The owner's rule for a roof's end: stairs at the two edges, the ridge only between them,
    # and a top layer that would be a single row is left out. Five rows wide, so the slopes
    # stand one row apart on the second layer: stair, ridge, stair -- and nothing above.
    roles = {**ROLES, "ridge": "minecraft:oak_planks"}
    draft = validate_draft(
        _draft(
            [{"type": "roof_gable", "min": [0, 1, 0], "max": [4, 4, 4], "block": "roof", "axis": "x", "ridge_block": "ridge"}],
            size=(5, 5, 5),
            roles=roles,
        ),
        (5, 5, 5),
    )
    result = rasterize(draft, seed=1)
    assert _stairs_without_states(result) == 0
    assert _roof_profile(result, 2, 1, 5) == ["stairs:bottom:south", "air", "air", "air", "stairs:bottom:north"]
    assert _roof_profile(result, 2, 2, 5) == ["air", "stairs:bottom:south", "oak_planks", "stairs:bottom:north", "air"]
    assert _roof_profile(result, 2, 3, 5) == ["air"] * 5
    assert _roof_profile(result, 2, 4, 5) == ["air"] * 5


def test_an_even_stairs_ridge_is_two_stairs_meeting() -> None:
    draft = validate_draft(
        _draft([{"type": "roof_gable", "min": [0, 1, 0], "max": [4, 4, 5], "block": "roof", "axis": "x"}], size=(5, 5, 6)),
        (5, 5, 6),
    )
    result = rasterize(draft, seed=1)
    assert _roof_profile(result, 2, 3, 6) == ["air", "air", "stairs:bottom:south", "stairs:bottom:north", "air", "air"]
    assert _roof_profile(result, 2, 4, 6) == ["air"] * 6


def test_a_capped_stairs_roof_keeps_its_stairs_at_the_edges_of_the_cap() -> None:
    # The net-loft of the settlement run of 2026-11-29: eleven rows under a roof box five layers
    # high, no full gable block named. Its cap was three rows of upside-down stairs, two facing
    # one way and one the other. Now: a stair at each edge and the ridge between.
    modded = {**ROLES, "roof": "somemod:slate_stairs"}
    for roles, extra, ridge in (
        # The ridge the draft names.
        ({**ROLES, "ridge": "minecraft:spruce_planks"}, {"ridge_block": "ridge"}, "spruce_planks"),
        # None named: the role the draft declared for the full block of the roof's material.
        ({**ROLES, "beam": "minecraft:oak_planks"}, {}, "oak_planks"),
        # None declared either: the full block read from the stairs' own name, before the gable's.
        (ROLES, {"gable_block": "wall"}, "oak_planks"),
        (ROLES, {}, "oak_planks"),
        # A namespace whose names cannot be read: the gable's full block...
        (modded, {"gable_block": "wall"}, "stone_bricks"),
        # ...and with nothing to take, the roof's stairs upside down, flat on top.
        (modded, {}, "stairs:top:south"),
    ):
        draft = validate_draft(
            _draft(
                [{"type": "roof_gable", "min": [0, 1, 0], "max": [4, 5, 10], "block": "roof", "axis": "x", **extra}],
                size=(5, 6, 11),
                roles=roles,
            ),
            (5, 6, 11),
        )
        result = rasterize(draft, seed=1)
        assert _stairs_without_states(result) == 0
        top = _roof_profile(result, 2, 5, 11)
        assert top == ["air"] * 4 + ["stairs:bottom:south", ridge, "stairs:bottom:north"] + ["air"] * 4, (extra, top)


@pytest.mark.parametrize(
    ("stairs", "full"),
    [
        ("dark_oak_stairs", "dark_oak_planks"),
        ("bamboo_stairs", "bamboo_planks"),
        ("bamboo_mosaic_stairs", "bamboo_mosaic"),
        ("warped_stairs", "warped_planks"),
        ("brick_stairs", "bricks"),
        ("stone_brick_stairs", "stone_bricks"),
        ("mossy_stone_brick_stairs", "mossy_stone_bricks"),
        ("red_nether_brick_stairs", "red_nether_bricks"),
        ("polished_blackstone_brick_stairs", "polished_blackstone_bricks"),
        ("deepslate_tile_stairs", "deepslate_tiles"),
        ("quartz_stairs", "quartz_block"),
        ("smooth_quartz_stairs", "smooth_quartz"),
        ("purpur_stairs", "purpur_block"),
        ("cobblestone_stairs", "cobblestone"),
        ("stone_stairs", "stone"),
        ("smooth_red_sandstone_stairs", "smooth_red_sandstone"),
        ("polished_andesite_stairs", "polished_andesite"),
        ("dark_prismarine_stairs", "dark_prismarine"),
        ("waxed_oxidized_cut_copper_stairs", "waxed_oxidized_cut_copper"),
    ],
)
def test_the_full_block_of_a_vanilla_stairs_block_is_read_from_its_name(stairs, full) -> None:
    from building_inference.draft.interpreter import full_block_of_stairs

    assert full_block_of_stairs(f"minecraft:{stairs}") == f"minecraft:{full}"
    assert full_block_of_stairs(f"minecraft:{stairs}[facing=east,half=bottom]") == f"minecraft:{full}"


def test_no_full_block_is_guessed_for_another_namespace_or_for_what_is_not_stairs() -> None:
    from building_inference.draft.interpreter import full_block_of_stairs

    assert full_block_of_stairs("somemod:slate_stairs") is None
    assert full_block_of_stairs("minecraft:oak_planks") is None


def test_a_roof_of_full_blocks_still_steps_up_to_its_peak() -> None:
    # No stairs, no slope to keep: the stepped roof and its single peak row are as they were.
    draft = validate_draft(
        _draft([{"type": "roof_gable", "min": [0, 1, 0], "max": [4, 4, 4], "block": "wall", "axis": "x"}], size=(5, 5, 5)),
        (5, 5, 5),
    )
    result = rasterize(draft, seed=1)
    assert _roof_profile(result, 2, 2, 5) == ["air", "stone_bricks", "air", "stone_bricks", "air"]
    assert _roof_profile(result, 2, 3, 5) == ["air", "air", "stone_bricks", "air", "air"]



def _entrance_draft(door: str | None, upper: str | None = None):
    import numpy as np

    from building_inference.draft.interpreter import RasterizedDraft

    blocks = np.full((5, 6, 5), "minecraft:air", dtype=object)
    blocks[:, 0, :] = "minecraft:cobblestone"
    blocks[:, 1:4, 0] = "minecraft:birch_planks"  # the north wall
    blocks[2, 1:3, 1] = "minecraft:birch_log"  # something the draft left behind the doorway
    if door:
        blocks[2, 1, 0] = door
        blocks[2, 2, 0] = upper if upper is not None else door
    states = np.empty((5, 6, 5), dtype=object)
    states.fill(())
    return RasterizedDraft(blocks=blocks, states=states, written=np.zeros((5, 6, 5), dtype=bool))


def test_the_entrance_keeps_a_door_in_the_facade_and_clears_the_voxel_behind_it():
    """w13: the pass cleared a door with the rest, so drafts set theirs two blocks inside."""
    from building_inference.draft.interpreter import enforce_entrance

    draft = _entrance_draft("minecraft:birch_door")
    enforce_entrance(draft, grade_y=0, side="north", offset=2)
    assert [str(draft.blocks[2, y, 0]) for y in (1, 2)] == ["minecraft:birch_door"] * 2
    assert [str(draft.blocks[2, y, 1]) for y in (1, 2)] == ["minecraft:air"] * 2, "the voxel inside is open"
    assert str(draft.blocks[1, 1, 0]) == "minecraft:birch_planks", "the wall beside the door stays"

    # A door of one half is made whole.
    half = _entrance_draft("minecraft:birch_door", upper="minecraft:birch_planks")
    enforce_entrance(half, grade_y=0, side="north", offset=2)
    assert [str(half.blocks[2, y, 0]) for y in (1, 2)] == ["minecraft:birch_door"] * 2


def test_the_entrance_without_a_door_is_an_open_doorway_as_before():
    from building_inference.draft.interpreter import enforce_entrance

    draft = _entrance_draft(None)
    enforce_entrance(draft, grade_y=0, side="north", offset=2)
    assert [str(draft.blocks[2, y, z]) for z in (0, 1) for y in (1, 2)] == ["minecraft:air"] * 4
    # Anything but a door in the doorway goes, a trapdoor too.
    blocked = _entrance_draft("minecraft:birch_trapdoor")
    enforce_entrance(blocked, grade_y=0, side="north", offset=2)
    assert [str(blocked.blocks[2, y, 0]) for y in (1, 2)] == ["minecraft:air"] * 2


def test_the_entrance_directive_puts_the_door_in_the_facade():
    from building_inference.draft.prompt_builder import build_request_system_prompt

    text = build_request_system_prompt(target_size=(7, 7, 7), grade_y=1, entrance=("north", 3))
    assert "REQUIRED MAIN ENTRANCE: the north facade at (x=3, z=0)" in text
    assert "has its door IN that voxel (both halves), flush with the facade" in text
    assert "Never set the door back into the room" in text
