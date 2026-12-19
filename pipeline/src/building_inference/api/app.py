import asyncio
import hashlib
import json
import secrets
from contextlib import asynccontextmanager
from typing import Annotated
from uuid import uuid4

from fastapi import Depends, FastAPI, File, Header, Request, Response, UploadFile
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse, StreamingResponse
from pydantic import ValidationError
from starlette.datastructures import Headers

from building_inference import __version__
from building_inference.api.browser_guard import BrowserGuard, Refusal
from building_inference.config import Settings, get_settings
from building_inference.domain import (
    MAX_SAMPLING_TEMPERATURE,
    MIN_SAMPLING_TEMPERATURE,
    GenerationManifest,
    TERMINAL_STATUSES,
)
from building_inference.errors import Problem
from building_inference.event_notifier import EventNotifier
from building_inference.draft.backend import DraftBackend
from building_inference.ports import ModelBackend
from building_inference.service import GenerationService, job_document
from building_inference.sqlite_repository import SqliteJobRepository
from building_inference.storage import FileSystemBlobStorage


def create_app(settings: Settings | None = None, backend: ModelBackend | None = None) -> FastAPI:
    settings = settings or get_settings()
    notifier = EventNotifier()
    repository = SqliteJobRepository(settings.database_path)
    storage = FileSystemBlobStorage(settings.data_dir / "blobs")
    backend = backend or _create_backend(settings)
    service = GenerationService(settings, repository, storage, backend, notifier)

    @asynccontextmanager
    async def lifespan(_: FastAPI):
        await service.start()
        try:
            yield
        finally:
            await service.stop()

    app = FastAPI(
        title="Building Inference API",
        version=settings.protocol_version,
        description="Local-first asynchronous generation API for buildings in Minecraft.",
        lifespan=lifespan,
        # sec2: no interactive docs page (FastAPI's loads its scripts from a CDN into this
        # service's own origin); the contract is openapi/building-inference-v1.yaml.
        docs_url=None,
        redoc_url=None,
    )
    # sec2: answered under the service's own names only, and to no other site's page
    # (browser_guard.py says why and how). Before authentication: a page learns nothing of it.
    app.add_middleware(
        BrowserGuard,
        allowed_hosts=settings.allowed_hosts,
        setting="PIPELINE_ALLOWED_HOSTS",
        answer=_refused,
        service="the /v1 service",
    )
    app.state.settings = settings
    app.state.service = service
    app.state.repository = repository
    app.state.notifier = notifier
    app.state.backend = backend

    async def authenticate(authorization: Annotated[str | None, Header()] = None) -> str:
        if not settings.api_keys:
            return "local"
        if authorization is None or not authorization.startswith("Bearer "):
            raise Problem(401, "unauthorized", "Authentication required", "Supply a valid Bearer token.", headers={"WWW-Authenticate": "Bearer"})
        token = authorization.removeprefix("Bearer ").strip()
        if not any(secrets.compare_digest(token, configured) for configured in settings.api_keys):
            raise Problem(401, "unauthorized", "Authentication failed", "The Bearer token is invalid.", headers={"WWW-Authenticate": "Bearer"})
        return hashlib.sha256(token.encode()).hexdigest()

    @app.exception_handler(Problem)
    async def problem_handler(request: Request, exception: Problem) -> JSONResponse:
        return _problem_response(exception, request.headers)

    @app.exception_handler(RequestValidationError)
    async def request_validation_handler(request: Request, exception: RequestValidationError) -> JSONResponse:
        return await problem_handler(
            request,
            Problem(422, "invalid_request", "Invalid request", _validation_detail(exception.errors())),
        )

    @app.get("/v1/health", tags=["service"])
    async def health() -> dict[str, object]:
        return {
            "status": "ok",
            "service_version": __version__,
            "backend": backend.name,
        }

    @app.get("/v1/capabilities", tags=["service"])
    async def capabilities() -> dict[str, object]:
        return {
            "protocol_version": settings.protocol_version,
            "schematic_formats": ["application/x-sponge-schematic"],
            "palette": {
                "id": settings.palette_id,
                "version": settings.palette_version,
            },
            "limits": {
                "max_context_bytes": settings.max_context_bytes,
                "max_target_volume": settings.max_target_volume,
                "max_context_volume": settings.max_context_volume,
                "max_context_margin": settings.max_context_margin,
                "max_keep_regions": settings.max_keep_regions,
                "generation_alignment": settings.generation_alignment,
                "min_temperature": MIN_SAMPLING_TEMPERATURE,
                "max_temperature": MAX_SAMPLING_TEMPERATURE,
                "max_concurrent_jobs_per_key": settings.max_concurrent_jobs_per_key,
            },
            "features": {
                "sse": True,
                "cancellation": True,
                "progress": True,
                "seed": True,
                "keep_regions": True,
                "temperature": False,
                "request_draft": bool(
                    getattr(
                        backend,
                        "request_draft_active",
                        False,
                    )
                ),
                # Optional local main-floor height inside draft_region. Old
                # clients omit it and retain the historical y=0 convention.
                "draft_grade": bool(
                    getattr(
                        backend,
                        "request_draft_active",
                        False,
                    )
                ),
                "draft_entrance": bool(
                    getattr(
                        backend,
                        "request_draft_active",
                        False,
                    )
                ),
                # generation.materials is honoured: said to the drafter and
                # held against its palette. A client that needs a level may
                # only send it to a service that reports this.
                "draft_materials": bool(getattr(backend, "request_draft_active", False)),
                "llm_draft": bool(getattr(backend, "llm_draft_active", False)),
                # Optional compatibility artifact for injected backends.
                "draft_artifact": bool(getattr(backend, "draft_artifact_active", False)),
                # The production path returns the composed LLM draft directly.
                "draft_only": bool(getattr(backend, "draft_only_active", False)),
                # A finished job that spent provider tokens reports them, so a
                # client submitting many jobs can enforce a budget instead of
                # reading the bill afterwards.
                "usage_reporting": bool(getattr(backend, "usage_reporting_active", False)),
            },
        }

    @app.post("/v1/generations", status_code=202, tags=["generation"])
    async def create_generation(
        response: Response,
        owner: Annotated[str, Depends(authenticate)],
        request_part: Annotated[UploadFile, File(alias="request")],
        context: Annotated[UploadFile, File(alias="context")],
        idempotency_key: Annotated[str | None, Header(alias="Idempotency-Key")] = None,
    ) -> dict[str, object]:
        request_bytes = await _read_limited(request_part, 262_144, "request_too_large")
        context_bytes = await _read_limited(context, settings.max_context_bytes, "context_too_large")
        try:
            manifest = GenerationManifest.model_validate_json(request_bytes)
        except ValidationError as exception:
            raise Problem(422, "invalid_manifest", "Invalid generation manifest", _validation_detail(exception.errors())) from exception

        job, created = await service.create(
            manifest=manifest,
            context=context_bytes,
            owner_key=owner,
            idempotency_key=idempotency_key or "",
        )
        response.headers["Location"] = f"/v1/generations/{job.id}"
        response.headers["Retry-After"] = "1"
        response.headers["Idempotency-Replayed"] = "false" if created else "true"
        return job_document(job)

    @app.get("/v1/generations/{job_id}", tags=["generation"])
    async def get_generation(job_id: str, owner: Annotated[str, Depends(authenticate)]) -> dict[str, object]:
        return job_document(await service.get_owned(job_id, owner))

    @app.delete("/v1/generations/{job_id}", tags=["generation"])
    async def cancel_generation(job_id: str, owner: Annotated[str, Depends(authenticate)]) -> dict[str, object]:
        return job_document(await service.cancel(job_id, owner))

    @app.get("/v1/generations/{job_id}/events", tags=["generation"])
    async def generation_events(
        job_id: str,
        request: Request,
        owner: Annotated[str, Depends(authenticate)],
        last_event_id: Annotated[str | None, Header(alias="Last-Event-ID")] = None,
    ) -> StreamingResponse:
        job = await service.get_owned(job_id, owner)
        try:
            cursor = max(0, int(last_event_id or "0"))
        except ValueError as exception:
            raise Problem(400, "invalid_last_event_id", "Invalid Last-Event-ID", "Last-Event-ID must be an integer.") from exception

        async def stream():
            nonlocal cursor, job
            yield "retry: 1000\n\n"
            async with notifier.subscribe(job_id) as wakeups:
                while True:
                    events = await repository.list_events(job_id, cursor)
                    for event in events:
                        cursor = event.id
                        data = json.dumps(event.data, separators=(",", ":"))
                        yield f"id: {event.id}\nevent: {event.type}\ndata: {data}\n\n"
                    job = await service.get_owned(job_id, owner)
                    if job.status in TERMINAL_STATUSES:
                        return
                    if await request.is_disconnected():
                        return
                    try:
                        await asyncio.wait_for(wakeups.get(), timeout=settings.sse_heartbeat_seconds)
                    except TimeoutError:
                        yield ": heartbeat\n\n"

        return StreamingResponse(
            stream(),
            media_type="text/event-stream",
            headers={
                "Cache-Control": "no-cache",
                "Connection": "keep-alive",
                "X-Accel-Buffering": "no",
            },
        )

    @app.get("/v1/generations/{job_id}/result", tags=["generation"])
    async def generation_result(job_id: str, owner: Annotated[str, Depends(authenticate)]) -> Response:
        job, value = await service.result(job_id, owner)
        return Response(
            content=value,
            media_type="application/x-sponge-schematic",
            headers={
                "Content-Disposition": f'attachment; filename="{job.id}.schem"',
                "ETag": f'"{job.result_sha256}"',
                "X-Content-SHA256": job.result_sha256 or "",
            },
        )

    @app.get("/v1/generations/{job_id}/draft", tags=["generation"])
    async def generation_draft(job_id: str, owner: Annotated[str, Depends(authenticate)]) -> Response:
        """Raw LLM draft in target dimensions; only when the job document lists it."""
        job, value = await service.draft(job_id, owner)
        return Response(
            content=value,
            media_type="application/x-sponge-schematic",
            headers={
                "Content-Disposition": f'attachment; filename="{job.id}-draft.schem"',
                "ETag": f'"{job.draft_sha256}"',
                "X-Content-SHA256": job.draft_sha256 or "",
            },
        )

    return app


