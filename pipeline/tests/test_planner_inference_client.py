"""The planner's `/v1` manifest.

Pure-function tests. A wrong offset here is a building in the wrong place, and
it would only ever show up as one -- so the geometry is asserted against the
same contract the mod implements rather than discovered in a world.
"""
from __future__ import annotations

import hashlib
import json

import pytest

from settlement_planner.inference_client import (
    InferenceClient,
    InferenceError,
    TargetGeometry,
)


def client() -> InferenceClient:
    return InferenceClient("http://127.0.0.1:8766")


def geometry(**overrides) -> TargetGeometry:
    base = {
        "offset": (8, 8, 8),
        "size": (32, 32, 32),
        "context_size": (48, 48, 48),
        "margins": {"west": 8, "east": 8, "down": 8, "up": 8, "north": 8, "south": 8},
    }
    base.update(overrides)
    return TargetGeometry(**base)


def manifest(**overrides) -> dict:
    body = {
        "request_id": "11111111-2222-3333-4444-555555555555",
        "prompt": "a timber smithy",
        "labels": ["smithy"],
        "palette": [],
        "context_schematic": b"context-bytes",
        "target": geometry(draft_offset=(4, 4, 4), draft_size=(24, 24, 24)),
        "draft": True,
    }
    body.update(overrides)
    return client().build_manifest(**body)


def test_the_manifest_matches_the_shape_the_mod_sends():
    document = manifest()

    assert document["protocol_version"] == "1.0"
    assert document["minecraft_data_version"] == 3465
    assert document["target"]["offset"] == [8, 8, 8]
    assert document["target"]["size"] == [32, 32, 32]
    assert document["target"]["replacement_mode"] == "replace_all_in_target"
    assert document["target"]["include_air"] is True
    assert document["generation"]["draft"] is True
    assert document["generation"]["seam_mode"] == "none"
    assert document["context"]["size"] == [48, 48, 48]
    assert document["context"]["include_entities"] is False
    # It is JSON that goes over a socket, so it has to survive a round trip.
    assert json.loads(json.dumps(document)) == document


def test_the_context_hash_is_of_the_bytes_actually_uploaded():
    payload = b"a-particular-context"
    document = manifest(context_schematic=payload)

    # The service rejects a mismatch, and it should: a hash of anything else
    # would let a truncated upload through as a valid request.
    assert document["context"]["sha256"] == hashlib.sha256(payload).hexdigest()


def test_a_draft_request_carries_its_inner_region():
    document = manifest(
        draft=True,
        target=geometry(draft_offset=(4, 4, 4), draft_size=(24, 24, 24)),
    )

    assert document["generation"]["draft"] is True
    assert document["target"]["draft_region"] == {"offset": [4, 4, 4], "size": [24, 24, 24]}


def test_a_graded_draft_carries_the_local_main_floor_height():
    document = manifest(
        draft=True,
        target=geometry(
            draft_offset=(4, 4, 4),
            draft_size=(24, 24, 24),
            grade_y=5,
        ),
    )

    assert document["target"]["draft_region"]["grade_y"] == 5


def test_a_draft_carries_the_exact_planner_owned_main_entrance():
    document = manifest(
        draft=True,
        target=geometry(
            draft_offset=(4, 4, 4),
            draft_size=(24, 24, 24),
            grade_y=5,
            entrance=("east", 9),
        ),
    )

    assert document["target"]["draft_region"]["entrance"] == {
        "side": "east",
        "offset": 9,
    }


def test_the_planner_rejects_non_draft_or_non_deterministic_requests():
    document = manifest(
        draft=True,
        seam_mode="none",
        target=geometry(draft_offset=(4, 4, 4), draft_size=(24, 24, 24)),
    )

    assert document["generation"]["seam_mode"] == "none"
    with pytest.raises(InferenceError, match="draft=true"):
        manifest(draft=False)
    with pytest.raises(InferenceError, match="deterministic"):
        manifest(seam_mode="model")


def test_a_forgotten_seam_mode_falls_back_to_the_deterministic_draft():
    """Every planner request uses the deterministic transition path."""
    import inspect

    from settlement_planner.inference_client import InferenceClient

    assert inspect.signature(InferenceClient.generate).parameters["seam_mode"].default == "none"
    assert (
        inspect.signature(InferenceClient.build_manifest).parameters["seam_mode"].default
        == "none"
    )


def test_a_draft_request_without_a_region_is_refused_before_it_is_sent():
    # The service would reject it anyway; failing here names the actual cause
    # instead of surfacing as a validation error about a field nobody set.
    # A target without one: manifest()'s default carries a region since every
    # planner request became a draft (w0).
    with pytest.raises(InferenceError, match="draft region"):
        manifest(draft=True, target=geometry())


def test_keep_regions_are_omitted_when_empty():
    document = manifest()

    # Omitted rather than empty, so a server without the feature still accepts
    # a plain request -- the same rule the mod follows.
    assert "keep_regions" not in document["target"]


def test_keep_regions_travel_in_the_manifests_own_frame():
    # With the draft region every planner request needs (w0).
    document = manifest(
        target=geometry(
            draft_offset=(4, 4, 4),
            draft_size=(24, 24, 24),
            keep_regions=[((2, 0, 2), (4, 6, 4))],
        )
    )

    assert document["target"]["keep_regions"] == [{"offset": [2, 0, 2], "size": [4, 6, 4]}]


def test_a_seed_is_sent_only_when_there_is_one():
    assert "seed" not in manifest()["generation"]
    assert manifest(seed=7)["generation"]["seed"] == 7


def test_the_client_never_prints_its_token():
    described = repr(InferenceClient("http://127.0.0.1:8766", token="super-secret"))

    assert "super-secret" not in described
    assert "8766" in described


def test_the_materials_level_is_sent_only_when_it_restricts_something():
    """"any" is what a service does without the field, and one that predates
    the field refuses a manifest that carries it."""
    assert "materials" not in manifest()["generation"]
    assert "materials" not in manifest(materials="any")["generation"]
    assert manifest(materials="survival")["generation"]["materials"] == "survival"
