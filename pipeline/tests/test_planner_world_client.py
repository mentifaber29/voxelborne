"""The planner's side of the mod's world API.

No network: a fake transport returns the exact JSON shape the mod's
`WorldApiServer` produces, so a change on either side that breaks the contract
shows up here rather than in a running game.
"""
from __future__ import annotations

import numpy as np
import pytest

from settlement_planner.site import UNKNOWN_SURFACE
from settlement_planner.world_client import BlockRegistry, WorldApiError, WorldClient


class FakeTransport:
    def __init__(self, responses: dict[str, dict]) -> None:
        self.responses = responses
        self.calls: list[tuple[str, dict]] = []

    def get(self, path: str, params: dict) -> dict:
        self.calls.append((path, dict(params)))
        return self.responses[path]


def terrain_response(
    surface, water, *, water_surface=None, origin=(0, 0), sentinel=UNKNOWN_SURFACE
) -> dict:
    response = {
        "dimension": "minecraft:overworld",
        "origin": list(origin),
        "size": [len(surface), len(surface[0])],
        "unknownSurface": sentinel,
        "unknownColumns": 0,
        "surface": surface,
        "water": water,
    }
    if water_surface is not None:
        response["waterSurface"] = water_surface
    return response


def test_a_survey_becomes_a_terrain() -> None:
    transport = FakeTransport(
        {"/world/terrain": terrain_response([[64, 64], [65, 66]], [[False, False], [False, True]], origin=(-32, 96))}
    )

    terrain = WorldClient(transport).terrain((-32, 96), (2, 2))

    assert terrain.origin == (-32, 96)
    assert terrain.shape == (2, 2)
    assert terrain.surface[1, 1] == 66
    assert terrain.water[1, 1]
    assert transport.calls[0] == ("/world/terrain", {"x": -32, "z": 96, "sizeX": 2, "sizeZ": 2})


def test_a_water_surface_is_kept_separate_from_the_solid_bed() -> None:
    transport = FakeTransport(
        {
            "/world/terrain": terrain_response(
                [[48, 64]],
                [[True, False]],
                water_surface=[[63, 64]],
            )
        }
    )

    terrain = WorldClient(transport).terrain((0, 0), (1, 2))

    assert terrain.surface[0, 0] == 48
    assert terrain.water_surface[0, 0] == 63
    assert terrain.building_surface.tolist() == [[63, 64]]


def test_unloaded_columns_arrive_as_unknown_and_are_unbuildable() -> None:
    """Surveying must not generate the world, so gaps are expected and modelled."""
    transport = FakeTransport(
        {
            "/world/terrain": terrain_response(
                [[64, 64], [UNKNOWN_SURFACE, 64]], [[False, False], [False, False]]
            )
        }
    )

    terrain = WorldClient(transport).terrain((0, 0), (2, 2))

    assert not terrain.known[1, 0]
    assert not terrain.buildable((2, 2)).any()


def test_a_different_sentinel_is_translated_not_trusted() -> None:
    """Reading it as a height would turn unknown ground into a deep valley."""
    transport = FakeTransport(
        {"/world/terrain": terrain_response([[64, -9999]], [[False, False]], sentinel=-9999)}
    )

    terrain = WorldClient(transport).terrain((0, 0), (1, 2))

    assert terrain.surface[0, 1] == UNKNOWN_SURFACE
    assert not terrain.known[0, 1]


def test_a_size_mismatch_is_an_error() -> None:
    payload = terrain_response([[64, 64]], [[False, False]])
    payload["size"] = [4, 4]
    transport = FakeTransport({"/world/terrain": payload})

    with pytest.raises(ValueError, match="survey"):
        WorldClient(transport).terrain((0, 0), (4, 4))


def test_the_dimension_is_only_sent_when_given() -> None:
    transport = FakeTransport({"/world/terrain": terrain_response([[64]], [[False]])})
    client = WorldClient(transport)

    client.terrain((0, 0), (1, 1))
    assert "dimension" not in transport.calls[0][1]

    client.terrain((0, 0), (1, 1), dimension="minecraft:the_nether")
    assert transport.calls[1][1]["dimension"] == "minecraft:the_nether"


