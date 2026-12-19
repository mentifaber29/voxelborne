from __future__ import annotations

import asyncio
import hashlib
import json
import logging
from collections import defaultdict
from datetime import timedelta
from uuid import uuid4

from building_inference.config import Settings
from building_inference.domain import (
    GenerationManifest,
    JobRecord,
    JobStatus,
    TERMINAL_STATUSES,
    utc_now,
)
from building_inference.errors import Problem
from building_inference.event_notifier import EventNotifier
from building_inference.ports import (
    BlobStorage,
    GenerationArtifacts,
    JobRepository,
    ModelBackend,
    accepts_keyword,
)
from building_inference.schematic import validate_schematic_envelope

logger = logging.getLogger("building_inference")





class GenerationService:
    def __init__(
        self,
        settings: Settings,
        repository: JobRepository,
        storage: BlobStorage,
        backend: ModelBackend,
        notifier: EventNotifier,
    ) -> None:
        self.settings = settings
        self.repository = repository
        self.storage = storage
        self.backend = backend
        self.notifier = notifier
        # `on_usage` is an additive port field, so a backend written before it
        # existed must keep working untouched -- that is the whole meaning of
        # "additive". Checked once here rather than guessed per call.
        self._backend_takes_usage = accepts_keyword(backend.generate, "on_usage")
        self._tasks: dict[str, asyncio.Task[None]] = {}
        self._job_locks: defaultdict[str, asyncio.Lock] = defaultdict(asyncio.Lock)
        self._cleanup_task: asyncio.Task[None] | None = None

    async def start(self) -> None:
        await self.repository.initialize()
        for job in await self.repository.recoverable():
            job = await self.repository.update(
                job.id,
                status=JobStatus.QUEUED,
                phase="recovered_after_restart",
                progress=None,
            )
            await self._event(job, "status")
            self._spawn(job.id)
        self._cleanup_task = asyncio.create_task(self._cleanup_loop(), name="result-cleanup")

    async def stop(self) -> None:
        tasks = list(self._tasks.values())
        if self._cleanup_task is not None:
            self._cleanup_task.cancel()
            tasks.append(self._cleanup_task)
        for task in self._tasks.values():
            task.cancel()
        if tasks:
            await asyncio.gather(*tasks, return_exceptions=True)
        await self.repository.close()

    async def create(
        self,
        *,
        manifest: GenerationManifest,
        context: bytes,
        owner_key: str,
        idempotency_key: str,
    ) -> tuple[JobRecord, bool]:
        if not idempotency_key or len(idempotency_key) > 128:
            raise Problem(400, "invalid_idempotency_key", "Invalid idempotency key", "Idempotency-Key is required and must not exceed 128 characters.")
        self._validate_manifest(manifest)
        try:
            validate_schematic_envelope(context, self.settings.max_uncompressed_schematic_bytes)
        except ValueError as exception:
            raise Problem(422, "invalid_schematic", "Invalid context schematic", str(exception)) from exception

        context_sha256 = hashlib.sha256(context).hexdigest()
        if context_sha256 != manifest.context.sha256:
            raise Problem(422, "context_hash_mismatch", "Context hash mismatch", "The context.schem SHA-256 does not match the request manifest.")

        canonical_manifest = json.dumps(manifest.model_dump(mode="json"), sort_keys=True, separators=(",", ":"))
        request_hash = hashlib.sha256((canonical_manifest + ":" + context_sha256).encode()).hexdigest()
        existing = await self.repository.get_by_idempotency(owner_key, idempotency_key)
        if existing is not None:
            if existing.request_hash != request_hash:
                raise Problem(409, "idempotency_conflict", "Idempotency conflict", "This Idempotency-Key was already used for a different request.")
            return existing, False

        if await self.repository.count_active(owner_key) >= self.settings.max_concurrent_jobs_per_key:
            raise Problem(
                429,
                "quota_exceeded",
                "Concurrent job quota exceeded",
                f"At most {self.settings.max_concurrent_jobs_per_key} generation jobs may run concurrently.",
                retryable=True,
                headers={"Retry-After": "2"},
            )

        now = utc_now()
        job_id = "gen_" + uuid4().hex
        context_key = f"jobs/{job_id}/context.schem"
        await self.storage.put(context_key, context)
        job = JobRecord(
            id=job_id,
            request_id=str(manifest.request_id),
            owner_key=owner_key,
            idempotency_key=idempotency_key,
            request_hash=request_hash,
            manifest_json=canonical_manifest,
            context_key=context_key,
            status=JobStatus.QUEUED,
            phase="accepted",
            progress=0.0,
            result_key=None,
            result_sha256=None,
            result_bytes=None,
            draft_key=None,
            draft_sha256=None,
            draft_bytes=None,
            error_code=None,
            error_detail=None,
            error_retryable=False,
            cancellation_requested=False,
            created_at=now,
            updated_at=now,
            expires_at=None,
        )
        await self.repository.create(job)
        await self._event(job, "status")
        self._spawn(job.id)
        return job, True

    async def get_owned(self, job_id: str, owner_key: str) -> JobRecord:
        job = await self.repository.get(job_id)
        if job is None or job.owner_key != owner_key:
            raise Problem(404, "job_not_found", "Job not found", "The generation job does not exist.")
        return job

    async def cancel(self, job_id: str, owner_key: str) -> JobRecord:
        async with self._job_locks[job_id]:
            job = await self.get_owned(job_id, owner_key)
            if job.status in TERMINAL_STATUSES:
                return job
            job = await self.repository.update(
                job.id,
                status=JobStatus.CANCELLED,
                phase=None,
                cancellation_requested=True,
            )
            await self._event(job, "status")
        context_key = job.context_key
        task = self._tasks.get(job.id)
        if task is not None:
            task.cancel()
        await self.storage.delete(context_key)
        return job

    async def result(self, job_id: str, owner_key: str) -> tuple[JobRecord, bytes]:
        job = await self.get_owned(job_id, owner_key)
        if job.status == JobStatus.EXPIRED:
            raise Problem(410, "result_expired", "Result expired", "The generated schematic is no longer retained.")
        if job.status != JobStatus.SUCCEEDED or job.result_key is None:
            raise Problem(409, "result_not_ready", "Result not ready", f"The generation job is {job.status.value}.", retryable=not job.terminal)
        try:
            return job, await self.storage.get(job.result_key)
        except FileNotFoundError as exception:
            raise Problem(410, "result_expired", "Result expired", "The generated schematic is no longer available.") from exception

    async def draft(self, job_id: str, owner_key: str) -> tuple[JobRecord, bytes]:
        """An optional secondary draft artifact from an injected backend."""
        job = await self.get_owned(job_id, owner_key)
        if job.status == JobStatus.EXPIRED:
            raise Problem(410, "result_expired", "Result expired", "The generated schematic is no longer retained.")
        if job.status != JobStatus.SUCCEEDED:
            raise Problem(409, "result_not_ready", "Result not ready", f"The generation job is {job.status.value}.", retryable=not job.terminal)
        if job.draft_key is None:
            raise Problem(
                404,
                "draft_not_available",
                "No draft artifact",
                "This job has no LLM draft artifact. The draft stage either did not run for this "
                "request or the backend was not configured to expose it.",
            )
        try:
            return job, await self.storage.get(job.draft_key)
        except FileNotFoundError as exception:
            raise Problem(410, "result_expired", "Result expired", "The draft schematic is no longer available.") from exception

    def _usable_draft(self, job_id: str, draft: bytes | None) -> bytes | None:
        """Validate the optional debug artifact; a bad one is dropped, not fatal.

        The draft is a developer aid, so it must never turn a good generation
        into a failed job -- it is checked against the same envelope and size
        limits as the result and simply omitted when it does not hold up.
        """
        if not draft:
            return None
        try:
            if len(draft) > self.settings.max_result_bytes:
                raise ValueError(f"draft exceeds max_result_bytes ({len(draft)} bytes)")
            validate_schematic_envelope(draft, self.settings.max_uncompressed_schematic_bytes)
        except ValueError as exception:
            logger.warning("dropping unusable draft artifact for job %s: %s", job_id, exception)
            return None
        return draft

    def _validate_manifest(self, manifest: GenerationManifest) -> None:
        if bool(getattr(self.backend, "requires_draft", False)) and (
            not manifest.generation.draft or manifest.target.draft_region is None
        ):
            raise Problem(
                422,
                "unsupported_feature",
                "Draft generation is required",
                "This service accepts only generation.draft=true with a target.draft_region.",
            )
        if manifest.palette.id != self.settings.palette_id or manifest.palette.version != self.settings.palette_version:
            raise Problem(422, "palette_mismatch", "Palette mismatch", f"Expected palette {self.settings.palette_id}:{self.settings.palette_version}.")
        if manifest.target_volume > self.settings.max_target_volume:
            raise Problem(422, "target_too_large", "Target is too large", f"Target volume exceeds {self.settings.max_target_volume} blocks.")
        context_volume = manifest.context.size[0] * manifest.context.size[1] * manifest.context.size[2]
        if context_volume > self.settings.max_context_volume:
            raise Problem(422, "context_too_large", "Context is too large", f"Context volume exceeds {self.settings.max_context_volume} blocks.")
        if max(manifest.context.margins.model_dump().values()) > self.settings.max_context_margin:
            raise Problem(422, "context_margin_too_large", "Context margin is too large", f"Context margins may not exceed {self.settings.max_context_margin} blocks.")
        if len(manifest.target.keep_regions) > self.settings.max_keep_regions:
            raise Problem(
                422,
                "too_many_keep_regions",
                "Too many keep regions",
                f"At most {self.settings.max_keep_regions} keep regions are allowed per request.",
            )

    def _spawn(self, job_id: str) -> None:
        if job_id in self._tasks:
            return
        task = asyncio.create_task(self._run(job_id), name=f"generation-{job_id}")
        self._tasks[job_id] = task
        task.add_done_callback(lambda _: self._tasks.pop(job_id, None))

    async def _run(self, job_id: str) -> None:
        try:
            async with self._job_locks[job_id]:
                job = await self.repository.get(job_id)
                if job is None or job.terminal:
                    return
                manifest = GenerationManifest.model_validate_json(job.manifest_json)
                context_schematic = await self.storage.get(job.context_key)
                job = await self.repository.update(job.id, status=JobStatus.RUNNING, phase="validating", progress=0.02)
                await self._event(job, "status")

            async def progress(phase: str, value: float | None) -> None:
                async with self._job_locks[job_id]:
                    current = await self.repository.get(job_id)
                    if current is None or current.terminal:
                        raise asyncio.CancelledError
                    updated = await self.repository.update(job_id, phase=phase, progress=value)
                    await self._event(updated, "progress")

            async def record_usage(spent) -> None:
                """Persist what a paid stage cost, the moment it costs it.

                Not in the success path: money is spent before anyone knows
                whether the job will succeed, and a client with a token budget
                that only sees successful jobs can spend without limit as long
                as it keeps failing. Measured against a real provider before
                this existed: a settlement reported 64,615 tokens while 151,433
                had actually been paid for.
                """
                async with self._job_locks[job_id]:
                    current = await self.repository.get(job.id)
                    if current is None:
                        return
                    await self.repository.update(
                        job.id,
                        usage_model=spent.model,
                        usage_input_tokens=int(spent.input_tokens),
                        usage_output_tokens=int(spent.output_tokens),
                        usage_cache_read_tokens=int(spent.cache_read_tokens),
                        usage_cache_write_tokens=int(spent.cache_write_tokens),
                    )

            extra = {"on_usage": record_usage} if self._backend_takes_usage else {}
            artifacts = GenerationArtifacts.of(
                await self.backend.generate(
                    job_id=job.id,
                    manifest=manifest,
                    context_schematic=context_schematic,
                    progress=progress,
                    **extra,
                )
            )
            result = artifacts.schematic
            if not result or len(result) > self.settings.max_result_bytes:
                raise ValueError("backend returned an empty or oversized schematic")
            validate_schematic_envelope(result, self.settings.max_uncompressed_schematic_bytes)
            draft = self._usable_draft(job.id, artifacts.draft)
            async with self._job_locks[job_id]:
                current = await self.repository.get(job.id)
                if current is None or current.status == JobStatus.CANCELLED:
                    return
                result_key = f"jobs/{job.id}/result.schem"
                result_sha256 = hashlib.sha256(result).hexdigest()
                await self.storage.put(result_key, result)
                draft_changes: dict[str, object] = {}
                if draft is not None:
                    draft_key = f"jobs/{job.id}/draft.schem"
                    await self.storage.put(draft_key, draft)
                    draft_changes = {
                        "draft_key": draft_key,
                        "draft_sha256": hashlib.sha256(draft).hexdigest(),
                        "draft_bytes": len(draft),
                    }
                usage_changes: dict[str, object] = {}
                if artifacts.usage is not None:
                    # Recorded on the job rather than only logged, because a
                    # client that submits a hundred buildings has to be able to
                    # stop before the bill rather than read it afterwards.
                    usage_changes = {
                        "usage_model": artifacts.usage.model,
                        "usage_input_tokens": int(artifacts.usage.input_tokens),
                        "usage_output_tokens": int(artifacts.usage.output_tokens),
                        "usage_cache_read_tokens": int(artifacts.usage.cache_read_tokens),
                        "usage_cache_write_tokens": int(artifacts.usage.cache_write_tokens),
                    }
                completed = await self.repository.update(
                    job.id,
                    status=JobStatus.SUCCEEDED,
                    phase=None,
                    progress=1.0,
                    result_key=result_key,
                    result_sha256=result_sha256,
                    result_bytes=len(result),
                    **draft_changes,
                    **usage_changes,
                    expires_at=utc_now() + timedelta(seconds=self.settings.result_ttl_seconds),
                )
                await self._event(completed, "result_ready")
                await self.storage.delete(job.context_key)
        except asyncio.CancelledError:
            return
        except Exception as exception:
            async with self._job_locks[job_id]:
                current = await self.repository.get(job_id)
                if current is not None and not current.terminal:
                    failed = await self.repository.update(
                        job_id,
                        status=JobStatus.FAILED,
                        phase=None,
                        error_code="generation_failed",
                        error_detail=str(exception) or exception.__class__.__name__,
                        error_retryable=False,
                    )
                    await self._event(failed, "error")
                    await self.storage.delete(current.context_key)

    async def _event(self, job: JobRecord, event_type: str) -> None:
        data = job_document(job)
        await self.repository.append_event(job.id, event_type, data)
        self.notifier.publish(job.id)

    async def _cleanup_loop(self) -> None:
        try:
            while True:
                await asyncio.sleep(self.settings.cleanup_interval_seconds)
                for job in await self.repository.expired_results():
                    async with self._job_locks[job.id]:
                        if job.result_key is not None:
                            await self.storage.delete(job.result_key)
                        # The debug draft shares the result's retention.
                        if job.draft_key is not None:
                            await self.storage.delete(job.draft_key)
                        expired = await self.repository.update(
                            job.id,
                            status=JobStatus.EXPIRED,
                            phase=None,
                            result_key=None,
                            draft_key=None,
                        )
                        await self._event(expired, "status")
        except asyncio.CancelledError:
            return


