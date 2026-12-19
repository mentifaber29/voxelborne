"""The planner's HTTP surface.

A localhost control plane for settlements: survey a region, keep a chain of
plan revisions over it, edit the current draft, release it. Generation and
placement are a later stage's job -- this one owns the state everything else
reads.

**Every write goes through the draft rule.** A plan that has been released is
not editable, and an attempt to edit one gets told to cut a new revision rather
than being quietly allowed. That is what makes the geometry a build was
generated for the same geometry it gets placed into.

Reads are the source of truth and the SSE stream is a nudge, exactly as in the
sibling inference service. A UI that misses an event and refetches is correct;
a UI that trusts the stream and never refetches is not, which is why the
resync event exists.
"""
from __future__ import annotations

import logging
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from starlette.datastructures import Headers

from building_inference.api.browser_guard import BrowserGuard, Refusal

from settlement_planner.service.config import PlannerSettings, get_settings
from settlement_planner.service.events import EventBus
from settlement_planner.service.helpers import (
    _default_inference_client,
    _default_world_client,
)
from settlement_planner.service.owner_budget import OwnerBudget
from settlement_planner.service.orchestrator import Orchestrator
from settlement_planner.service.routers import ALL as ROUTERS
from settlement_planner.service.store import BlobStore, PlannerStore
from settlement_planner.service.towns import Towns
from settlement_planner.service.world_relay import RoutedWorld, WorldRelay

LOGGER = logging.getLogger("pipeline.planner.service")


def create_app(
    settings: PlannerSettings | None = None,
    *,
    world_client=None,
    inference_client=None,
    llm=None,
    run_orchestrator: bool = True,
) -> FastAPI:
    """Build the app.

    ``world_client``, ``inference_client`` and ``llm`` are injectable so the
    whole service can be exercised against synthetic terrain with no Minecraft,
    no GPU and no paid API call anywhere -- which is the only way most of this
    gets tested at all. ``run_orchestrator=False`` keeps the worker from
    starting, so a test can drive ``run_once`` itself and see one build at a
    time.

    Everything the routes need is put on ``app.state`` here and read back off
    the request there. That is the whole seam: the routers are plain modules
    under ``routers/`` and close over nothing, so a route can be found by the
    URL it serves rather than by scrolling.
    """
    resolved = settings or get_settings()

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        store = PlannerStore(
            resolved.resolved_database_path(), BlobStore(resolved.blob_dir())
        )
        store.default_materials = resolved.default_materials()
        await store.open()
        app.state.store = store
        app.state.bus = EventBus()
        app.state.settings = resolved
        app.state.world_client = world_client
        app.state.llm = llm
        app.state.owner_budget = OwnerBudget(resolved.owner_budget_url)
        # ct1: a town's district has its ground read by the agents that stand in it
        # (they fetch the questions here); every other settlement by the one world API.
        app.state.world_relay = WorldRelay(timeout_seconds=resolved.world_relay_timeout_seconds)
        app.state.towns = Towns(app, app.state.world_relay)
        app.state.orchestrator = Orchestrator(
            store,
            app.state.bus,
            world=RoutedWorld(world_client or _default_world_client(resolved), app.state.world_relay),
            inference=inference_client or _default_inference_client(resolved),
            max_parallel_builds=resolved.max_parallel_builds,
            terraform_cleanup_halo=resolved.terraform_cleanup_halo,
            terraform_tree_capture_halo=resolved.terraform_tree_capture_halo,
            terraform_subsurface_depth=resolved.terraform_subsurface_depth,
            terraform_canopy_clearance=resolved.terraform_canopy_clearance,
            terraform_survey_tolerance=resolved.terraform_survey_tolerance,
            placement=resolved.placement,
            package_poll_seconds=resolved.package_poll_seconds,
            plot_tries=resolved.plot_tries,
            plot_retry_seconds=resolved.plot_retry_seconds,
            owner_budget=app.state.owner_budget,
        )
        await app.state.towns.recover()
        app.state.orchestrator.managers_at_work = app.state.towns.managers_at_work
        # eyes2: an agent's own settlement is built while that agent reads its ground.
        app.state.orchestrator.channel_listening = app.state.world_relay.listening
        if run_orchestrator:
            app.state.orchestrator.start()
        try:
            yield
        finally:
            await app.state.towns.close()
            await app.state.orchestrator.stop()
            # The connection's thread is no daemon: left open it keeps the process from
            # ending wherever something still holds the app (the towns do).
            await store.close()

    # sec2: no interactive docs page (FastAPI's loads its scripts from a CDN into the planner's own
    # origin, which the guard below trusts); the OpenAPI document stays at /openapi.json.
    app = FastAPI(
        title="Settlement Planner",
        version="0.1.0",
        lifespan=lifespan,
        docs_url=None,
        redoc_url=None,
    )
    # sec2: answered under the planner's own names only, and to no other site's page
    # (building_inference/api/browser_guard.py says why and how).
    app.add_middleware(
        BrowserGuard,
        allowed_hosts=resolved.allowed_hosts,
        setting="PIPELINE_PLANNER_ALLOWED_HOSTS",
        answer=_refused,
        service="the planner",
    )
    for module in ROUTERS:
        app.include_router(module.router)


    static_dir = Path(__file__).resolve().parent / "static"
    if static_dir.is_dir():
        app.mount("/static", StaticFiles(directory=static_dir), name="static")

        @app.get("/", include_in_schema=False)
        async def index() -> FileResponse:
            # The UI is a hashed build: its assets can be cached forever, but
            # this page must not be, or a browser holding yesterday's copy asks
            # for asset names that no longer exist and renders nothing.
            return FileResponse(
                static_dir / "index.html",
                headers={"Cache-Control": "no-cache"},
            )

    return app


def _refused(refusal: Refusal, _headers: Headers) -> JSONResponse:
    """A refusal of the guard in the planner's own shape: ``detail``, as its other errors."""
    return JSONResponse({"detail": refusal.detail}, status_code=refusal.status)


def configure_logging(level: str) -> None:
    """Give the ``pipeline.*`` loggers a handler, at the CLI entry point only.

    Not at import time and not in :func:`create_app`: configuring logging is
    the application's decision, and a library that did it on import would
    quietly take over the configuration of whatever embedded it -- including
    the test run, where the captured output is the assertion.

    Uvicorn configures its own loggers and leaves the root alone, so without
    this the planner's own INFO lines would go nowhere and its warnings would
    reach stderr only through the last-resort handler.
    """
    resolved = getattr(logging, str(level).strip().upper(), logging.INFO)
    logging.basicConfig(
        level=resolved,
        format="%(asctime)s %(levelname)-8s %(name)s  %(message)s",
        datefmt="%H:%M:%S",
    )
    logging.getLogger("pipeline").setLevel(resolved)


def run() -> None:
    """CLI entry point: ``python -m settlement_planner.service.app``."""
    import uvicorn

    settings = get_settings()
    configure_logging(settings.log_level)
    uvicorn.run(
        create_app(settings),
        host=settings.host,
        port=settings.port,
        log_level="info",
    )