def test_the_registry_comes_back_authoritative() -> None:
    transport = FakeTransport(
        {
            "/world/blocks": {
                "authoritative": True,
                "source": "the block registry",
                "blocks": ["minecraft:stone", "minecraft:copper_block"],
            }
        }
    )

    registry = WorldClient(transport).blocks()

    assert registry.authoritative
    assert "minecraft:copper_block" in registry.blocks


# ---------------------------------------------------------------- write side


class FakeWriteTransport(FakeTransport):
    """Adds the POST half, recording exactly what the mod would receive."""

    def __init__(self, responses: dict[str, dict]) -> None:
        super().__init__(responses)
        self.posts: list[tuple[str, dict]] = []

    def post(self, path: str, body: dict) -> dict:
        self.posts.append((path, dict(body)))
        return self.responses[path]


def test_a_capture_carries_the_geometry_not_just_the_bytes() -> None:
    import base64

    transport = FakeWriteTransport(
        {
            "/world/capture": {
                "dimension": "minecraft:overworld",
                "applyBox": {"min": [10, 60, 10], "max": [41, 91, 41]},
                "captureBox": {"min": [2, 52, 2], "max": [49, 99, 49]},
                "targetOffset": [8, 8, 8],
                "targetSize": [32, 32, 32],
                "contextSize": [48, 48, 48],
                "contextMargins": {
                    "west": 8, "east": 8, "down": 8, "up": 8, "north": 8, "south": 8
                },
                "draftRegion": {"offset": [4, 4, 4], "size": [24, 24, 24]},
                "schematic": base64.b64encode(b"context").decode(),
                "schematicSha256": "abc",
            }
        }
    )

    capture = WorldClient(transport).capture(
        ((10, 60, 10), (41, 91, 41)),
        draft_box=((14, 64, 14), (37, 87, 37)),
        dimension="minecraft:overworld",
    )

    # Every one of these is the mod's arithmetic. The planner forwards them
    # into its manifest instead of recomputing a halo the model was trained on.
    assert capture.schematic == b"context"
    assert capture.target_offset == (8, 8, 8)
    assert capture.context_size == (48, 48, 48)
    assert capture.context_margins["west"] == 8
    assert capture.draft_offset == (4, 4, 4)
    assert capture.draft_size == (24, 24, 24)
    path, body = transport.posts[0]
    assert path == "/world/capture"
    assert body["applyBox"] == {"min": [10, 60, 10], "max": [41, 91, 41]}
    assert body["draftBox"] == {"min": [14, 64, 14], "max": [37, 87, 37]}
    assert body["captureMode"] == "model"


def test_a_direct_capture_has_no_draft_region() -> None:
    import base64

    transport = FakeWriteTransport(
        {
            "/world/capture": {
                "applyBox": {"min": [0, 0, 0], "max": [15, 15, 15]},
                "captureBox": {"min": [-8, -8, -8], "max": [23, 23, 23]},
                "targetOffset": [8, 8, 8],
                "targetSize": [16, 16, 16],
                "contextSize": [32, 32, 32],
                "contextMargins": {"west": 8, "east": 8, "down": 8, "up": 8, "north": 8, "south": 8},
                "schematic": base64.b64encode(b"ctx").decode(),
            }
        }
    )

    capture = WorldClient(transport).capture(((0, 0, 0), (15, 15, 15)))

    assert capture.draft_offset is None
    assert "draftBox" not in transport.posts[0][1]


def test_an_exact_capture_is_requested_explicitly_and_echoed() -> None:
    import base64

    box = {"min": [0, 40, 0], "max": [31, 95, 31]}
    transport = FakeWriteTransport(
        {
            "/world/capture": {
                "captureMode": "exact",
                "applyBox": box,
                "captureBox": box,
                "targetOffset": [0, 0, 0],
                "targetSize": [32, 56, 32],
                "contextSize": [32, 56, 32],
                "contextMargins": {"west": 0, "east": 0, "down": 0, "up": 0, "north": 0, "south": 0},
                "schematic": base64.b64encode(b"exact").decode(),
            }
        }
    )

    capture = WorldClient(transport).capture(
        ((0, 40, 0), (31, 95, 31)), capture_mode="exact"
    )

    assert capture.capture_mode == "exact"
    assert capture.capture_box == capture.apply_box
    assert capture.target_offset == (0, 0, 0)
    assert transport.posts[0][1]["captureMode"] == "exact"

    with pytest.raises(ValueError, match="capture_mode"):
        WorldClient(transport).capture(((0, 0, 0), (1, 1, 1)), capture_mode="almost")


