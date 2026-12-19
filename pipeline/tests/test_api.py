from __future__ import annotations

import asyncio
import hashlib
import json
from pathlib import Path
from uuid import uuid4

import httpx
import pytest

from building_inference.api.app import create_app
from building_inference.config import Settings
from building_inference.local_backend import LocalPlaceholderBackend
from building_inference.ports import GenerationArtifacts, GenerationUsage
from building_inference.schematic import (
    make_placeholder_schematic,
    read_sponge_schematic,
    write_sponge_schematic,
)


def manifest(context: bytes) -> dict[str, object]:
    return {
        "protocol_version": "1.0",
        "request_id": str(uuid4()),
        "client": {"mod_version": "0.1.0", "minecraft_version": "1.20.1"},
        "minecraft_data_version": 3465,
        "generation": {
            "prompt": "small tower",
            "labels": ["tower"],
            "seed": None,
            "temperature": 1.0,
        },
        "palette": {"id": "vanilla-300", "version": "1"},
        "target": {
            "offset": [1, 1, 1],
            "size": [2, 2, 2],
            "replacement_mode": "replace_all_in_target",
            "include_air": True,
        },
        "context": {
            "size": [4, 4, 4],
            "margins": {"west": 1, "east": 1, "down": 1, "up": 1, "north": 1, "south": 1},
            "sha256": hashlib.sha256(context).hexdigest(),
            "include_entities": False,
            "include_block_entities": False,
        },
    }


@pytest.fixture
def settings(tmp_path: Path) -> Settings:
    return Settings(
        _env_file=None,
        data_dir=tmp_path / "data",
        database_path=tmp_path / "data" / "jobs.sqlite3",
        local_backend_delay_seconds=0.02,
        cleanup_interval_seconds=60,
        sse_heartbeat_seconds=0.02,
    )


def placeholder_app(settings: Settings):
    return create_app(
        settings,
        backend=LocalPlaceholderBackend(
            settings.local_backend_delay_seconds,
            settings.max_uncompressed_schematic_bytes,
        ),
    )


@pytest.mark.asyncio
async def test_submit_idempotency_sse_and_result(settings: Settings) -> None:
    app = placeholder_app(settings)
    context = make_placeholder_schematic(4, 4, 4, 3465)
    request = manifest(context)
    files = {
        "request": ("request.json", json.dumps(request), "application/json"),
        "context": ("context.schem", context, "application/x-sponge-schematic"),
    }
    headers = {"Idempotency-Key": str(request["request_id"])}

    async with app.router.lifespan_context(app):
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
            capabilities = await client.get("/v1/capabilities")
            assert capabilities.status_code == 200
            assert capabilities.json()["features"]["sse"] is True
            assert capabilities.json()["features"]["temperature"] is False
            assert capabilities.json()["limits"]["min_temperature"] == 0.0
            assert capabilities.json()["limits"]["max_temperature"] == 2.0
            assert capabilities.json()["limits"]["max_concurrent_jobs_per_key"] == 6
            assert capabilities.json()["features"]["llm_draft"] is False

            accepted = await client.post("/v1/generations", files=files, headers=headers)
            assert accepted.status_code == 202
            job_id = accepted.json()["job_id"]
            replayed = await client.post("/v1/generations", files=files, headers=headers)
            assert replayed.status_code == 202
            assert replayed.json()["job_id"] == job_id
            assert replayed.headers["Idempotency-Replayed"] == "true"

            for _ in range(100):
                status = await client.get(f"/v1/generations/{job_id}")
                if status.json()["status"] == "succeeded":
                    break
                await asyncio.sleep(0.01)
            assert status.json()["status"] == "succeeded"

            events = await client.get(f"/v1/generations/{job_id}/events")
            assert events.status_code == 200
            assert "event: progress" in events.text
            assert "event: result_ready" in events.text
            event_ids = [int(line.removeprefix("id: ")) for line in events.text.splitlines() if line.startswith("id: ")]
            resumed = await client.get(
                f"/v1/generations/{job_id}/events",
                headers={"Last-Event-ID": str(event_ids[0])},
            )
            assert f"id: {event_ids[0]}\n" not in resumed.text
            assert "event: result_ready" in resumed.text

            result = await client.get(f"/v1/generations/{job_id}/result")
            assert result.status_code == 200
            assert result.content[:2] == b"\x1f\x8b"
            assert result.headers["content-type"].startswith("application/x-sponge-schematic")