def _problem_response(problem: Problem, headers: Headers) -> JSONResponse:
    trace_id = headers.get("X-Request-ID") or "tr_" + uuid4().hex
    return JSONResponse(
        status_code=problem.status,
        content={
            "type": f"/problems/{problem.code}",
            "title": problem.title,
            "status": problem.status,
            "code": problem.code,
            "detail": problem.detail,
            "retryable": problem.retryable,
            "trace_id": trace_id,
        },
        media_type="application/problem+json",
        headers={**problem.headers, "X-Request-ID": trace_id},
    )


def _refused(refusal: Refusal, headers: Headers) -> JSONResponse:
    """A refusal of the guard (sec2) as every other error of the API: a Problem."""
    return _problem_response(Problem(refusal.status, refusal.code, refusal.title, refusal.detail), headers)


def _create_backend(settings: Settings) -> ModelBackend:
    return DraftBackend(
        max_uncompressed_schematic_bytes=settings.max_uncompressed_schematic_bytes,
    )


async def _read_limited(upload: UploadFile, maximum: int, code: str) -> bytes:
    output = bytearray()
    while chunk := await upload.read(min(1024 * 1024, maximum + 1 - len(output))):
        output.extend(chunk)
        if len(output) > maximum:
            raise Problem(413, code, "Upload is too large", f"Upload exceeds {maximum} bytes.")
    if not output:
        raise Problem(400, "empty_upload", "Empty upload", f"Multipart field {upload.filename or 'unknown'} is empty.")
    return bytes(output)


def _validation_detail(errors: list[dict[str, object]]) -> str:
    details: list[str] = []
    for error in errors[:8]:
        location = ".".join(str(part) for part in error.get("loc", ()))
        details.append(f"{location}: {error.get('msg', 'invalid value')}")
    return "; ".join(details) or "Request validation failed."