def job_document(job: JobRecord) -> dict[str, object]:
    document: dict[str, object] = {
        "job_id": job.id,
        "request_id": job.request_id,
        "status": job.status.value,
        "phase": job.phase,
        "progress": job.progress,
        "created_at": job.created_at.isoformat(),
        "updated_at": job.updated_at.isoformat(),
        "links": {
            "self": f"/v1/generations/{job.id}",
            "events": f"/v1/generations/{job.id}/events",
            "result": f"/v1/generations/{job.id}/result",
        },
    }
    if job.result_key is not None:
        document["result"] = {
            "href": f"/v1/generations/{job.id}/result",
            "content_type": "application/x-sponge-schematic",
            "bytes": job.result_bytes,
            "sha256": job.result_sha256,
        }
    # Additive and optional: present only when the backend exposed the composed
    # draft input, so an older client keeps working unchanged.
    if job.draft_key is not None:
        document["draft"] = {
            "href": f"/v1/generations/{job.id}/draft",
            "content_type": "application/x-sponge-schematic",
            "bytes": job.draft_bytes,
            "sha256": job.draft_sha256,
        }
    # Additive and optional, like `draft`. Present only when a paid stage
    # actually ran: a cache hit and a direct request both spent nothing, and
    # reporting zero tokens would be indistinguishable from spending zero.
    # Survives result expiry on purpose -- the schematic is disposable, what it
    # cost is the accounting record.
    if job.usage_model is not None:
        cache_read = int(job.usage_cache_read_tokens or 0)
        cache_write = int(job.usage_cache_write_tokens or 0)
        uncached = int(job.usage_input_tokens or 0)
        prompt_tokens = uncached + cache_read + cache_write
        document["usage"] = {
            "model": job.usage_model,
            "input_tokens": job.usage_input_tokens,
            "output_tokens": job.usage_output_tokens,
            "total_tokens": uncached + int(job.usage_output_tokens or 0),
            # `input_tokens` is the uncached remainder, so a client that wants
            # the size of the prompt has to be told the cached parts too --
            # otherwise a warm cache looks like a shrinking prompt.
            "cache_read_tokens": cache_read,
            "cache_write_tokens": cache_write,
            "prompt_tokens": prompt_tokens,
            "cache_hit_rate": round(cache_read / prompt_tokens, 6) if prompt_tokens else 0.0,
        }
    if job.error_code is not None:
        document["error"] = {
            "code": job.error_code,
            "detail": job.error_detail,
            "retryable": job.error_retryable,
        }
    return document