class DraftArtifactBackend(LocalPlaceholderBackend):
    """Placeholder backend that also returns a raw draft artifact."""

    DRAFT_DATA_VERSION = 3466

    @property
    def llm_draft_active(self) -> bool:
        return True

    @property
    def draft_artifact_active(self) -> bool:
        return True

    async def generate(self, **kwargs):
        schematic = await super().generate(**kwargs)
        manifest = kwargs["manifest"]
        draft = make_placeholder_schematic(*manifest.target.size, self.DRAFT_DATA_VERSION)
        return GenerationArtifacts(schematic=schematic, draft=draft)


class UsageReportingBackend(LocalPlaceholderBackend):
    """Placeholder backend that reports what a paid stage would have cost."""

    @property
    def llm_draft_active(self) -> bool:
        return True

    @property
    def usage_reporting_active(self) -> bool:
        return True

    async def generate(self, **kwargs):
        schematic = await super().generate(**kwargs)
        return GenerationArtifacts(
            schematic=schematic,
            usage=GenerationUsage(
                model="test-model",
                input_tokens=1234,
                output_tokens=567,
                cache_read_tokens=8_000,
                cache_write_tokens=766,
            ),
        )


async def _run_to_success(client: httpx.AsyncClient, context: bytes) -> dict[str, object]:
    request = manifest(context)
    accepted = await client.post(
        "/v1/generations",
        files={
            "request": ("request.json", json.dumps(request), "application/json"),
            "context": ("context.schem", context, "application/x-sponge-schematic"),
        },
        headers={"Idempotency-Key": str(request["request_id"])},
    )
    assert accepted.status_code == 202, accepted.text
    job_id = accepted.json()["job_id"]
    for _ in range(200):
        status = await client.get(f"/v1/generations/{job_id}")
        if status.json()["status"] in ("succeeded", "failed"):
            break
        await asyncio.sleep(0.01)
    assert status.json()["status"] == "succeeded", status.text
    return status.json()


@pytest.mark.asyncio
async def test_draft_artifact_is_offered_next_to_the_result(settings: Settings) -> None:
    """Developer switch: a finished job serves draft and result side by side."""
    backend = DraftArtifactBackend(
        settings.local_backend_delay_seconds,
        settings.max_uncompressed_schematic_bytes,
    )
    app = create_app(settings, backend=backend)
    context = make_placeholder_schematic(4, 4, 4, 3465)

    async with app.router.lifespan_context(app):
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
            capabilities = await client.get("/v1/capabilities")
            assert capabilities.json()["features"]["draft_artifact"] is True

            document = await _run_to_success(client, context)
            job_id = document["job_id"]
            assert document["draft"]["href"] == f"/v1/generations/{job_id}/draft"
            assert document["draft"]["content_type"] == "application/x-sponge-schematic"
            assert document["draft"]["bytes"] > 0
            assert document["draft"]["sha256"] != document["result"]["sha256"]

            draft = await client.get(f"/v1/generations/{job_id}/draft")
            assert draft.status_code == 200
            assert draft.headers["content-type"].startswith("application/x-sponge-schematic")
            assert draft.headers["X-Content-SHA256"] == document["draft"]["sha256"]
            assert hashlib.sha256(draft.content).hexdigest() == document["draft"]["sha256"]

            result = await client.get(f"/v1/generations/{job_id}/result")
            assert result.content != draft.content
            # Same dimensions as the result, so the mod can swap them in place.
            drafted = read_sponge_schematic(draft.content, settings.max_uncompressed_schematic_bytes)
            generated = read_sponge_schematic(result.content, settings.max_uncompressed_schematic_bytes)
            assert (drafted.width, drafted.height, drafted.length) == (
                generated.width,
                generated.height,
                generated.length,
            )
            assert drafted.data_version == DraftArtifactBackend.DRAFT_DATA_VERSION