def test_an_exact_capture_refuses_a_server_that_silently_added_a_model_halo() -> None:
    import base64

    transport = FakeWriteTransport(
        {
            "/world/capture": {
                "applyBox": {"min": [0, 40, 0], "max": [15, 55, 15]},
                "captureBox": {"min": [-8, 32, -8], "max": [23, 63, 23]},
                "targetOffset": [8, 8, 8],
                "targetSize": [16, 16, 16],
                "contextSize": [32, 32, 32],
                "contextMargins": {
                    "west": 8, "east": 8, "down": 8, "up": 8, "north": 8, "south": 8
                },
                "schematic": base64.b64encode(b"stale-server").decode(),
            }
        }
    )

    with pytest.raises(WorldApiError, match="captureMode='exact'"):
        WorldClient(transport).capture(
            ((0, 40, 0), (15, 55, 15)), capture_mode="exact"
        )


def test_an_apply_hands_back_the_snapshot_this_side_must_keep() -> None:
    import base64

    transport = FakeWriteTransport(
        {
            "/world/apply": {
                "placementId": "11111111-2222-3333-4444-555555555555",
                "dimension": "minecraft:overworld",
                "box": {"min": [10, 60, 10], "max": [41, 91, 41]},
                "changedBlocks": 4096,
                "snapshot": base64.b64encode(b"before-state").decode(),
                "snapshotSha256": "beef",
            }
        }
    )

    placed = WorldClient(transport).apply(
        ((10, 60, 10), (41, 91, 41)),
        b"generated",
        placement_id="11111111-2222-3333-4444-555555555555",
    )

    # The mod forgets this the moment it responds; undo surviving a restart of
    # both processes depends on the planner storing it.
    assert placed.snapshot == b"before-state"
    assert placed.changed_blocks == 4096
    body = transport.posts[0][1]
    assert base64.b64decode(body["schematic"]) == b"generated"


def test_an_undo_sends_the_snapshot_back_verbatim() -> None:
    import base64

    transport = FakeWriteTransport({"/world/undo": {"restoredBlocks": 4096}})

    restored = WorldClient(transport).undo(((0, 60, 0), (15, 75, 15)), b"before-state")

    assert restored == 4096
    assert base64.b64decode(transport.posts[0][1]["snapshot"]) == b"before-state"


def test_arming_state_explains_itself_to_whoever_can_fix_it() -> None:
    from settlement_planner.world_client import ArmingState

    disabled = ArmingState(
        placement_enabled=False, armed=False, seconds_remaining=0, max_arm_seconds=3600
    )
    disarmed = ArmingState(
        placement_enabled=True, armed=False, seconds_remaining=0, max_arm_seconds=3600
    )
    ready = ArmingState(
        placement_enabled=True, armed=True, seconds_remaining=42, max_arm_seconds=3600
    )

    # Two different problems with two different people who can solve them.
    assert "worldApiPlacementEnabled" in disabled.blocked_reason
    assert "arm command" in disarmed.blocked_reason
    assert ready.blocked_reason is None


def test_the_client_can_disarm_but_offers_no_way_to_arm() -> None:
    transport = FakeWriteTransport(
        {
            "/world/arm": {
                "placementEnabled": True,
                "armed": False,
                "secondsRemaining": 0,
                "maxArmSeconds": 3600,
            }
        }
    )

    state = WorldClient(transport).disarm()

    assert state.armed is False
    assert transport.posts[0] == ("/world/arm", {"enabled": False})
    # Arming is an in-game operator command. A gate the guarded process could
    # open for itself would guard nothing, so there is deliberately no method.
    assert not hasattr(WorldClient(transport), "arm")
