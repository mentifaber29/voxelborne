"""Discovery and the event stream.

`/events` is a nudge, not the truth: a client that misses one and refetches is
correct, which is what `resync` is for.
"""
from __future__ import annotations

from fastapi import APIRouter, Request
from fastapi.responses import StreamingResponse

from settlement_planner.service.deps import (
    bus_of,
    settings_of,
)


from settlement_planner.service.responses import (
    HealthResponse,
)

router = APIRouter(prefix="/api")


@router.get("/health", response_model=HealthResponse, response_model_exclude_unset=True)
async def health(request: Request) -> dict:
    return {
        "status": "ok",
        "service": "settlement-planner",
        "version": request.app.version,
        "worldApi": settings_of(request).world_api_url,
        "inferenceApi": settings_of(request).inference_url,
        "subscribers": bus_of(request).subscriber_count,
        "placement": settings_of(request).placement,
        "defaultMaterials": settings_of(request).default_materials(),
    }


@router.get("/events")
async def events(request: Request, last_event_id: int | None = None):
    header = request.headers.get("last-event-id")
    cursor = last_event_id
    if cursor is None and header:
        try:
            cursor = int(header)
        except ValueError:
            cursor = None
    return StreamingResponse(
        bus_of(request).stream(last_event_id=cursor),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            # Stops the usual proxy buffering that makes SSE arrive in
            # batches; harmless where nothing is proxying.
            "X-Accel-Buffering": "no",
        },
    )