@pytest.mark.asyncio
async def test_a_job_that_spent_tokens_reports_them(settings: Settings) -> None:
    """A client submitting many jobs has to be able to stop before the bill."""
    backend = UsageReportingBackend(
        settings.local_backend_delay_seconds,
        settings.max_uncompressed_schematic_bytes,
    )
    app = create_app(settings, backend=backend)
    context = make_placeholder_schematic(4, 4, 4, 3465)

    async with app.router.lifespan_context(app):
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
            capabilities = await client.get("/v1/capabilities")
            assert capabilities.json()["features"]["usage_reporting"] is True

            document = await _run_to_success(client, context)
            assert document["usage"] == {
                "model": "test-model",
                "input_tokens": 1234,
                "output_tokens": 567,
                "total_tokens": 1801,
                # input_tokens is the uncached remainder, so the prompt was
                # 10,000 tokens of which 8,000 were read back from the cache.
                "cache_read_tokens": 8_000,
                "cache_write_tokens": 766,
                "prompt_tokens": 10_000,
                "cache_hit_rate": 0.8,
            }


@pytest.mark.asyncio
async def test_a_job_that_spent_nothing_reports_no_usage_at_all(settings: Settings) -> None:
    app = placeholder_app(settings)  # plain placeholder: no paid stage
    context = make_placeholder_schematic(4, 4, 4, 3465)

    async with app.router.lifespan_context(app):
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
            assert (await client.get("/v1/capabilities")).json()["features"]["usage_reporting"] is False
            document = await _run_to_success(client, context)

    # Absence means "spent nothing". A zero would be indistinguishable from a
    # backend that simply does not report, and a budget cannot be built on that.
    assert "usage" not in document


@pytest.mark.asyncio
async def test_usage_outlives_the_result_it_paid_for(settings: Settings) -> None:
    settings.result_ttl_seconds = 0
    settings.cleanup_interval_seconds = 0.05
    backend = UsageReportingBackend(
        settings.local_backend_delay_seconds,
        settings.max_uncompressed_schematic_bytes,
    )
    app = create_app(settings, backend=backend)
    context = make_placeholder_schematic(4, 4, 4, 3465)

    async with app.router.lifespan_context(app):
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
            document = await _run_to_success(client, context)
            job_id = document["job_id"]
            for _ in range(200):
                current = (await client.get(f"/v1/generations/{job_id}")).json()
                if current["status"] == "expired":
                    break
                await asyncio.sleep(0.02)

            # The schematic is disposable; what it cost is the accounting record.
            assert current["status"] == "expired"
            assert "result" not in current
            assert current["usage"]["total_tokens"] == 1801


@pytest.mark.asyncio
async def test_draft_endpoint_without_a_draft_is_a_stable_problem(settings: Settings) -> None:
    app = placeholder_app(settings)  # plain placeholder backend: no draft stage
    context = make_placeholder_schematic(4, 4, 4, 3465)

    async with app.router.lifespan_context(app):
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
            capabilities = await client.get("/v1/capabilities")
            assert capabilities.json()["features"]["draft_artifact"] is False

            document = await _run_to_success(client, context)
            assert "draft" not in document

            missing = await client.get(f"/v1/generations/{document['job_id']}/draft")
            assert missing.status_code == 404
            assert missing.headers["content-type"].startswith("application/problem+json")
            assert missing.json()["code"] == "draft_not_available"


@pytest.mark.asyncio
async def test_draft_artifact_expires_with_the_result(settings: Settings) -> None:
    settings.result_ttl_seconds = 0
    settings.cleanup_interval_seconds = 0.05
    backend = DraftArtifactBackend(
        settings.local_backend_delay_seconds,
        settings.max_uncompressed_schematic_bytes,
    )
    app = create_app(settings, backend=backend)
    context = make_placeholder_schematic(4, 4, 4, 3465)

    async with app.router.lifespan_context(app):
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
            document = await _run_to_success(client, context)
            job_id = document["job_id"]
            draft_blob = settings.data_dir / "blobs" / "jobs" / job_id / "draft.schem"
            assert draft_blob.is_file()

            for _ in range(200):
                status = await client.get(f"/v1/generations/{job_id}")
                if status.json()["status"] == "expired":
                    break
                await asyncio.sleep(0.02)
            assert status.json()["status"] == "expired"
            assert "draft" not in status.json()
            assert not draft_blob.exists()

            expired = await client.get(f"/v1/generations/{job_id}/draft")
            assert expired.status_code == 410
            assert expired.json()["code"] == "result_expired"


@pytest.mark.asyncio
async def test_capabilities_report_configured_llm_draft(settings: Settings) -> None:
    class DraftCapableBackend(LocalPlaceholderBackend):
        @property
        def llm_draft_active(self) -> bool:
            return True

    app = create_app(
        settings,
        backend=DraftCapableBackend(
            settings.local_backend_delay_seconds,
            settings.max_uncompressed_schematic_bytes,
        ),
    )
    async with app.router.lifespan_context(app):
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
            capabilities = await client.get("/v1/capabilities")
    assert capabilities.status_code == 200
    assert capabilities.json()["features"]["llm_draft"] is True


@pytest.mark.asyncio
async def test_cancel_and_manifest_validation(settings: Settings) -> None:
    settings.local_backend_delay_seconds = 0.5
    app = placeholder_app(settings)
    context = make_placeholder_schematic(4, 4, 4, 3465)
    request = manifest(context)

    async with app.router.lifespan_context(app):
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
            accepted = await client.post(
                "/v1/generations",
                files={
                    "request": ("request.json", json.dumps(request), "application/json"),
                    "context": ("context.schem", context, "application/x-sponge-schematic"),
                },
                headers={"Idempotency-Key": str(request["request_id"])},
            )
            job_id = accepted.json()["job_id"]
            cancelled = await client.delete(f"/v1/generations/{job_id}")
            assert cancelled.status_code == 200
            assert cancelled.json()["status"] == "cancelled"

            invalid = manifest(context)
            invalid["palette"] = {"id": "wrong", "version": "1"}
            rejected = await client.post(
                "/v1/generations",
                files={
                    "request": ("request.json", json.dumps(invalid), "application/json"),
                    "context": ("context.schem", context, "application/x-sponge-schematic"),
                },
                headers={"Idempotency-Key": str(invalid["request_id"])},
            )
            assert rejected.status_code == 422
            assert rejected.headers["content-type"].startswith("application/problem+json")
            assert rejected.json()["code"] == "palette_mismatch"


@pytest.mark.asyncio
@pytest.mark.parametrize("temperature", [-0.01, 2.01, "hot"])
async def test_temperature_must_stay_within_public_sampling_range(
    settings: Settings,
    temperature: object,
) -> None:
    app = placeholder_app(settings)
    context = make_placeholder_schematic(4, 4, 4, 3465)
    request = manifest(context)
    request["generation"]["temperature"] = temperature

    async with app.router.lifespan_context(app):
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
            rejected = await client.post(
                "/v1/generations",
                files={
                    "request": ("request.json", json.dumps(request), "application/json"),
                    "context": ("context.schem", context, "application/x-sponge-schematic"),
                },
                headers={"Idempotency-Key": str(request["request_id"])},
            )

    assert rejected.status_code == 422
    assert rejected.json()["code"] == "invalid_manifest"


@pytest.mark.asyncio
async def test_bearer_authentication_and_concurrent_quota(settings: Settings) -> None:
    settings.api_keys = ("server-secret",)
    settings.max_concurrent_jobs_per_key = 1
    settings.local_backend_delay_seconds = 0.5
    app = placeholder_app(settings)
    context = make_placeholder_schematic(4, 4, 4, 3465)

    async with app.router.lifespan_context(app):
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
            first = manifest(context)
            files = {
                "request": ("request.json", json.dumps(first), "application/json"),
                "context": ("context.schem", context, "application/x-sponge-schematic"),
            }
            unauthorized = await client.post(
                "/v1/generations",
                files=files,
                headers={"Idempotency-Key": str(first["request_id"])},
            )
            assert unauthorized.status_code == 401

            auth = {"Authorization": "Bearer server-secret", "Idempotency-Key": str(first["request_id"])}
            accepted = await client.post("/v1/generations", files=files, headers=auth)
            assert accepted.status_code == 202

            second = manifest(context)
            limited = await client.post(
                "/v1/generations",
                files={
                    "request": ("request.json", json.dumps(second), "application/json"),
                    "context": ("context.schem", context, "application/x-sponge-schematic"),
                },
                headers={"Authorization": "Bearer server-secret", "Idempotency-Key": str(second["request_id"])},
            )
            assert limited.status_code == 429
            assert limited.json()["code"] == "quota_exceeded"
            assert limited.headers["Retry-After"] == "2"

            await client.delete(
                f"/v1/generations/{accepted.json()['job_id']}",
                headers={"Authorization": "Bearer server-secret"},
            )


@pytest.mark.asyncio
async def test_keep_regions_validation_and_placeholder_copy(settings: Settings) -> None:
    app = placeholder_app(settings)

    # Distinctive context content the placeholder shell can never produce, so
    # the copied keep voxels are unambiguously attributable to the context.
    context_palette = ["minecraft:oak_planks", "minecraft:red_wool"]
    context_data = [
        (x + y + z) & 1
        for y in range(4)
        for z in range(4)
        for x in range(4)
    ]
    context = write_sponge_schematic(4, 4, 4, 3465, context_palette, context_data)

    def request_with_regions(regions: list[dict[str, object]]) -> dict[str, object]:
        request = manifest(context)
        request["target"]["keep_regions"] = regions
        return request

    def files_for(request: dict[str, object]) -> dict[str, tuple[str, object, str]]:
        return {
            "request": ("request.json", json.dumps(request), "application/json"),
            "context": ("context.schem", context, "application/x-sponge-schematic"),
        }

    async with app.router.lifespan_context(app):
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
            capabilities = (await client.get("/v1/capabilities")).json()
            assert capabilities["features"]["keep_regions"] is True
            assert capabilities["limits"]["max_keep_regions"] == settings.max_keep_regions
            assert capabilities["limits"]["generation_alignment"] == 1

            outside = request_with_regions([{"offset": [1, 0, 0], "size": [2, 1, 1]}])
            rejected = await client.post(
                "/v1/generations",
                files=files_for(outside),
                headers={"Idempotency-Key": str(outside["request_id"])},
            )
            assert rejected.status_code == 422
            assert rejected.json()["code"] == "invalid_manifest"
            assert "keep region" in rejected.json()["detail"]

            too_many = request_with_regions(
                [{"offset": [0, 0, 0], "size": [1, 1, 1]}] * (settings.max_keep_regions + 1)
            )
            rejected = await client.post(
                "/v1/generations",
                files=files_for(too_many),
                headers={"Idempotency-Key": str(too_many["request_id"])},
            )
            assert rejected.status_code == 422
            assert rejected.json()["code"] == "too_many_keep_regions"

            # Happy path: keep voxels come back bit-identical to the context.
            request = request_with_regions([{"offset": [0, 0, 0], "size": [1, 2, 2]}])
            accepted = await client.post(
                "/v1/generations",
                files=files_for(request),
                headers={"Idempotency-Key": str(request["request_id"])},
            )
            assert accepted.status_code == 202, accepted.text
            job_id = accepted.json()["job_id"]

            document = None
            for _ in range(200):
                status = await client.get(f"/v1/generations/{job_id}")
                document = status.json()
                if document["status"] in ("succeeded", "failed"):
                    break
                await asyncio.sleep(0.01)
            assert document is not None and document["status"] == "succeeded", document

            result = await client.get(f"/v1/generations/{job_id}/result")
            assert result.status_code == 200

    decoded = read_sponge_schematic(result.content, 1 << 24)
    original = read_sponge_schematic(context, 1 << 24)
    assert (decoded.width, decoded.height, decoded.length) == (2, 2, 2)
    target_offset = (1, 1, 1)
    for y in range(2):
        for z in range(2):
            # Keep column x=0: copied from the context.
            assert decoded.block_at(0, y, z) == original.block_at(
                target_offset[0] + 0, target_offset[1] + y, target_offset[2] + z
            )
            assert decoded.block_at(0, y, z) in {"minecraft:oak_planks", "minecraft:red_wool"}
            # Generated column x=1: the placeholder brick shell, never context.
            assert decoded.block_at(1, y, z) in {
                "minecraft:stone_bricks",
                "minecraft:mossy_stone_bricks",
            }


class SpendsThenFailsBackend(LocalPlaceholderBackend):
    """Pays for a draft, then dies -- the shape of a real failed generation."""

    @property
    def llm_draft_active(self) -> bool:
        return True

    @property
    def usage_reporting_active(self) -> bool:
        return True

    async def generate(self, **kwargs):
        on_usage = kwargs.get("on_usage")
        if on_usage is not None:
            await on_usage(
                GenerationUsage(model="test-model", input_tokens=13_996, output_tokens=6_414)
            )
        raise RuntimeError("the model fell over after the draft was paid for")


@pytest.mark.asyncio
async def test_a_job_that_failed_after_paying_still_reports_what_it_spent(
    settings: Settings,
) -> None:
    """Otherwise a client with a token budget can spend without limit.

    Measured against a real provider before this existed: a settlement run
    reported 64,615 tokens while 151,433 had actually been paid for. Every
    missing token belonged to a job that failed after its draft came back, and
    a budget that only counts successes never stops such a run.
    """
    backend = SpendsThenFailsBackend(
        settings.local_backend_delay_seconds,
        settings.max_uncompressed_schematic_bytes,
    )
    app = create_app(settings, backend=backend)
    context = make_placeholder_schematic(4, 4, 4, 3465)

    async with app.router.lifespan_context(app):
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
            request = manifest(context)
            accepted = await client.post(
                "/v1/generations",
                files={
                    "request": ("request.json", json.dumps(request), "application/json"),
                    "context": ("context.schem", context, "application/x-sponge-schematic"),
                },
                headers={"Idempotency-Key": str(request["request_id"])},
            )
            job_id = accepted.json()["job_id"]
            for _ in range(300):
                document = (await client.get(f"/v1/generations/{job_id}")).json()
                if document["status"] in ("succeeded", "failed"):
                    break
                await asyncio.sleep(0.01)

    assert document["status"] == "failed"
    # The money is on the record even though nothing was produced.
    assert document["usage"] == {
        "model": "test-model",
        "input_tokens": 13_996,
        "output_tokens": 6_414,
        "total_tokens": 20_410,
        "cache_read_tokens": 0,
        "cache_write_tokens": 0,
        "prompt_tokens": 13_996,
        "cache_hit_rate": 0.0,
    }
