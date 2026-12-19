"""Turning a released plan into buildings.

``max_parallel_builds`` workers, each doing one plot at a time::

    queued -> capture (mod) -> submit (/v1) -> result -> apply (mod) -> applied
              \\____ serial ____/   overlaps    \\_____ serial _____/
                                                          |
                                                  snapshot stored here

**Only the middle overlaps, and that is the whole point.** A settlement's wall
clock is spent almost entirely in the draft stage, which is a rate-limited call
to somebody else's API -- not on the GPU, and not in Minecraft. So that is what
runs wide. The two ends stay strictly serial for reasons that did not change:
the mod is one world on one logical server thread, and every placement is a
read/modify/write transaction against that shared world.
Before a generated result is applied, its old capture is compared with a fresh
exact capture. Only blocks the result actually changed are replayed; newer
neighbouring work wins in overlapping seam/terraform halos. The refresh and
apply share the world lock, so no placement can slip between them.

Roads have no remote middle and therefore hold the global world lock across
their complete ``capture -> pave -> apply`` read/modify/write cycle. Their
rectangular boxes may overlap even when their centreline pieces do not, so
serialising only the two individual world calls would still permit stale
captures to restore a neighbouring segment back to grass.

Set ``max_parallel_builds`` from your provider's tokens-per-minute against the
per-building completion ceiling. The planner discovers the inference service's
``max_concurrent_jobs_per_key`` lazily and caps only the remote middle to that
number; the remaining workers wait locally instead of submitting jobs the
service would refuse. A retryable quota response caused by another client is
put back in the queue as temporary backpressure, never marked as a bad plot.

**The budget is checked before each build, never after.** A plan stops as soon
as its recorded spend reaches the budget, and the plot it stopped on stays
queued rather than failing: a budget is a decision about money, not a defect in
the plot. Raise it and the workers resume exactly there.

It can overshoot by at most ``max_parallel_builds`` buildings. That is inherent
rather than a gap: a generation's cost is only known once it has been paid for,
so a ceiling that never overshot would have to refuse every build whose price
it could not know, which is every build. Running N at once multiplies the
bound by N and nothing else. The default is six, chosen for the configured
500k TPM provider tier; lowering it is the same operational decision as
tightening the budget itself.

**The snapshot is the reason this loop exists in the planner at all.** The mod
returns the pre-placement state and forgets it. Storing it against the build
row, before anything else can go wrong, is what makes undo survive both
processes restarting.

**Three world conditions block rather than fail**: not armed, placement
disabled, and the mod not answering at all. None of them is a defect in the
plot, and all three are resolved by a person doing something elsewhere -- so
the plot goes back in the queue and the loop backs off. Failing them instead
would march through a hundred buildings marking every one broken while
Minecraft restarts, and leave a queue nobody wants to sort out by hand.

**Agents as the world** (``placement="agents"``). In survival the planner
still decides every cell -- the foundation, the building, its blend, the
roads -- and the agents replace only the last step: instead of an apply, each
target box becomes a :class:`WorkPackage` that agents claim, build block by
block and report on (``/api/packages``). A building comes as two: its
prepared ground, handed out as soon as it is captured so that agents build it
while the model drafts, and then the draft merged onto the world as the
agents left it. A road is one. The plot stays a preview while its packages
are out and becomes applied when the last is built; a package that fails
fails its plot. A capture waits only for a package still out on the ground
its own plot writes (`_world_clear`, `_site_box`): its draft box and the seam
round it, not the halo it merely reads. So the buildings of a released plan
are all captured, drafted and handed out at once, and agents build them side
by side; only plots whose seams really meet go one after the other. A
package never holds a cell of another building's box. The undo record is the world before the
build began, as in admin mode; undoing it needs placement, which an agents'
world refuses.
"""
from __future__ import annotations

import asyncio
import hashlib
import logging
from contextlib import asynccontextmanager, nullcontext
from dataclasses import replace
from typing import AsyncIterator

import numpy as np

from settlement_planner.inference_client import (
    InferenceClient,
    InferenceError,
    TargetGeometry,
    new_request_id,
)
from settlement_planner.paving import Canvas, pave, road_claim, standing_allowed
from settlement_planner.roads import road_levels
from settlement_planner.service.events import EventBus
from settlement_planner.service.history import boxes_overlap
from settlement_planner.service.models import (
    DISTRICT_NOTE,
    LAID_KINDS,
    OPEN_PACKAGE_STATUSES,
    Build,
    BuildStage,
    PackageKind,
    PackageStatus,
    Plan,
    PlanStatus,
    Plot,
    PlotKind,
    PlotStatus,
    Settlement,
    WorkPackage,
    utcnow,
)
from settlement_planner.service.owner_budget import OwnerBudget, Spend
from settlement_planner.service.world_relay import AGENT_CHANNEL, WORLD_CHANNEL
from settlement_planner.service.store import PlannerStore, new_id
from settlement_planner.service.terrain_io import decode_terrain, encode_terrain
from settlement_planner.site import Terrain
from settlement_planner.town_wall import GATE_HALF
from settlement_planner.walling import raise_wall
from building_inference.draft.block_policy import normalize_materials
from settlement_planner.terraform import (
    NO_GROUND,
    TerraformError,
    TerraformPolicy,
    base_block,
    capture_ground,
    is_vegetation,
    compose_terraform,
    prepare_terraform_capture,
    plan_terraform,
    required_terrain_region,
)
from settlement_planner.world_client import (
    WorldApiError,
    WorldClient,
    WorldNotArmed,
    WorldPlacementDisabled,
    WorldUnreachable,
)

LOGGER = logging.getLogger("pipeline.planner.orchestrator")

#: What `/v1` accepts in `generation.prompt`. Held here as well as in the
#: inference repository because the two ship separately: a planner talking to
#: an older server has to degrade the brief rather than lose the whole job to
#: an `invalid_manifest` refusal.
MAX_GENERATION_PROMPT = 4_096
ELLIPSIS = "..."


class BudgetExceeded(RuntimeError):
    """The next build would cross the plan's token budget."""


class PackageConflict(RuntimeError):
    """A claim or report that does not fit the package's state (409)."""


class PackageFailed(RuntimeError):
    """A package of this build failed with the agents; the build fails with it."""


def agents_channel(settlement: Settlement) -> str | None:
    """eyes2: the channel of a settlement an agent asked for by itself (eyes1), or None: a district's, the page's, one of before."""
    channel = settlement.world_channel or ""
    return channel if channel.startswith(AGENT_CHANNEL) else None


class Orchestrator:
    """The loop that builds a released plan."""

    def __init__(
        self,
        store: PlannerStore,
        bus: EventBus,
        *,
        world: WorldClient,
        inference: InferenceClient,
        idle_seconds: float = 2.0,
        blocked_seconds: float = 15.0,
        max_parallel_builds: int = 6,
        terraform_cleanup_halo: int = 6,
        terraform_tree_capture_halo: int = 8,
        terraform_subsurface_depth: int = 4,
        terraform_canopy_clearance: int = 48,
        terraform_survey_tolerance: int = 1,
        placement: str = "world",
        package_poll_seconds: float = 5.0,
        plot_tries: int = 1,
        plot_retry_seconds: float = 20.0,
        owner_budget: OwnerBudget | None = None,
    ) -> None:
        #: ct3: how many site managers build a plan's town now (service/towns.py sets it);
        #: None, or 1, where that is not known. The build slots are shared among their districts.
        self.managers_at_work = None
        #: eyes2: whether an agent fetches a channel's questions now (the relay's ``listening``;
        #: service/app.py sets it). None where there is no relay: every channel counts as read.
        self.channel_listening = None
        self.store = store
        #: The owner's one budget (round w9): asked before a build, told after its draft.
        self.owner_budget = owner_budget or OwnerBudget(None)
        self.bus = bus
        self.world = world
        self.inference = inference
        if placement not in {"world", "agents"}:
            raise ValueError("placement must be 'world' or 'agents'")
        #: ``agents``: the last step of every build is a work package that
        #: agents build in survival instead of a placement by the world API.
        #: See the section "Agents as the world" below.
        self.agents = placement == "agents"
        self.package_poll_seconds = float(package_poll_seconds)
        #: ct37: a plot that fails is tried again by itself, this often in all, before it is
        #: given up; and not before this moment (the loop's clock), per plot.
        self.plot_tries = max(1, int(plot_tries))
        self.plot_retry_seconds = max(0.0, float(plot_retry_seconds))
        self._retry_after: dict[str, float] = {}
        #: Set (and replaced) whenever a package ends, so a capture waiting for
        #: the agents to finish its box looks again at once.
        self._packages_changed = asyncio.Event()
        #: Claims and reports change one package and maybe its build and plot;
        #: one at a time keeps the read-check-write of each honest.
        self._package_lock = asyncio.Lock()
        #: w11: a claim whose agent has said nothing for this long is open
        #: again (`reopen_silent_packages`). An agent at work reports every
        #: fifteen seconds; three minutes of silence is an agent that is gone.
        self.claim_silence_seconds = 180.0
        #: Silence counts from here at the earliest: a planner that was itself
        #: away heard nothing because it was not listening.
        self._listening_since = utcnow()
        #: How many builds may be in flight at once. What overlaps is the
        #: *draft* stage -- a rate-limited network call in the inference
        #: service, which is where a settlement actually spends its wall clock.
        #: World capture/apply remains serialized by :attr:`_world_lock`.
        self.max_parallel_builds = max(1, int(max_parallel_builds))
        self.idle_seconds = float(idle_seconds)
        # Longer than the idle wait: being disarmed is a normal state that a
        # person will resolve in their own time, and hammering the mod every
        # two seconds to be told "no" again helps nobody.
        self.blocked_seconds = float(blocked_seconds)
        self.terraform_cleanup_halo = int(terraform_cleanup_halo)
        self.terraform_tree_capture_halo = int(terraform_tree_capture_halo)
        self.terraform_subsurface_depth = int(terraform_subsurface_depth)
        self.terraform_canopy_clearance = int(terraform_canopy_clearance)
        self.terraform_survey_tolerance = int(terraform_survey_tolerance)
        if self.agents:
            # w13: built by agents, the ground moves while the plan stands. They
            # dig dirt and sand where they stand, and a foundation handed back
            # half dug is a pit: a hut of the village run of 2026-11-30 failed
            # with "terrain changed: survey y=62, capture y=60" two minutes after
            # its release. The terraform grades the ground it captures, not the
            # survey's, so a pit as deep as a player digs one is filled like any
            # other hollow; only a site changed past that is stale.
            self.terraform_survey_tolerance = max(
                self.terraform_survey_tolerance, AGENTS_SURVEY_TOLERANCE
            )
        self._task: asyncio.Task | None = None
        self._wake = asyncio.Event()
        self._cancelled: set[str] = set()
        #: Plots a worker has taken but not yet moved out of ``queued``. Two
        #: workers scanning the store would otherwise both find the same row:
        #: claiming and marking are separate awaits, and that gap is exactly
        #: long enough for a second worker to look.
        self._claimed: set[str] = set()
        self._claim_lock = asyncio.Lock()
        #: ct34: one build at a time writes its earthwork into a settlement's stored survey.
        self._survey_lock = asyncio.Lock()
        #: The concurrency bound lives on the object, not on the size of the
        #: worker pool. It is what makes "a budget overshoots by at most this
        #: many buildings" true for *any* caller, including a test that drives
        #: ``run_once`` itself -- a guarantee that held only as long as nobody
        #: called it a different way would not be one.
        self._build_slots = asyncio.Semaphore(self.max_parallel_builds)
        #: The inference service has its own per-key active-job quota. It is a
        #: separate process and may be configured below the planner's desired
        #: LLM parallelism, so discover it before the first paid call and make
        #: excess workers wait here instead of provoking HTTP 429 responses.
        #: This is lazy on purpose: the planner must still start and serve its
        #: editor while the inference service is offline.
        self._inference_slots: asyncio.Semaphore | None = None
        self._inference_slots_lock = asyncio.Lock()
        self.inference_parallelism: int | None = None
        #: Prompt-cache warmup. Every building sends the same multi-thousand
        #: token drafting prefix, and a provider cache entry only becomes
        #: readable once the request that writes it starts responding. Fanning
        #: out cold therefore has all N calls pay the write premium and read
        #: nothing, which is the most expensive way to start a settlement. So
        #: the first generation of a process runs alone and the rest wait for
        #: it; after that they fan out and read what it wrote.
        self.warm_up_first_build = True
        self._cache_warm = asyncio.Event()
        self._warmup_lock = asyncio.Lock()
        self._warmup_claimed = False
        #: The mod is one world on one logical server thread. Capture, apply
        #: and undo therefore stay strictly serial however many builds run --
        #: only the part in the middle, which is somebody else's network call,
        #: was ever able to overlap.
        self._world_lock = asyncio.Lock()
        #: History status is part of the layer composition decision. Keep the
        #: world write and the durable applied/undone state ordered together
        #: when two UI requests toggle different structures at once.
        self._history_lock = asyncio.Lock()
        #: A generated building may release the world lock while its remote
        #: model runs because nothing it captured is applied until much later.
        #: Roads instead hold the global world lock across their complete
        #: capture -> paint -> apply transaction; their rectangular boxes may
        #: overlap both another road and a generated structure.
        #: Why the last pass did nothing despite having work, so the loop can
        #: back off further. Set by ``run_once``, read only by ``_run``:
        #: sleeping is the loop's job, and a ``run_once`` that slept would make
        #: every test of it wait too.
        self.block_reason: str | None = None

    # ------------------------------------------------------------- lifecycle

    def start(self) -> None:
        if self._task is None or self._task.done():
            self._task = asyncio.create_task(self._run(), name="planner-orchestrator")

    async def stop(self) -> None:
        if self._task is None:
            return
        self._task.cancel()
        try:
            await self._task
        except asyncio.CancelledError:
            pass
        self._task = None

    def wake(self) -> None:
        """Nudge the worker: a plan was released or a plot was retried."""
        self._wake.set()

    def cancel_plot(self, plot_id: str) -> None:
        """Ask the running build for this plot to stop at its next checkpoint."""
        self._cancelled.add(plot_id)

    @property
    def running_plot_ids(self) -> set[str]:
        return set(self._claimed)

    async def _run(self) -> None:
        """A fixed pool of workers, each running the ordinary single build.

        Built by agents, it first queues again what a restart left without
        a worker (`recover`).

        A pool rather than a scheduler because ``run_once`` already is the
        loop body: it claims one plot, builds it, and reports whether it found
        anything. Running N of them concurrently needs no second code path and
        keeps the single-build semantics every test drives.
        """
        try:
            await self.recover()
        except Exception:  # noqa: BLE001 - a failed recovery must not stop the planner
            LOGGER.exception("recovering after a restart failed")
        workers = [
            asyncio.create_task(self._worker(), name=f"planner-build-{index}")
            for index in range(self.max_parallel_builds)
        ]
        try:
            await asyncio.gather(*workers)
        finally:
            for worker in workers:
                worker.cancel()

    async def _worker(self) -> None:
        while True:
            try:
                worked = await self.run_once()
            except asyncio.CancelledError:
                raise
            except Exception:  # noqa: BLE001 - a worker that dies stops the settlement
                LOGGER.exception("orchestrator iteration failed")
                worked = False
            if worked:
                continue
            # One shared event for several waiters, so a wake meant for a
            # sibling can be swallowed here. Deliberately fine, and the same
            # bargain the inference service's notifier makes: the timeout below
            # is the backstop, and the cost of losing a nudge is one idle wait,
            # never a stalled settlement.
            self._wake.clear()
            # Being blocked is a normal state a person resolves in their own
            # time. Asking the mod every two seconds to be told "still
            # disarmed" helps nobody, so it backs off further than idle does.
            wait = self.blocked_seconds if self.block_reason else self.idle_seconds
            try:
                await asyncio.wait_for(self._wake.wait(), timeout=wait)
            except asyncio.TimeoutError:
                pass

    # ------------------------------------------------------------- one build

    async def run_once(self) -> bool:
        """Build the next queued plot. Returns whether anything was done.

        Bounded by ``max_parallel_builds`` however it is called: the budget is
        read once per build, so N of these starting together all see the same
        spend and all pass a ceiling that one of them was about to cross.
        Bounding the concurrency is what turns that from unbounded into "at
        most N buildings", which is the guarantee the module docstring makes.
        """
        async with self._build_slots:
            return await self._build_next()

    async def _build_next(self) -> bool:
        self.block_reason = None
        claimed = await self._claim()
        if claimed is None:
            return False
        settlement, plan, plot = claimed

        spent = sum(await self.store.plan_token_usage(plan.id))
        if plan.token_budget is not None and spent >= plan.token_budget:
            # The plot stays queued: a budget is a decision about money, not a
            # defect in the plot. Raising it and waking the worker resumes here.
            LOGGER.warning(
                "plan %s has reached its token budget (%s/%s); %s and the rest stay queued",
                plan.id,
                spent,
                plan.token_budget,
                plot.key,
            )
            self.block_reason = f"token budget reached ({spent}/{plan.token_budget})"
            self.bus.publish(
                "plan.budget_exhausted",
                {
                    "planId": plan.id,
                    "spent": spent,
                    "budget": plan.token_budget,
                    "waiting": plot.key,
                },
            )
            self._release(plot)
            return False

        owner = await self.owner_budget.spent()
        if owner:
            # The owner's budget over the agents and the pipeline (w9): the plot
            # stays queued like a plan's own budget keeps it; a reset or a raised
            # limit in the dashboard resumes it at the next look (blocked_seconds).
            LOGGER.warning("the owner's budget is spent (%s); %s and the rest stay queued", owner, plot.key)
            self.block_reason = owner
            self.bus.publish(
                "plan.budget_exhausted",
                {"planId": plan.id, "spent": spent, "budget": plan.token_budget, "waiting": plot.key, "owner": owner},
            )
            self._release(plot)
            return False

        build = await self.store.create_build(
            Build(id=new_id("bld"), plot_id=plot.id, plan_id=plan.id, request_id=new_request_id())
        )
        # The request id is the one identifier that appears on both sides: it
        # is the planner's build, the `/v1` idempotency key and the mod's
        # placement id, so a log line here can be lined up with either.
        LOGGER.info(
            "building %s (%s) %sx%sx%s at %s, request %s",
            plot.key,
            plot.kind,
            *plot.size,
            plot.origin,
            build.request_id,
        )
        try:
            await self._build(settlement, plan, plot, build)
            return True
        except (WorldNotArmed, WorldPlacementDisabled, WorldUnreachable) as blocked:
            # Not a failure: nothing is wrong with the plot and the same call
            # will succeed once someone opens the window in game. Put it back.
            self.block_reason = str(blocked)
            # Not a failure, so not an exception log -- but it is the reason a
            # settlement appears to be doing nothing, and that has to be
            # findable without reading the UI.
            LOGGER.warning("%s is waiting: %s", plot.key, blocked)
            await self._requeue(plot, build, str(blocked))
            return False
        except InferenceError as error:
            if error.code == "quota_exceeded" and error.retryable:
                # Our own submissions are kept below the advertised quota by
                # `_ensure_inference_slots`. A 429 can still happen when another
                # planner/client shares the API key, or during the small race
                # between capability discovery and submit. That is pressure,
                # not a permanently broken building.
                self.block_reason = str(error)
                LOGGER.warning("%s is waiting for inference capacity: %s", plot.key, error)
                await self._requeue(plot, build, str(error))
                return False
            LOGGER.exception("generation failed for plot %s", plot.key)
            await self._fail(plot, build, str(error))
            return True
        except _Cancelled:
            await self._requeue(plot, build, "cancelled", stage=BuildStage.CANCELLED)
            return True
        except Exception as error:  # noqa: BLE001 - one bad plot must not stop the town
            LOGGER.exception("build failed for plot %s", plot.key)
            await self._fail(plot, build, str(error))
            return True
        finally:
            self._release(plot)
            self._cancelled.discard(plot.id)

    async def _build(self, settlement: Settlement, plan: Plan, plot: Plot, build: Build) -> None:
        # ct1: a district's ground is read through its own channel (service/world_relay.py);
        # every world call of this build, however deep, reads the variable.
        channel = WORLD_CHANNEL.set(settlement.world_channel)
        try:
            if plot.kind is PlotKind.ROAD:
                return await self._build_road(settlement, plan, plot, build)
            if plot.kind is PlotKind.WALL:
                return await self._build_wall(settlement, plan, plot, build)
            return await self._build_generated(settlement, plan, plot, build)
        finally:
            WORLD_CHANNEL.reset(channel)

    async def _tell_owner(self, plan: Plan, plot: Plot, build: Build) -> None:
        """A building's draft into the owner's ledger (w9): every input token, cached ones too."""
        read = int(build.cache_read_tokens or 0)
        total_in = int(build.input_tokens or 0) + read + int(build.cache_write_tokens or 0)
        out = int(build.output_tokens or 0)
        if total_in + out <= 0:
            return
        await self.owner_budget.tell(
            Spend(
                kind="drafter",
                who=plot.key,
                model=build.model or "unknown",
                input_tokens=total_in,
                cached_input_tokens=read,
                output_tokens=out,
                building=f"{plan.id}/{plot.key}",
                label=f"{plot.key} ({plot.kind.value})",
            )
        )

    async def _build_road(
        self, settlement: Settlement, plan: Plan, plot: Plot, build: Build
    ) -> None:
        """Pave a road: capture, paint, apply. No model, no tokens.

        The same three steps as a building with the middle one replaced, which
        is the whole reason a road is a plot. The global world transaction lock
        covers all three: separate road boxes may overlap, and a second capture
        must therefore see the first segment already in the world. It gets a
        build row, an apply box and a stored snapshot exactly like a building
        does, so undo, retry and undo ordering remain durable.

        **Why it captures at all**, when the planner already has a heightmap:
        an apply replaces its whole box and air in a schematic deletes, so
        writing a road-shaped box would erase the ground around the road.
        Painting onto what is already there is the only version of this that
        does not. It also means the road follows the ground as the settlement
        left it, not as the survey found it hours earlier.
        """
        apply_box = _draft_box(plot)
        if apply_box is None:
            raise ValueError("a road plot without a position cannot be paved")
        if not plot.road_cells:
            raise ValueError("this road plot has no path; lay the roads again")

        def paint(capture, others: list[Plot]):
            # Every building of the plan keeps its footprint, built or not: a
            # kerb on the ground of one that failed is what refuses its retry.
            keep_clear = {
                (other.origin[0] + dx, other.origin[2] + dz)
                for other in others
                if other.kind is PlotKind.BUILDING and other.origin is not None
                for dx in range(other.footprint[0])
                for dz in range(other.footprint[1])
            }
            # ct19: and a town wall of the plan keeps its columns free of this
            # road's kerb and lamps. The road's own band goes through: that is a
            # gate, and the wall arches over it (`_wall_capture`).
            walled = {
                (int(cell[0]), int(cell[1]))
                for other in others
                if other.kind is PlotKind.WALL
                for cell in other.road_cells
            }
            if walled:
                keep_clear |= walled - set(_road_band(plot))
            # And every road of the plan that comes before this one keeps its
            # columns, built or not (ct7): where two roads share ground, each
            # column is the earlier road's alone, so the two packages name no
            # cell twice and neither undoes the other's.
            yield_to = _earlier_roads(others, plot, plan.road_style)
            return _pave_capture(capture, plot, plan.road_style, keep_clear, yield_to)

        await self._build_laid(
            settlement, plan, plot, build, apply_box, PackageKind.ROAD, ("paving", "paved"), paint
        )

    async def _build_wall(
        self, settlement: Settlement, plan: Plan, plot: Plot, build: Build
    ) -> None:
        """Raise a piece of the town's wall (ct19): capture, fill its columns, hand out.

        A road's three steps with the paver replaced: the plan holds every
        column of the piece and how high it reaches, and the piece is raised
        from the ground as it stands in the capture. Where a road of the plan
        runs through its line the wall begins above the road's headroom, so
        the two work packages name no cell twice, whichever is built first.
        """
        apply_box = _draft_box(plot)
        if apply_box is None or not plot.road_profile:
            raise ValueError("a wall plot without its columns cannot be raised")
        material = _wall_material(plot)

        def paint(capture, others: list[Plot]):
            return _wall_capture(capture, plot, material, others)

        await self._build_laid(
            settlement, plan, plot, build, apply_box, PackageKind.WALL, ("raising the wall", "raised"), paint
        )

    async def _build_laid(
        self,
        settlement: Settlement,
        plan: Plan,
        plot: Plot,
        build: Build,
        apply_box,
        kind: PackageKind,
        verbs: tuple[str, str],
        paint,
    ) -> None:
        """Capture a box, let ``paint`` change it, and place it or hand it out (a road, a wall).

        ``paint(capture, the plan's plots)`` returns the box as it is to be and
        a record with ``describe()``; it runs in a worker thread.
        """
        await self._advance(plot, build, BuildStage.CAPTURING, "reading the ground")
        # A road has no remote stage during which releasing the world is safe.
        # Hold the same global transaction lock used by generated placement so
        # neither a building nor another road can land between this capture and
        # its apply and make the rectangular canvas stale. Built by agents, the
        # world is only right once their packages over this box are built, so
        # the lock is taken once none is open there.
        async with self._world_clear(apply_box, plot):
            capture = await asyncio.to_thread(
                self.world.capture, apply_box, dimension=settlement.dimension
            )
            build.apply_box = capture.apply_box
            await self.store.update_build(build)
            self._check_cancelled(plot)

            await self._advance(plot, build, BuildStage.GENERATING, verbs[0])
            others = await self.store.plots(plan.id)
            schematic, paved = await asyncio.to_thread(paint, capture, others)
            build.result_key = self.store.blobs.put(schematic, suffix="schem")
            build.stage = BuildStage.READY
            build.detail = paved.describe()
            await self.store.update_build(build)
            await self._set_status(plot, PlotStatus.PREVIEW, paved.describe())
            self._check_cancelled(plot)

            if self.agents:
                before = await asyncio.to_thread(_crop_capture, capture)
                await self._hand_out(
                    plan, plot, build, kind, capture.apply_box, schematic, before
                )
                return

            await self._advance(plot, build, BuildStage.APPLYING, "placing blocks")
            placed = await asyncio.to_thread(
                self.world.apply,
                capture.apply_box,
                schematic,
                placement_id=build.request_id,
                dimension=settlement.dimension,
            )
            # Recorded while the world lock is still held: parallel drafts may
            # finish out of submission order, but world writes have one exact
            # order and history layering must retain it permanently.
            build.applied_at = utcnow()
            settled = await self._settled_after(capture.apply_box, settlement.dimension)
        build.snapshot_key = self.store.blobs.put(placed.snapshot, suffix="schem")
        if settled is not None:
            build.result_key = self.store.blobs.put(settled, suffix="schem")
        build.placement_id = placed.placement_id
        build.stage = BuildStage.APPLIED
        build.detail = f"{placed.changed_blocks} blocks, {paved.describe()}"
        await self.store.update_build(build)
        await self._set_status(plot, PlotStatus.APPLIED, f"{verbs[1]} {placed.changed_blocks} blocks")
        await self._finish_plan_if_done(plan)

    async def _survey_follows(
        self, settlement_id: str, origin: tuple[int, int], ground: np.ndarray | None, footprint: np.ndarray | None = None
    ) -> None:
        """Write the ground a site's earthwork leaves into its settlement's stored survey (ct34).

        The planner knows its own earthworks: the prepared capture is the
        ground it decided on. Until this round the survey stayed as first
        read, and a plot whose grade ring reached a neighbour's foundation was
        solved on ground that was no longer there, and meant to grade it: a
        foundation is bare earth until its building stands, so nothing told
        it from a hill. The heights follow, and the footprint is a
        neighbour's floor from here on, at which another site's grade ends.
        One writer at a time, on the survey as it is stored now: builds run
        in parallel.
        """
        if ground is None:
            return
        async with self._survey_lock:
            settlement = await self.store.settlement(settlement_id)
            if settlement is None or settlement.terrain_key is None:
                return
            terrain = decode_terrain(self.store.blobs.get(settlement.terrain_key))
            followed = _with_ground(terrain, origin, ground, footprint)
            if followed is terrain:
                return
            settlement.terrain_key = self.store.blobs.put(encode_terrain(followed), suffix="npz")
            await self.store.update_settlement(settlement)

    async def _neighbours_ground(self, plan: Plan, plot: Plot) -> tuple[set[tuple[int, int]], dict[tuple[int, int], int]]:
        """The columns that are other plots' and the height each has by its plan (ct36, ct50).

        Of the plot's own plan, and of the other districts of its town: each
        district is a plan of its own, and a building at a district's edge has
        the next district's buildings for neighbours as it has its own.
        """
        claimed: set[tuple[int, int]] = set()
        levels: dict[tuple[int, int], int] = {}
        for neighbour in [plan, *await self._town_plans(plan)]:
            plots = await self.store.plots(neighbour.id)
            claimed |= _others_ground(plots, plot, neighbour.road_style)
            levels.update(_others_levels(plots, plot, neighbour.road_style))
        return claimed, levels

    async def _town_plans(self, plan: Plan) -> list[Plan]:
        """The plans of the other districts of the town ``plan`` is a district of; none for a plan of no town."""
        for doc in await self.store.town_docs():
            ids = [str(d.get("plan_id")) for d in doc.get("districts", []) if d.get("plan_id")]
            if plan.id not in ids:
                continue
            others = [await self.store.plan(other) for other in ids if other != plan.id]
            return [other for other in others if other is not None]
        return []

    async def _build_generated(
        self, settlement: Settlement, plan: Plan, plot: Plot, build: Build
    ) -> None:
        draft_box = _draft_box(plot)
        if draft_box is None or plot.ground is None:
            raise ValueError("a building plot without a solved position cannot be built")
        # A bridge gets no seam ring, and that is a safety property rather than
        # a saving. Its box was cut to clear every building beside it; growing
        # it back by the blend margin at apply time puts it straight back over
        # the neighbour it was cut away from -- and an apply replaces its whole
        # box, so the neighbour goes. The banks it needs are already inside the
        # box: `BRIDGE_LANDING` cells of real ground at each end.
        blend = (
            0
            if plot.kind is PlotKind.BRIDGE
            else _effective_blend_margin(plot, plan.blend_margin)
        )
        if self.plot_tries > 1 and blend > 1 and await self._tries_behind(plot) >= self.plot_tries - 1:
            # ct37: the last try keeps to itself: half the grade ring, so that it shares fewer
            # columns with what stands round it.
            blend = max(1, blend // 2)
        terraform = None
        # A wet footprint is no reason to skip deterministic preparation: the
        # terraformer grades the dry columns and leaves the water standing for
        # the draft to build over, which is why there is no water clause here.
        # Bridges are excluded because undersides and pier/abutment contact
        # are what a 2D heightfield cannot represent, so they take the draft
        # unchanged. Roads have their own rasterizer and never reach this
        # method.
        deterministic_site = plot.kind is PlotKind.BUILDING
        if deterministic_site:
            if settlement.terrain_key is None:
                raise ValueError("the settlement has no terrain survey for deterministic placement")
            # ct34: the survey as it is stored now, with the earthwork of the plots built since
            # this one was queued (`_survey_follows`).
            stored = await self.store.settlement(settlement.id)
            terrain = decode_terrain(self.store.blobs.get((stored or settlement).terrain_key or settlement.terrain_key))
            terraform_policy = TerraformPolicy(
                transition=max(1, blend),
                cleanup_halo=self.terraform_cleanup_halo,
                tree_capture_halo=self.terraform_tree_capture_halo,
                subsurface_depth=self.terraform_subsurface_depth,
                canopy_clearance=self.terraform_canopy_clearance,
                survey_tolerance=self.terraform_survey_tolerance,
                # Shared with `_water_note` on purpose: the stage that grades
                # the site and the brief that tells the draft what the site is
                # must call the same footprint the same thing.
                over_water_fraction=OVER_WATER_FRACTION,
            )
            required_origin, required_size = required_terrain_region(
                draft_box, policy=terraform_policy
            )
            if not _terrain_contains_region(terrain, required_origin, required_size):
                # A settlement survey describes the editable planning region,
                # not an artificial world border. Buildings near its edge
                # still need transition/canopy context outside it. Survey that
                # missing fringe now, then restore the frozen settlement data
                # over the overlap so prior planning remains reproducible.
                await self._advance(
                    plot,
                    build,
                    BuildStage.CAPTURING,
                    "reading terrain beyond the settlement edge",
                )
                live_terrain = await self._world_call(
                    self.world.terrain,
                    required_origin,
                    required_size,
                    dimension=settlement.dimension,
                )
                terrain = _merge_terrain_reference(
                    terrain, live_terrain, required_origin, required_size
                )
            # ct36: whose a column is that two plots of a plan could both reshape is read from
            # the plan, never from the world: every other plot's own ground (a building's
            # footprint, a road's band with its kerb, a wall's columns) is that plot's, built or
            # not, and this site's grade ends at it. So no site grades the ground a neighbour
            # is solved on or paved over, and what a district looks like does not depend on
            # which of two neighbours was built first.
            # ct50: and the grade heads for the height that ground has by its plan (a neighbour's
            # floor, a lane's surface), so the strip between two sites is a slope from one to the
            # other and no step at the neighbour's edge. The town's other districts are neighbours
            # too: their plots stand six blocks from this district's at the nearest.
            claimed, levels = await self._neighbours_ground(plan, plot)
            terrain = _with_ground(terrain, (0, 0), None, claimed=claimed)
            terraform = plan_terraform(
                terrain,
                draft_box,
                plane_y=int(plot.ground),
                policy=terraform_policy,
                levels=levels,
            )
            apply_box = terraform.apply_box
        else:
            apply_box = _apply_box(plot, blend)

        # 1. Capture. Deterministic placement already owns its complete edit
        # envelope, so it asks the mod for that box exactly.
        await self._advance(plot, build, BuildStage.CAPTURING, "reading the world around the plot")
        capture_options = {
            "draft_box": draft_box,
            "dimension": settlement.dimension,
        }
        if terraform is not None:
            capture_options["capture_mode"] = "exact"
        # Built by agents, the capture waits until no package is still open on
        # the ground this plot writes, and the foundation package below is made
        # under the same lock: a capture of a neighbour must not read this
        # ground in between and hand out a package that puts the old ground
        # back. The ground it writes, not its whole apply box (w11): the box
        # reaches some twenty blocks past the building for trees and context,
        # and measured against it every plot of a village waited for every
        # other -- one package out at a time, and nine agents watching one dig.
        site_box = _site_box(
            draft_box, apply_box, terraform_policy.transition if terraform is not None else 0
        )
        site = self._world_clear(site_box, plot) if self.agents else nullcontext()
        async with site:
            if self.agents:
                capture = await asyncio.to_thread(self.world.capture, apply_box, **capture_options)
            else:
                capture = await self._world_call(
                    self.world.capture,
                    apply_box,
                    **capture_options,
                )
            build.apply_box = capture.apply_box
            build.draft_box = draft_box
            await self.store.update_build(build)
            self._check_cancelled(plot)

            # Run every deterministic safety check against the authoritative
            # capture before invoking the paid draft stage. The compositor repeats
            # the operation later on its own decoded copy, but errors caused by an
            # incomplete tree, stale terrain or a protected structure are known
            # here and must not consume model tokens first.
            generation_context = capture.schematic
            if terraform is not None:
                try:
                    prepared = await asyncio.to_thread(
                        prepare_terraform_capture,
                        capture.schematic,
                        terraform,
                        survey_tolerance=self.terraform_survey_tolerance,
                    )
                except TerraformError as stale:
                    if "terrain changed" not in str(stale):
                        raise
                    # ct34: the ground is not what the survey says, and the capture that shows
                    # it is the ground as it is, just read (for a district: through its site
                    # manager's eyes). The site is solved once more on that ground instead of
                    # failing until somebody resurveys. What stands on the ground (not terrain)
                    # is refused as before.
                    LOGGER.info("%s: %s; solving again on the ground as captured", plot.key, stale)
                    await self._advance(
                        plot, build, BuildStage.CAPTURING, "the ground changed since the survey: solving on it as it is"
                    )
                    terrain = _with_ground(
                        terrain,
                        terraform.origin,
                        await asyncio.to_thread(capture_ground, capture.schematic, terraform),
                    )
                    solved = plan_terraform(
                        terrain, draft_box, plane_y=int(plot.ground), policy=terraform_policy, levels=levels
                    )
                    if solved.apply_box != terraform.apply_box:
                        # The ground reaches higher or lower than the survey had it: the box does too.
                        if self.agents:
                            capture = await asyncio.to_thread(self.world.capture, solved.apply_box, **capture_options)
                        else:
                            capture = await self._world_call(self.world.capture, solved.apply_box, **capture_options)
                        build.apply_box = capture.apply_box
                        await self.store.update_build(build)
                    terraform = solved
                    prepared = await asyncio.to_thread(
                        prepare_terraform_capture,
                        capture.schematic,
                        terraform,
                        survey_tolerance=self.terraform_survey_tolerance,
                    )
                # ct34: the survey follows the planner's own earthwork, so that the next plot
                # beside this one is solved on the ground this one leaves.
                await self._survey_follows(settlement.id, terraform.origin, prepared.ground, terraform.footprint_mask)
                generation_context = prepared.schematic
                self._check_cancelled(plot)
                if self.agents:
                    # The prepared ground is exactly what the draft is made
                    # for, so agents can build it while the model drafts.
                    await self._hand_out(
                        plan,
                        plot,
                        build,
                        PackageKind.FOUNDATION,
                        capture.apply_box,
                        prepared.schematic,
                        capture.schematic,
                    )

        # 2. Generate.
        await self._advance(plot, build, BuildStage.SUBMITTED, "submitted to the generator")
        async with self._generation_slot():
            outcome = await asyncio.to_thread(
                self.inference.generate,
                request_id=build.request_id,
                prompt=_generation_prompt(plot, deterministic=terraform is not None),
                labels=list(plot.labels),
                palette=[],
                # The plan's level, read when the building is drafted: a
                # switch flipped on the page holds for the next draft.
                materials=normalize_materials(plan.materials),
                context_schematic=generation_context,
                target=TargetGeometry(
                    offset=capture.target_offset,
                    size=capture.target_size,
                    context_size=capture.context_size,
                    margins=capture.context_margins,
                    draft_offset=capture.draft_offset,
                    draft_size=capture.draft_size,
                    grade_y=plot.grade_y if plot.kind is PlotKind.BUILDING else None,
                    entrance=(
                        (plot.resolved_entrance.side, plot.resolved_entrance.offset)
                        if plot.kind is PlotKind.BUILDING and plot.resolved_entrance
                        else None
                    ),
                    keep_regions=_relative_keeps(plot.keeps, capture.apply_box),
                ),
                draft=draft_box is not None,
                # The LLM draft is the complete generative stage. Terrain
                # composition and the final three-way world merge are
                # deterministic for buildings, bridges and water sites.
                seam_mode="none",
                should_cancel=lambda: plot.id in self._cancelled,
            )
        build.job_id = outcome.job_id
        build.model = outcome.model
        build.input_tokens = outcome.input_tokens
        build.output_tokens = outcome.output_tokens
        build.cache_read_tokens = getattr(outcome, "cache_read_tokens", 0)
        build.cache_write_tokens = getattr(outcome, "cache_write_tokens", 0)
        await self._tell_owner(plan, plot, build)
        result_schematic = outcome.schematic
        result_detail = "generated"
        if terraform is not None:
            # In draft-only mode the result itself is the composed draft. An
            # exposed draft artifact is still accepted for compatibility and
            # diagnostics, but is no longer required for correctness.
            composed_draft = outcome.draft or outcome.schematic
            composed = await asyncio.to_thread(
                compose_terraform,
                capture.schematic,
                composed_draft,
                terraform,
                survey_tolerance=self.terraform_survey_tolerance,
            )
            result_schematic = composed.schematic
            result_detail = composed.stats.describe()
        # Written before the placement: if applying crashes the process, the
        # tokens were still spent and the budget has to know it.
        build.stage = BuildStage.READY
        build.detail = result_detail
        await self.store.update_build(build)
        await self._set_status(plot, PlotStatus.PREVIEW, f"{result_detail}, placing")
        self._check_cancelled(plot)

        if self.agents:
            # 3'. The same three-way merge, onto the world as the agents left
            # it (its foundation built), and the result handed to them.
            async with self._world_clear(site_box, plot, build):
                current = await asyncio.to_thread(
                    self.world.capture,
                    capture.apply_box,
                    capture_mode="exact",
                    dimension=settlement.dimension,
                )
                if current.apply_box != capture.apply_box or current.capture_box != capture.apply_box:
                    raise WorldApiError("exact refresh returned a different box before the hand-over")
                merged, _, _ = await asyncio.to_thread(
                    _rebase_generated_schematic,
                    capture.schematic,
                    capture.capture_box[0],
                    result_schematic,
                    current.schematic,
                    capture.apply_box,
                    draft_box,
                )
                build.result_key = self.store.blobs.put(merged, suffix="schem")
                build.detail = result_detail
                await self.store.update_build(build)
                await self._hand_out(
                    plan,
                    plot,
                    build,
                    PackageKind.BRIDGE if plot.kind is PlotKind.BRIDGE else PackageKind.BUILDING,
                    capture.apply_box,
                    merged,
                    current.schematic,
                    # The undo record is the world before this build began,
                    # foundation included: in admin mode one apply.
                    snapshot=_crop_capture(capture),
                )
            return

        # 3. Refresh, merge, place, and take custody of the undo record. Other
        # builds were deliberately allowed to finish while the model ran. A
        # full result still contains the old surroundings, so replaying it as
        # is would erase a neighbour whose apply box overlaps this one's halo.
        await self._advance(plot, build, BuildStage.APPLYING, "placing blocks")
        result_schematic, placed, preserved, overwritten = await self._rebase_and_apply(
            capture.apply_box,
            result_schematic,
            base_schematic=capture.schematic,
            base_origin=capture.capture_box[0],
            draft_box=draft_box,
            placement_id=build.request_id,
            dimension=settlement.dimension,
            build=build,
        )
        snapshot_key = self.store.blobs.put(placed.snapshot, suffix="schem")
        build.snapshot_key = snapshot_key
        build.placement_id = placed.placement_id
        build.stage = BuildStage.APPLIED
        preservation = (
            f", preserved {preserved} newer overlapping blocks" if preserved else ""
        )
        overwrite = f", overwrote {overwritten} concurrent draft blocks" if overwritten else ""
        build.detail = (
            f"{placed.changed_blocks} blocks, {result_detail}{preservation}{overwrite}"
        )
        await self.store.update_build(build)
        await self._set_status(
            plot, PlotStatus.APPLIED, f"placed {placed.changed_blocks} blocks"
        )
        await self._finish_plan_if_done(plan)

    async def _rebase_and_apply(
        self,
        apply_box,
        desired_schematic: bytes,
        *,
        base_schematic: bytes,
        base_origin: tuple[int, int, int],
        draft_box,
        placement_id: str,
        dimension: str,
        build: Build,
    ):
        """Three-way merge a generated box onto the current world, atomically.

        Generation owns changes relative to its original capture. Unchanged
        context is copied from a fresh capture, while a concurrent edit in the
        outer seam/terraform halo is preserved. Inside the actual building box
        the generated result wins; those overwrites are warned but never turn
        a paid generation into a failed build.
        """
        async with self._world_lock:
            current = await asyncio.to_thread(
                self.world.capture,
                apply_box,
                capture_mode="exact",
                dimension=dimension,
            )
            if current.apply_box != apply_box or current.capture_box != apply_box:
                raise WorldApiError(
                    "exact refresh returned a different box before placement"
                )
            merged, preserved, overwritten = await asyncio.to_thread(
                _rebase_generated_schematic,
                base_schematic,
                base_origin,
                desired_schematic,
                current.schematic,
                apply_box,
                draft_box,
            )
            # Persist the exact bytes about to be placed before the write. The
            # inference service drops its copy on a TTL, and both preview and
            # redo must use the rebased world rather than the stale raw result.
            build.result_key = self.store.blobs.put(merged, suffix="schem")
            await self.store.update_build(build)
            placed = await asyncio.to_thread(
                self.world.apply,
                apply_box,
                merged,
                # The request id doubles as the placement id: it is already a
                # UUID and ties mod logs to the durable planner build row.
                placement_id=placement_id,
                dimension=dimension,
            )
            build.applied_at = utcnow()
            settled = await self._settled_after(apply_box, dimension)
            if settled is not None:
                build.result_key = self.store.blobs.put(settled, suffix="schem")
        if preserved:
            LOGGER.info(
                "placement %s preserved %d concurrent blocks in an overlapping halo",
                placement_id,
                preserved,
            )
        if overwritten:
            LOGGER.warning(
                "placement %s overwrote %d blocks changed concurrently inside its draft box",
                placement_id,
                overwritten,
            )
        return merged, placed, preserved, overwritten

    async def _settled_after(self, apply_box, dimension: str) -> bytes | None:
        """The box as the world shows it right after a placement: the build's ``after`` layer.

        Called under the world lock, straight after the apply. The history
        compares a build's before and after with fresh captures (undo, redo),
        and a capture names every block with its whole state, sorted, as the
        world holds it -- while what was sent may name a block bare
        (``minecraft:lantern``, the paver's lamp) and the world API may settle
        a neighbour's shape after it. Stored as sent, such a cell never equals
        its capture again: an undo took it for newer work and left it standing
        (w8, two road lamps). Stored as the world shows it, before and after
        are the same kind of record. ``None`` (the sent bytes stay the record)
        when the world cannot be read right now: the placement went in, and
        its snapshot must not be lost over this.
        """
        try:
            settled = await asyncio.to_thread(
                self.world.capture,
                apply_box,
                capture_mode="exact",
                dimension=dimension,
            )
        except WorldApiError as error:
            LOGGER.warning("could not read the box back after placing it: %s", error)
            return None
        if settled.apply_box != apply_box or settled.capture_box != apply_box:
            LOGGER.warning("the box read back after placing it is not the box placed")
            return None
        return settled.schematic

    async def _transition_and_apply(
        self,
        build: Build,
        *,
        reverse: bool,
        placement_id: str,
        dimension: str,
    ):
        """Toggle one stored build in the settlement's complete block history.

        Per-build three-way merging is enough for undoing an older structure
        under a newer one, but not for then undoing the newer structure: its
        old snapshot contains the older build and would resurrect it. Layering
        every durable before/after mask in actual placement order gives each
        structure a genuinely independent on/off state. A fresh capture still
        protects edits made outside planner history.
        """
        if build.apply_box is None:
            raise WorldApiError("this build has no recorded box")
        apply_box = build.apply_box
        async with self._world_lock:
            history = await self._transition_history(build, apply_box)
            current = await asyncio.to_thread(
                self.world.capture,
                apply_box,
                capture_mode="exact",
                dimension=dimension,
            )
            if current.apply_box != apply_box or current.capture_box != apply_box:
                raise WorldApiError(
                    "exact refresh returned a different box before undo/redo"
                )
            merged, preserved = await asyncio.to_thread(
                _merge_history_transition,
                history,
                current.schematic,
                apply_box,
                target_id=build.id,
                reverse=reverse,
            )
            placed = await asyncio.to_thread(
                self.world.apply,
                apply_box,
                merged,
                placement_id=placement_id,
                dimension=dimension,
            )
        if preserved:
            LOGGER.info(
                "%s %s preserved %d blocks changed by newer world work",
                "undo" if reverse else "redo",
                placement_id,
                preserved,
            )
        return merged, placed, preserved

    async def _transition_history(self, target: Build, apply_box):
        """Load every durable layer that can affect ``apply_box``, oldest first."""
        plan = await self.store.plan(target.plan_id)
        if plan is None:
            raise WorldApiError("the build's plan no longer exists")
        candidates: list[Build] = []
        for revision in await self.store.plans(plan.settlement_id):
            candidates.extend(await self.store.builds_for_plan(revision.id))
        candidates = [
            candidate
            for candidate in candidates
            if candidate.stage in {BuildStage.APPLIED, BuildStage.UNDONE}
            and boxes_overlap(candidate.apply_box, apply_box)
        ]
        candidates.sort(
            key=lambda candidate: (
                candidate.applied_at or candidate.created_at,
                candidate.id,
            )
        )
        history = []
        for candidate in candidates:
            if (
                candidate.apply_box is None
                or candidate.snapshot_key is None
                or candidate.result_key is None
            ):
                raise WorldApiError(
                    f"build {candidate.id} has incomplete stored history"
                )
            history.append(
                (
                    candidate,
                    self.store.blobs.get(candidate.snapshot_key),
                    self.store.blobs.get(candidate.result_key),
                )
            )
        if not any(candidate.id == target.id for candidate, _, _ in history):
            raise WorldApiError("the selected build is missing from stored history")
        return history

    # ------------------------------------------------------ agents as the world

    @asynccontextmanager
    async def _world_clear(
        self, box, plot: Plot | None = None, build: Build | None = None
    ) -> AsyncIterator[None]:
        """The world lock, taken once no open work package overlaps ``box``.

        In admin mode the world is in its target state the moment an apply
        returns, so this is the plain lock. Built by agents, a box is only in
        its target state once its packages are built; a capture before that
        would read ground the agents are about to change and hand out a
        package that puts it back. So the capture waits -- with the lock
        released, so that boxes elsewhere go on -- and is woken when a
        package ends. A package of ``build`` that failed (its foundation)
        fails the build here rather than being built over.
        """
        while True:
            await self._world_lock.acquire()
            if not self.agents:
                break
            if build is not None:
                failed = await self.store.packages(
                    statuses=[PackageStatus.FAILED], build_id=build.id
                )
                if failed:
                    self._world_lock.release()
                    raise PackageFailed(
                        f"{failed[0].kind} failed with {failed[0].agent or 'an agent'}:"
                        f" {failed[0].detail or 'no reason given'}"
                    )
            waiting_on = [
                package
                for package in await self.store.packages(statuses=OPEN_PACKAGE_STATUSES)
                if boxes_overlap(package.box, box)
            ]
            if not waiting_on:
                break
            changed = self._packages_changed
            self._world_lock.release()
            if plot is not None:
                self._check_cancelled(plot)
            try:
                await asyncio.wait_for(changed.wait(), timeout=self.package_poll_seconds)
            except asyncio.TimeoutError:
                pass
        try:
            yield
        finally:
            self._world_lock.release()

    async def _hand_out(
        self,
        plan: Plan,
        plot: Plot,
        build: Build,
        kind: PackageKind,
        box,
        target: bytes,
        before: bytes,
        *,
        snapshot: bytes | None = None,
    ) -> WorkPackage | None:
        """Make a work package of a target box, instead of placing it.

        ``before`` is the world as captured for it; the cells that differ are
        what an agent has to build. A foundation with nothing to change makes
        no package. A final package (a building, a road) with nothing to
        change is applied on the spot, since the world already shows it. An
        undo keeps the build's own history (its snapshot and result) and
        leaves the build applied until the agents have taken it down.
        """
        # Only what the planner changes goes to the agents: the box cut to those cells, and
        # every other cell in it marked "leave as is". A cave under a house, or a tunnel the
        # agents' walk left, is nothing the package asks to fill (w5c).
        # A foundation or building leaves the plants round its plot standing (w5c run 5: seagrass
        # on a lake's bed in the cleanup ring sent the bot diving); its own plot is cleared.
        keep = build.draft_box if kind in {PackageKind.FOUNDATION, PackageKind.BUILDING} else None
        # w11: and nothing inside another building's box, whatever the merge made of it (a tree felled
        # across the neighbour's plot, a plant where its wall now stands): that ground is the
        # neighbour's packages', which are out at the same time.
        others = (
            [
                other_box
                for other in await self.store.plots(plan.id)
                if other.id != plot.id
                and other.kind is PlotKind.BUILDING
                and (other_box := _draft_box(other)) is not None
            ]
            if keep is not None
            else []
        )
        masked, package_box, to_do = await asyncio.to_thread(
            _changed_only, before, target, box, keep, others
        )
        undo = kind is PackageKind.UNDO
        final = kind is not PackageKind.FOUNDATION and not undo
        if final:
            build.snapshot_key = self.store.blobs.put(snapshot or before, suffix="schem")
            build.result_key = self.store.blobs.put(target, suffix="schem")
        if to_do == 0:
            if final:
                await self._built(plan, plot, build, "nothing to build, the world shows it")
            elif undo:
                await self._undone(plot, build, "nothing to take down, the world shows it")
            return None
        package = WorkPackage(
            id=new_id("pkg"),
            plan_id=plan.id,
            plot_id=plot.id,
            build_id=build.id,
            plot_key=plot.key,
            kind=kind,
            box=package_box,
            schematic_key=self.store.blobs.put(masked, suffix="schem"),
            schematic_sha256=hashlib.sha256(masked).hexdigest(),
            to_do=to_do,
            left=to_do,
        )
        await self.store.create_package(package)
        LOGGER.info(
            "%s %s of %s is a work package for agents: %d cells to do",
            package.id,
            kind,
            plot.key,
            to_do,
        )
        if final or undo:
            if final:
                build.stage = BuildStage.APPLYING
            build.detail = f"with agents: {package.describe()}"
            await self.store.update_build(build)
            await self._set_status(plot, PlotStatus.BUILDING, build.detail)
        else:
            await self._advance(plot, build, build.stage, f"{build.detail}; {package.describe()}")
        self._publish_package(package)
        return package

    async def _set_detail(self, plot: Plot, detail: str) -> None:
        """A new status detail without a status change (progress)."""
        plot.status_detail = detail
        plot.updated_at = utcnow()
        await self.store.update_plot(plot)
        self.bus.publish(
            "plot.updated",
            {
                "plotId": plot.id,
                "planId": plot.plan_id,
                "key": plot.key,
                "status": str(plot.status),
                "detail": detail,
            },
        )

    def _publish_package(self, package: WorkPackage) -> None:
        self.bus.publish(
            "package.updated",
            {
                "packageId": package.id,
                "planId": package.plan_id,
                "plotId": package.plot_id,
                "key": package.plot_key,
                "kind": str(package.kind),
                "status": str(package.status),
                "agent": package.agent,
                "placed": package.placed,
                "left": package.left,
                "detail": package.describe(),
            },
        )

    def _wake_waiting_captures(self) -> None:
        changed, self._packages_changed = self._packages_changed, asyncio.Event()
        changed.set()

    async def reopen_silent_packages(self) -> int:
        """Open again every claimed package whose agent has gone silent.

        The village run of 2026-11-29: the agents' process was stopped, four
        packages stayed claimed by agents that no longer existed, and nobody
        else could ever take them -- a town hall's foundation with one block
        placed, for good. An agent building a package reports every fifteen
        seconds, so a claim with no word for `claim_silence_seconds` (counted
        from this planner's own start at the earliest) is handed back as a
        ``stopped`` report would have: open, with its progress. Should the
        agent be alive after all, its next report is refused and the package
        is whoever took it since; what both placed stands either way.
        """
        reopened = 0
        async with self._package_lock:
            now = utcnow()
            for package in await self.store.packages(statuses=[PackageStatus.CLAIMED]):
                heard = max(package.updated_at, self._listening_since)
                if (now - heard).total_seconds() < self.claim_silence_seconds:
                    continue
                gone = package.agent
                package.status = PackageStatus.OPEN
                package.agent = ""
                package.detail = f"handed back: no word from {gone} for {int(self.claim_silence_seconds)} s"[:500]
                package = await self.store.update_package(package)
                await self._show_progress(package)
                LOGGER.info("package %s open again: no word from %s", package.id, gone)
                reopened += 1
        if reopened:
            self._wake_waiting_captures()
        return reopened

    async def claim_package(self, package_id: str, agent: str) -> WorkPackage:
        """An agent takes an open package. Its own claim again is no conflict."""
        async with self._package_lock:
            package = await self.store.package(package_id)
            if package is None:
                raise KeyError(package_id)
            if package.status is PackageStatus.CLAIMED and package.agent == agent:
                return package
            if package.status is not PackageStatus.OPEN:
                who = f" by {package.agent}" if package.agent else ""
                raise PackageConflict(f"package {package_id} is {package.status}{who}")
            package.status = PackageStatus.CLAIMED
            package.agent = agent
            package.claimed_at = utcnow()
            package = await self.store.update_package(package)
            await self._show_progress(package)
            return package

    async def report_package(
        self,
        package_id: str,
        agent: str,
        *,
        state: str,
        placed: int,
        left: int,
        missing: dict[str, int],
        problems: list[str],
        detail: str = "",
    ) -> WorkPackage:
        """Progress from the agent building it, and the end of it.

        ``building``: how far it is. ``built``: done, the box shows its
        target; with ``left`` above zero (ct48) it is built but for that many
        single cells its builder could not set, which stay as they are: the
        package ends, and what waits for it (a road's capture over its box,
        the plot's next stage, the acceptance) goes on. ``stopped``: handed back unfinished (the night, materials the
        agent lacks); it is open again with its progress, and whoever takes it
        next builds what is left. ``failed``: it cannot be built as it is (a
        block nobody can get); its plot fails, and a retry plans it again.
        """
        if state not in {"building", "built", "stopped", "failed"}:
            raise ValueError("state must be building, built, stopped or failed")
        async with self._package_lock:
            package = await self.store.package(package_id)
            if package is None:
                raise KeyError(package_id)
            if package.status is not PackageStatus.CLAIMED or package.agent != agent:
                raise PackageConflict(
                    f"package {package_id} is {package.status}"
                    + (f" by {package.agent}" if package.agent else "")
                    + f", not claimed by {agent}"
                )
            package.placed = max(0, int(placed))
            package.left = max(0, int(left))
            package.missing = {str(k): int(v) for k, v in missing.items() if int(v) > 0}
            package.problems = tuple(str(p)[:300] for p in problems[:20])
            package.detail = str(detail)[:500]
            if state == "built":
                package.status = PackageStatus.BUILT
                package.finished_at = utcnow()
            elif state == "failed":
                package.status = PackageStatus.FAILED
                package.finished_at = utcnow()
            elif state == "stopped":
                package.status = PackageStatus.OPEN
                package.agent = ""
            package = await self.store.update_package(package)
            if state == "built":
                await self._package_built(package, agent)
            elif state == "failed":
                await self._package_failed(package, agent)
            else:
                await self._show_progress(package)
            if state != "building":
                self._wake_waiting_captures()
            return package

    async def cancel_packages(self, plot: Plot) -> int:
        """Cancel a plot's packages still out. Returns how many there were.

        A plot whose worker has handed its last package out has no worker any
        more to reach a checkpoint, so it goes back to planned here.
        """
        async with self._package_lock:
            cancelled = 0
            undo = False
            builds: set[str] = set()
            for package in await self.store.packages(
                statuses=OPEN_PACKAGE_STATUSES, plot_id=plot.id
            ):
                package.status = PackageStatus.CANCELLED
                package.finished_at = utcnow()
                package = await self.store.update_package(package)
                builds.add(package.build_id)
                undo = undo or package.kind is PackageKind.UNDO
                self._publish_package(package)
                cancelled += 1
            if cancelled and plot.id not in self._claimed:
                # No worker to reach a checkpoint: a mark left here would stop
                # the plot's next build at its first one.
                self._cancelled.discard(plot.id)
            if cancelled and plot.id not in self._claimed and plot.status is PlotStatus.BUILDING:
                if undo:
                    # An undo called back: the building stands (in part).
                    await self._set_status(plot, PlotStatus.APPLIED, "undo called back")
                else:
                    for build_id in builds:
                        build = await self.store.build(build_id)
                        if build is not None and build.stage is BuildStage.APPLYING:
                            build.stage = BuildStage.CANCELLED
                            build.detail = "cancelled while the agents had it"
                            await self.store.update_build(build)
                    await self._set_status(plot, PlotStatus.PLANNED, "cancelled")
        if cancelled:
            self._wake_waiting_captures()
        return cancelled

    async def _show_progress(self, package: WorkPackage) -> None:
        """A package's progress, on its plot and its build as well."""
        self._publish_package(package)
        plot = await self.store.plot(package.plot_id)
        build = await self.store.build(package.build_id)
        if plot is None or build is None or plot.status is not PlotStatus.BUILDING:
            return
        build.detail = f"with agents: {package.describe()}"
        await self.store.update_build(build)
        await self._set_detail(plot, build.detail)

    async def _package_built(self, package: WorkPackage, agent: str) -> None:
        self._publish_package(package)
        if package.kind is PackageKind.FOUNDATION:
            # The worker waiting to merge the draft onto it goes on by itself.
            build = await self.store.build(package.build_id)
            plot = await self.store.plot(package.plot_id)
            if build is not None and plot is not None:
                await self._advance(plot, build, build.stage, f"{build.detail}; foundation built by {agent}")
            return
        if package.kind is PackageKind.ACCEPTANCE:
            # The building stands as it stood: applied, and now looked over.
            plot = await self.store.plot(package.plot_id)
            if plot is not None and plot.status is PlotStatus.APPLIED:
                await self._set_detail(
                    plot, f"accepted by {agent}: {package.placed} set right{_left_out(package)}"[:500]
                )
            return
        plan = await self.store.plan(package.plan_id)
        plot = await self.store.plot(package.plot_id)
        build = await self.store.build(package.build_id)
        if plan is None or plot is None or build is None:
            return
        if package.kind is PackageKind.UNDO:
            await self._undone(plot, build, f"taken down by {agent}: {package.placed} changed")
            return
        build.placement_id = package.id
        await self._built(
            plan, plot, build, f"built by {agent}: {package.placed} placed{_left_out(package)}"[:500]
        )

    async def _built(self, plan: Plan, plot: Plot, build: Build, detail: str) -> None:
        build.stage = BuildStage.APPLIED
        build.applied_at = utcnow()
        build.detail = detail
        await self.store.update_build(build)
        await self._set_status(plot, PlotStatus.APPLIED, detail)
        await self._finish_plan_if_done(plan)

    async def _undone(self, plot: Plot, build: Build, detail: str) -> None:
        build.stage = BuildStage.UNDONE
        build.detail = detail
        await self.store.update_build(build)
        await self._set_status(plot, PlotStatus.UNDONE, detail)

    async def _package_failed(self, package: WorkPackage, agent: str) -> None:
        self._publish_package(package)
        if package.kind is PackageKind.ACCEPTANCE:
            # The building is built all the same; what the acceptance could not set right is said.
            plot = await self.store.plot(package.plot_id)
            if plot is not None and plot.status is PlotStatus.APPLIED:
                await self._set_detail(plot, f"not accepted ({agent}): {package.detail or 'no reason given'}"[:500])
            return
        plot = await self.store.plot(package.plot_id)
        if plot is None or plot.id in self._claimed:
            # A foundation that fails while the draft is made: its worker
            # finds it when it next waits for the box, and fails the build
            # there (`_world_clear`), as any other failure of its own.
            return
        build = await self.store.build(package.build_id)
        reason = f"{package.kind} failed with {agent}: {package.detail or 'no reason given'}"
        if package.kind is PackageKind.UNDO:
            # The building still stands (in part): applied again, the reason said.
            if build is not None:
                build.detail = reason[:500]
                await self.store.update_build(build)
            if plot.status is PlotStatus.BUILDING:
                await self._set_status(plot, PlotStatus.APPLIED, reason[:500])
            return
        if build is not None and build.stage not in {BuildStage.FAILED, BuildStage.CANCELLED}:
            build.stage = BuildStage.FAILED
            build.detail = reason[:500]
            await self.store.update_build(build)
        if plot.status in {PlotStatus.GENERATING, PlotStatus.PREVIEW, PlotStatus.BUILDING}:
            # ct37: tried again like any failure (a draft with a block no player can have is
            # drafted anew), and given up after the last try.
            await self._fail(plot, None, reason)

    @asynccontextmanager
    async def _generation_slot(self) -> AsyncIterator[None]:
        """Bound generation concurrency, and let the first call warm the cache.

        Two gates in one place because they answer different questions. The
        semaphore is the generator's own quota and holds for the whole run; the
        warmup is a one-off ordering constraint on the very first generation,
        so that the ones after it read a warm prompt cache instead of N cold
        calls each writing their own copy of the same prefix.

        The event is set even when the first build fails: a warmup that never
        completes must not serialise the settlement forever, and a failed call
        has usually written the prefix anyway.
        """
        slots = await self._ensure_inference_slots()
        async with slots:
            if not self.warm_up_first_build or self._cache_warm.is_set():
                yield
                return
            async with self._warmup_lock:
                warming = not self._warmup_claimed
                self._warmup_claimed = True
            if warming:
                LOGGER.info("warming the draft prompt cache with the first generation")
                try:
                    yield
                finally:
                    self._cache_warm.set()
                return
            # Another worker claimed the warmup: wait for it rather than
            # racing it, then fan out for the rest of the settlement.
            await self._cache_warm.wait()
            yield

    async def _ensure_inference_slots(self) -> asyncio.Semaphore:
        """Return the local gate matching the generator's advertised quota.

        Lightweight test doubles and older compatible clients may not expose
        ``capabilities``. They retain the configured planner parallelism; only
        a positive advertised service limit narrows it.
        """
        if self._inference_slots is not None:
            return self._inference_slots
        async with self._inference_slots_lock:
            if self._inference_slots is not None:
                return self._inference_slots
            service_limit: int | None = None
            capabilities = getattr(self.inference, "capabilities", None)
            if callable(capabilities):
                try:
                    document = await asyncio.to_thread(capabilities)
                    raw_limit = (
                        document.get("limits", {}).get("max_concurrent_jobs_per_key")
                        if isinstance(document, dict)
                        else None
                    )
                    if raw_limit is not None:
                        parsed_limit = int(raw_limit)
                        if parsed_limit > 0:
                            service_limit = parsed_limit
                except Exception:  # noqa: BLE001 - discovery must not stop the planner
                    LOGGER.warning(
                        "could not discover inference concurrency; using planner limit %s",
                        self.max_parallel_builds,
                        exc_info=True,
                    )
            effective = min(
                self.max_parallel_builds, service_limit or self.max_parallel_builds
            )
            self.inference_parallelism = effective
            self._inference_slots = asyncio.Semaphore(effective)
            if service_limit is not None and service_limit < self.max_parallel_builds:
                LOGGER.warning(
                    "planner requested %s parallel builds but inference allows %s active jobs; "
                    "generation concurrency is capped at %s",
                    self.max_parallel_builds,
                    service_limit,
                    effective,
                )
            else:
                LOGGER.info("generation concurrency is %s", effective)
            return self._inference_slots

    # -------------------------------------------------------------- undoing

    async def undo_build(self, plot: Plot, build: Build) -> int:
        plan = await self.store.plan(build.plan_id)
        settlement = await self.store.settlement(plan.settlement_id) if plan else None
        channel = WORLD_CHANNEL.set(settlement.world_channel if settlement else None)
        try:
            async with self._history_lock:
                if self.agents:
                    return await self._undo_by_agents(plot, build)
                return await self._undo_build_locked(plot, build)
        finally:
            WORLD_CHANNEL.reset(channel)

    async def _undo_by_agents(self, plot: Plot, build: Build) -> int:
        """Undo built by agents: a package whose target is the world before the build.

        The same target admin mode writes (``_merge_history_transition``: this
        layer toggled off against a fresh capture, newer overlapping work
        kept), handed out instead of applied. With no newer work over the
        box that is the build's snapshot, the ground before it, foundation
        included. Refused while a package over the box is still out, since
        the capture would read a world the agents are still changing.
        Returns 0: nothing is restored until the agents have built it.
        """
        if build.snapshot_key is None or build.result_key is None or build.apply_box is None:
            raise WorldApiError("this build has no complete stored history to undo")
        box = build.apply_box
        dimension = await self._dimension_for_plan(build.plan_id)
        plan = await self.store.plan(build.plan_id)
        if plan is None:
            raise WorldApiError("the build's plan no longer exists")
        async with self._world_lock:
            open_here = [
                package
                for package in await self.store.packages(statuses=OPEN_PACKAGE_STATUSES)
                if boxes_overlap(package.box, box)
            ]
            # w17: an acceptance nobody has taken yet is of a building that is now to go: called back.
            for package in list(open_here):
                if package.kind is PackageKind.ACCEPTANCE and package.status is PackageStatus.OPEN:
                    package.status = PackageStatus.CANCELLED
                    package.finished_at = utcnow()
                    package.detail = "called back: its building is taken down"
                    self._publish_package(await self.store.update_package(package))
                    open_here.remove(package)
            if open_here:
                raise PackageConflict(
                    f"agents are still building {open_here[0].kind} of {open_here[0].plot_key}"
                    " over this box; undo once it is built"
                )
            history = await self._transition_history(build, box)
            current = await asyncio.to_thread(
                self.world.capture, box, capture_mode="exact", dimension=dimension
            )
            if current.apply_box != box or current.capture_box != box:
                raise WorldApiError("exact refresh returned a different box before the undo")
            merged, _ = await asyncio.to_thread(
                _merge_history_transition,
                history,
                current.schematic,
                box,
                target_id=build.id,
                reverse=True,
            )
            await self._hand_out(plan, plot, build, PackageKind.UNDO, box, merged, current.schematic)
        return 0

    async def recover(self) -> int:
        """After a restart, put back in the queue what lost its worker (agents mode).

        A plot with its packages out (``building``) needs no worker: the
        packages are rows, and the agents' reports finish it. A plot that was
        generating or between its draft and its hand-out lost its worker with
        the process, and nothing would ever move it on: it is queued again,
        its interrupted build cancelled, and a foundation package of that
        build still open called back (the next build captures afresh).
        Returns how many plots were queued again.
        """
        if not self.agents:
            return 0
        requeued = 0
        for settlement in await self.store.settlements():
            for plan in await self.store.plans(settlement.id):
                if plan.status is not PlanStatus.RELEASED:
                    continue
                for plot in await self.store.plots(plan.id):
                    if plot.status not in {PlotStatus.GENERATING, PlotStatus.PREVIEW}:
                        continue
                    build = await self.store.latest_build(plot.id)
                    if build is not None and build.stage not in {
                        BuildStage.APPLIED,
                        BuildStage.UNDONE,
                        BuildStage.FAILED,
                        BuildStage.CANCELLED,
                    }:
                        build.stage = BuildStage.CANCELLED
                        build.detail = "interrupted by a restart of the planner"
                        await self.store.update_build(build)
                        for package in await self.store.packages(
                            statuses=OPEN_PACKAGE_STATUSES, build_id=build.id
                        ):
                            package.status = PackageStatus.CANCELLED
                            package.finished_at = utcnow()
                            await self.store.update_package(package)
                            self._publish_package(package)
                    await self._set_status(plot, PlotStatus.PLANNED, "interrupted by a restart")
                    await self._set_status(plot, PlotStatus.QUEUED, "queued again after a restart")
                    requeued += 1
                # w23: a plan at its end keeps its last round whole across a restart: what is
                # not handed out of it yet (a road's acceptance, which an older planner did
                # not make) is handed out now. Each is made once for its build.
                plots = await self.store.plots(plan.id)
                still = {PlotStatus.QUEUED, PlotStatus.GENERATING, PlotStatus.PREVIEW, PlotStatus.BUILDING}
                if plots and not any(plot.status in still for plot in plots):
                    await self._hand_out_acceptance(plan, plots)
        if requeued:
            LOGGER.info("%d plots queued again after a restart", requeued)
        return requeued

    async def _undo_build_locked(self, plot: Plot, build: Build) -> int:
        """Undo only the changes that still belong to this build.

        The full pre-placement snapshot is deliberately not replayed. Every
        overlapping before/after mask is layered in stable placement order, so
        later structures stay visible and an already-undone older structure is
        not resurrected when a newer one is removed afterward. A fresh exact
        capture additionally preserves changes outside planner history.
        """
        if build.snapshot_key is None:
            raise WorldApiError("this build has no stored snapshot")
        if build.result_key is None:
            raise WorldApiError("this build has no stored result for a selective undo")
        if build.apply_box is None:
            raise WorldApiError("this build has no recorded box")
        settlement_dimension = await self._dimension_for_plan(build.plan_id)
        _, placed, preserved = await self._transition_and_apply(
            build,
            reverse=True,
            placement_id=new_request_id(),
            dimension=settlement_dimension,
        )
        build.stage = BuildStage.UNDONE
        preservation = f", preserved {preserved} newer blocks" if preserved else ""
        build.detail = f"restored {placed.changed_blocks} blocks{preservation}"
        await self.store.update_build(build)
        await self._set_status(
            plot, PlotStatus.UNDONE, f"restored {placed.changed_blocks} blocks"
        )
        return placed.changed_blocks

    async def redo_build(self, plot: Plot, build: Build) -> Build:
        async with self._history_lock:
            return await self._redo_build_locked(plot, build)

    async def _redo_build_locked(self, plot: Plot, build: Build) -> Build:
        """Place a stored result again, without generating anything.

        This is why the generated schematic is kept. A retry re-runs the whole
        pipeline and pays for it; putting back exactly the building that was
        just taken away is a file copy. It also means undo/redo can be used to
        compare a building against the ground it replaced without the
        comparison costing a token every time.

        A fresh Build row, not a mutated one: the world it went into was not
        the same world the second time, so it has its own snapshot, and the
        history should say the building was placed twice.
        """
        if build.result_key is None:
            raise WorldApiError("this build has no stored result to place again")
        if build.snapshot_key is None:
            raise WorldApiError("this build has no stored snapshot for a selective redo")
        if build.apply_box is None:
            raise WorldApiError("this build has no recorded box")
        dimension = await self._dimension_for_plan(build.plan_id)

        repeat = await self.store.create_build(
            Build(
                id=new_id("bld"),
                plot_id=plot.id,
                plan_id=build.plan_id,
                stage=BuildStage.APPLYING,
                detail="re-placing a stored result",
                request_id=new_request_id(),
                apply_box=build.apply_box,
                draft_box=build.draft_box,
                job_id=build.job_id,
                model=build.model,
                # Zero on purpose: nothing was generated, so nothing was spent.
                # Charging the plan again for a file copy would make the budget
                # lie about what the settlement cost.
            )
        )
        _, placed, preserved = await self._transition_and_apply(
            build,
            reverse=False,
            placement_id=repeat.request_id,
            dimension=dimension,
        )
        # A redo reactivates the original logical layer at its original place
        # in history. Storing only the visible diff here would lose portions
        # currently hidden by a newer building; undoing that newer building
        # later would then fail to reveal this redone one underneath it.
        repeat.result_key = build.result_key
        repeat.snapshot_key = build.snapshot_key
        repeat.placement_id = placed.placement_id
        repeat.applied_at = build.applied_at or build.created_at
        repeat.stage = BuildStage.APPLIED
        preservation = f", preserved {preserved} newer blocks" if preserved else ""
        repeat.detail = f"{placed.changed_blocks} blocks (re-placed{preservation})"
        await self.store.update_build(repeat)
        await self._set_status(plot, PlotStatus.APPLIED, f"re-placed {placed.changed_blocks} blocks")
        return repeat

    # -------------------------------------------------------------- plumbing

    async def _claim(self) -> tuple[Settlement, Plan, Plot] | None:
        """The next queued plot of a released plan, oldest plan first.

        Under a lock, and marking the plot taken before returning it. The row
        does not leave ``queued`` until the build's first status write, and
        that is several awaits later -- long enough for a second worker to scan
        the same table and pick the same plot.
        """
        async with self._claim_lock:
            # ct1: the districts of a town are built by a team each, at the same time. Taken
            # oldest plan first, the first district's last house would be drafted before the
            # second district's first, and the second team would stand idle. So among
            # settlements that are districts (they have a channel, or a town names them) the
            # next plot is the one of the plan with the fewest plots at work now.
            turn: list[tuple[int, Settlement, Plan, Plot]] = []
            settlements = list(reversed(await self.store.settlements()))
            # eyes2: an agent's own settlement (eyes1: read through that agent's bots) takes
            # turns as a district does. Taken oldest plan first, the first agent's buildings
            # held every slot while their packages waited for a builder, and a second agent
            # of the planner got none of its own (the trial of 2026-12-15: three minutes, until
            # the limit was raised); and a settlement whose agent had left the game was tried
            # first for ever, each try a worker waiting for ground nobody reads. Now the
            # slots are shared among the agents that are there (an agent's plans oldest
            # first, as before), and a settlement whose agent is away waits without a worker.
            own = await self._agents_at_work(settlements)
            given: set[str] = set()
            for settlement in settlements:
                agent = agents_channel(settlement)
                if agent is not None and agent not in own:
                    continue
                for plan in reversed(await self.store.plans(settlement.id)):
                    if plan.status is not PlanStatus.RELEASED:
                        continue
                    plots = await self.store.plots(plan.id)
                    # Roads come after the buildings of their plan, as the plan's order
                    # means them to: a road built first leaves its lamps and its paving in
                    # a building's site before the building has even captured it (w5b: a
                    # torch refused by a cottage's terraform, built by agents; w8: in admin
                    # mode the same, a free worker paving both roads in seconds while the
                    # three buildings were drafted, and every terraform then refused the
                    # road's cobblestone). The road stays queued, holding no worker, until
                    # every building has been placed (its package out, built by agents) or
                    # has ended.
                    buildings_pending = any(
                        other.kind not in LAID_KINDS
                        and other.status
                        in {PlotStatus.QUEUED, PlotStatus.GENERATING, PlotStatus.PREVIEW}
                        for other in plots
                    )
                    for plot in plots:
                        if plot.id in self._claimed:
                            continue
                        # ct19: a town's wall waits as a road does, for the same reason: it
                        # stands on the ground the buildings' earthwork left.
                        if plot.kind in LAID_KINDS and buildings_pending:
                            continue
                        if plot.status is PlotStatus.QUEUED and plot.placed:
                            # ct37: a plot that failed waits a while before its next try.
                            if self._waits_for_its_next_try(plot):
                                continue
                            district = plan.note.startswith(DISTRICT_NOTE)
                            if agent is not None and not district:
                                # One plot an agent at a time, of its oldest plan that has one.
                                if agent not in given:
                                    given.add(agent)
                                    if own[agent] < max(1, self.max_parallel_builds // len(own)):
                                        turn.append((own[agent], settlement, plan, plot))
                                break
                            if not district:
                                if turn:
                                    break
                                self._claimed.add(plot.id)
                                return (settlement, plan, plot)
                            at_work = sum(
                                1
                                for other in plots
                                if other.id in self._claimed
                                or other.status in {PlotStatus.GENERATING, PlotStatus.PREVIEW}
                            )
                            # ct3: a district holds no more than its share of the build slots.
                            # A plot keeps its slot while agents build its foundation, which is
                            # minutes: the district released first took every slot, and the
                            # second manager's district got none (the town series, 2026-11-30).
                            managers = 1
                            if self.managers_at_work is not None:
                                try:
                                    managers = max(1, int(await self.managers_at_work(plan)))
                                except Exception:  # noqa: BLE001 - a share not known is a whole one
                                    managers = 1
                            if at_work >= max(1, self.max_parallel_builds // managers):
                                break
                            turn.append((at_work, settlement, plan, plot))
                            break
            if turn:
                _, settlement, plan, plot = min(turn, key=lambda entry: entry[0])
                self._claimed.add(plot.id)
                return (settlement, plan, plot)
        return None

    async def _agents_at_work(self, settlements: list[Settlement]) -> dict[str, int]:
        """eyes2: the agents whose own settlements have plots to build now, and how many of each are at work.

        By channel (``agent:<name>@<world>``, eyes1). An agent counts while it fetches its
        channel's questions (``channel_listening``) and a released plan of its settlements has a
        plot queued or at work; the build slots are shared among those. A plot is at work from
        its claim until it is applied or failed, so also while its packages wait for a builder.
        """
        at_work: dict[str, int] = {}
        for settlement in settlements:
            agent = agents_channel(settlement)
            if agent is None:
                continue
            if self.channel_listening is not None and not self.channel_listening(agent):
                continue
            for plan in await self.store.plans(settlement.id):
                if plan.status is not PlanStatus.RELEASED or plan.note.startswith(DISTRICT_NOTE):
                    continue
                plots = await self.store.plots(plan.id)
                busy = sum(
                    1
                    for plot in plots
                    if plot.id in self._claimed
                    or plot.status in {PlotStatus.GENERATING, PlotStatus.PREVIEW}
                )
                if busy or any(plot.status is PlotStatus.QUEUED and plot.placed for plot in plots):
                    at_work[agent] = at_work.get(agent, 0) + busy
        return at_work

    def _release(self, plot: Plot) -> None:
        self._claimed.discard(plot.id)

    async def _world_call(self, call, *args, **kwargs):
        """Every touch of the world, one at a time, in a worker thread.

        A helper rather than a lock taken at each call site, so a new world
        call cannot be added without it. The mod is one world on one logical
        server thread: concurrent captures would queue there anyway and could
        outlive its read timeout, and concurrent applies would interleave
        block writes whose *order* is what the undo history is sorted by.

        Only the middle of a build -- the `/v1` job, which is a network call
        into somebody else's process -- was ever able to overlap, and that is
        the whole of what parallel builds buy.
        """
        async with self._world_lock:
            return await asyncio.to_thread(call, *args, **kwargs)

    async def _advance(self, plot: Plot, build: Build, stage: BuildStage, detail: str) -> None:
        build.stage = stage
        build.detail = detail
        await self.store.update_build(build)
        if stage is BuildStage.CAPTURING and plot.status is PlotStatus.QUEUED:
            await self._set_status(plot, PlotStatus.GENERATING, detail)
        else:
            self.bus.publish(
                "build.updated",
                {
                    "buildId": build.id,
                    "plotId": plot.id,
                    "planId": build.plan_id,
                    "stage": str(stage),
                    "detail": detail,
                },
            )

    async def _set_status(self, plot: Plot, status: PlotStatus, detail: str) -> None:
        updated = plot.with_status(status, detail)
        # Mutating in place keeps the caller's reference current; the worker
        # threads one Plot object through a whole build.
        plot.status = updated.status
        plot.status_detail = updated.status_detail
        plot.updated_at = updated.updated_at
        await self.store.update_plot(plot)
        self.bus.publish(
            "plot.updated",
            {
                "plotId": plot.id,
                "planId": plot.plan_id,
                "key": plot.key,
                "status": str(status),
                "detail": detail,
            },
        )

    async def _requeue(
        self, plot: Plot, build: Build, reason: str, *, stage: BuildStage = BuildStage.FAILED
    ) -> None:
        build.stage = stage
        build.detail = reason
        await self.store.update_build(build)
        if plot.status is not PlotStatus.QUEUED:
            await self._set_status(plot, PlotStatus.PLANNED, reason)
            await self._set_status(plot, PlotStatus.QUEUED, reason)
        else:
            self.bus.publish(
                "plot.blocked",
                {"plotId": plot.id, "planId": plot.plan_id, "key": plot.key, "reason": reason},
            )

    async def _fail(self, plot: Plot, build: Build | None, reason: str) -> None:
        """A plot's try has failed: tried again by itself, or given up (ct37).

        The castle town of 2026-12-01 was helped by hand five times, and each
        time the hand did what a second try does: two buildings whose draft
        named a block the game does not have were queued again through the
        planner and drafted well; a building refused for ground a neighbour
        had cut, and a road refused under a left-over block, would have gone
        through once the ground was read again. So a failure is not the end:
        the plot is queued again, :attr:`plot_tries` times in all, each try
        later than the one before so that what stood in its way can end.
        After the last it is given up, and its status says so and why. A plot
        given up no longer holds its plan: the others are built and accepted,
        the district and the town end, and a person may still queue it again.
        """
        if build is not None and build.stage is not BuildStage.FAILED:
            build.stage = BuildStage.FAILED
            build.detail = reason[:500]
            await self.store.update_build(build)
        tried = sum(1 for earlier in await self.store.builds_for_plot(plot.id) if earlier.stage is BuildStage.FAILED)
        tried = max(1, tried)
        if tried < self.plot_tries:
            self._retry_after[plot.id] = asyncio.get_running_loop().time() + self.plot_retry_seconds * tried
            again = f"try {tried + 1} of {self.plot_tries} to come (before: {reason})"[:500]
            LOGGER.warning("%s failed (%s); it is tried again, %s of %s", plot.key, reason[:200], tried + 1, self.plot_tries)
            fresh = await self.store.plot(plot.id) or plot
            if fresh.status is not PlotStatus.QUEUED:
                await self._set_status(fresh, PlotStatus.PLANNED, again)
                await self._set_status(fresh, PlotStatus.QUEUED, again)
            self.wake()
            return
        self._retry_after.pop(plot.id, None)
        given_up = reason if self.plot_tries == 1 else f"given up after {tried} tries: {reason}"
        await self._set_status(plot, PlotStatus.FAILED, given_up[:500])
        # The plan may end with it: its buildings are accepted without this one. (Until ct37 a
        # plan whose last plot failed was never looked at again, and had no last round.)
        await self._finish_plan_if_done_by_id(plot.plan_id)

    def _waits_for_its_next_try(self, plot: Plot) -> bool:
        until = self._retry_after.get(plot.id)
        if until is None:
            return False
        if asyncio.get_running_loop().time() >= until:
            del self._retry_after[plot.id]
            return False
        return True

    async def _tries_behind(self, plot: Plot) -> int:
        return sum(1 for earlier in await self.store.builds_for_plot(plot.id) if earlier.stage is BuildStage.FAILED)

    def _check_cancelled(self, plot: Plot) -> None:
        if plot.id in self._cancelled:
            raise _Cancelled()

    async def _hand_out_acceptance(self, plan: Plan, plots: list[Plot]) -> None:
        """The settlement's last round: one acceptance package for every building.

        w17, the owner after the village run of 2026-11-30: single blocks were
        missing in finished houses (an agent had dug its way through and not
        set them again) and helper blocks stood in them, and nothing looked at
        a building once its package was reported built. When every plot of the
        plan has ended, each applied building gets a package whose target is
        its whole draft box as the build's result has it, no cell left "as it
        is": the agent that takes it (any of the settlement's team, since the
        agent repository's round ct33; first its parent agent alone) sets what
        is missing, digs what does not belong, and so accepts the building. Once made for a build, never made again: an acceptance that
        failed is its owner's to look at, not a loop.
        """
        existing = await self.store.packages(plan_id=plan.id)
        for plot in plots:
            if plot.kind in LAID_KINDS and plot.status is PlotStatus.APPLIED:
                await self._hand_out_road_acceptance(plan, plot, existing)
                continue
            if plot.kind is not PlotKind.BUILDING or plot.status is not PlotStatus.APPLIED:
                continue
            build = await self.store.latest_build(plot.id)
            if build is None or build.result_key is None or build.apply_box is None or build.draft_box is None:
                continue
            if any(p.build_id == build.id and p.kind is PackageKind.ACCEPTANCE for p in existing):
                continue
            try:
                result = self.store.blobs.get(build.result_key)
            except KeyError:
                continue
            target, cells = await asyncio.to_thread(_cut_box, result, build.apply_box, build.draft_box)
            package = WorkPackage(
                id=new_id("pkg"),
                plan_id=plan.id,
                plot_id=plot.id,
                build_id=build.id,
                plot_key=plot.key,
                kind=PackageKind.ACCEPTANCE,
                box=build.draft_box,
                schematic_key=self.store.blobs.put(target, suffix="schem"),
                schematic_sha256=hashlib.sha256(target).hexdigest(),
                to_do=cells,
                left=cells,
            )
            await self.store.create_package(package)
            LOGGER.info("%s acceptance of %s is a work package: %d cells to check", package.id, plot.key, cells)
            self._publish_package(package)

    async def _hand_out_road_acceptance(
        self, plan: Plan, plot: Plot, existing: list[WorkPackage]
    ) -> None:
        """A road is accepted too: its own package once more, as the last round's.

        w23, the owner on 2026-11-30: "the roads are all gone again". The
        agents had taken the gravel of the roads already built to pave the
        next one (61 of the 150 cells of three roads lay as planned when the
        last was handed out). The road's package names exactly the cells the
        road changed, so the same target handed out again sets what was taken
        and leaves the ground beside it as it is. Once for a build, as a
        building's.
        """
        build = await self.store.latest_build(plot.id)
        if build is None:
            return
        mine = [p for p in existing if p.build_id == build.id]
        if any(p.kind is PackageKind.ACCEPTANCE for p in mine):
            return
        # ct19: a piece of a town's wall is accepted the same way, by its own package.
        road = next(
            (
                p
                for p in mine
                if p.kind in {PackageKind.ROAD, PackageKind.WALL} and p.status is PackageStatus.BUILT
            ),
            None,
        )
        if road is None:
            return
        package = WorkPackage(
            id=new_id("pkg"),
            plan_id=plan.id,
            plot_id=plot.id,
            build_id=build.id,
            plot_key=plot.key,
            kind=PackageKind.ACCEPTANCE,
            box=road.box,
            schematic_key=road.schematic_key,
            schematic_sha256=road.schematic_sha256,
            to_do=road.to_do,
            left=road.to_do,
        )
        await self.store.create_package(package)
        LOGGER.info("%s acceptance of %s is a work package: %d cells to check", package.id, plot.key, road.to_do)
        self._publish_package(package)

    async def _finish_plan_if_done(self, plan: Plan) -> None:
        plots = await self.store.plots(plan.id)
        # Built by agents, a preview is a plot whose packages are still out.
        unfinished = {PlotStatus.QUEUED, PlotStatus.GENERATING} | (
            {PlotStatus.PREVIEW, PlotStatus.BUILDING} if self.agents else set()
        )
        if any(plot.status in unfinished for plot in plots):
            return
        if self.agents:
            await self._hand_out_acceptance(plan, plots)
        self.bus.publish(
            "plan.finished",
            {
                "planId": plan.id,
                "applied": sum(1 for plot in plots if plot.status is PlotStatus.APPLIED),
                "failed": sum(1 for plot in plots if plot.status is PlotStatus.FAILED),
            },
        )

    async def _finish_plan_if_done_by_id(self, plan_id: str) -> None:
        plan = await self.store.plan(plan_id)
        if plan is not None:
            await self._finish_plan_if_done(plan)

    async def _dimension_for_plan(self, plan_id: str) -> str:
        plan = await self.store.plan(plan_id)
        if plan is None:
            return "minecraft:overworld"
        settlement = await self.store.settlement(plan.settlement_id)
        return settlement.dimension if settlement else "minecraft:overworld"


def _crop_capture(capture) -> bytes:
    """A capture cut to its apply box: the world there, as a placement replaces it."""
    if capture.capture_box == capture.apply_box:
        return capture.schematic
    low, high = capture.apply_box
    size = tuple(high[axis] - low[axis] + 1 for axis in range(3))
    return Canvas.decode(capture.schematic, origin=capture.capture_box[0]).crop(low, size).encode()


#: The agent's "leave as is" (its src/build/blockState.ts UNSEEN): a cell its diff
#: neither places nor digs. Namespaced ids of others pass through /v1 and the
#: agent's reader alike.
LEAVE_AS_IS = "mcagent:unseen"


def _cleared_plant(before: str, after: str) -> bool:
    """A plant (or tree) taken away, leaving air or the water it stood in."""
    return is_vegetation(before) and base_block(after) in {
        "minecraft:air",
        "minecraft:cave_air",
        "minecraft:water",
    }


#: How far the captured ground may be off the survey where agents build (see `__init__`).
AGENTS_SURVEY_TOLERANCE = 4


def _cut_box(schematic: bytes, outer, inner):
    """``inner`` cut out of a schematic of ``outer``, every cell as it is; and how many of its cells are no air."""
    low = outer[0]
    canvas = Canvas.decode(schematic, origin=low)
    lo = [int(inner[0][axis]) - int(low[axis]) for axis in range(3)]
    hi = [int(inner[1][axis]) - int(low[axis]) + 1 for axis in range(3)]
    window = np.array(canvas.blocks[lo[0] : hi[0], lo[1] : hi[1], lo[2] : hi[2]], dtype=object, copy=True)
    solid = int(np.count_nonzero(np.vectorize(lambda name: not str(name).startswith("minecraft:air"))(window))) if window.size else 0
    origin = tuple(int(inner[0][axis]) for axis in range(3))
    return Canvas(origin=origin, blocks=window, data_version=canvas.data_version).encode(), solid


def _site_box(draft_box, apply_box, seam: int):
    """The ground a building's packages write: its draft box and the seam round it.

    The earthwork ends where the seam ends (the grade's influence is zero past
    ``seam`` blocks from the footprint), and outside its own columns a package
    changes nothing else (`_changed_only`). The height is the apply box's: a
    cut or a felled tree may reach above and below the draft. Never wider than
    the apply box itself.
    """
    low, high = draft_box
    a_low, a_high = apply_box
    grow = max(0, int(seam))
    return (
        (max(int(a_low[0]), int(low[0]) - grow), int(a_low[1]), max(int(a_low[2]), int(low[2]) - grow)),
        (min(int(a_high[0]), int(high[0]) + grow), int(a_high[1]), min(int(a_high[2]), int(high[2]) + grow)),
    )


def _changed_only(before: bytes, target: bytes, box, keep=None, avoid=()):
    """The cells of ``box`` the target changes against ``before``, for agents.

    Returns the target cut to the smallest box holding every changed cell, each
    unchanged cell in it marked :data:`LEAVE_AS_IS`; that box; and how many
    cells changed. ``(b"", box, 0)`` when none did. No margin round them: an
    unchanged cell needs no work, a block's support is read from the world as
    it stands, and connections and stair shapes are the game's.

    With ``keep`` (a plot's draft box), the terraform's clearing of plants and
    trees outside the plot's columns is no change either: admin mode clears its
    cleanup ring with one write, agents would dive for every stalk of seagrass
    in it (w5c run 5). The earthwork there, and everything on the plot, stays,
    and so does a plant (a whole tree) on ground the earthwork takes away: it
    would be left floating.

    ``avoid`` are boxes this package may not touch at all: the draft boxes of
    the plan's other buildings, whose own packages are out at the same time.
    """
    low = box[0]
    first = Canvas.decode(before, origin=low)
    second = Canvas.decode(target, origin=low)
    if first.size != second.size:
        raise ValueError(f"target has size {second.size}, the world {first.size}")
    changed = first.blocks != second.blocks
    for other in avoid:
        o_low = [max(0, int(other[0][axis]) - int(low[axis])) for axis in range(3)]
        o_high = [min(int(first.size[axis]), int(other[1][axis]) - int(low[axis]) + 1) for axis in range(3)]
        if all(o_low[axis] < o_high[axis] for axis in range(3)):
            changed[o_low[0] : o_high[0], o_low[1] : o_high[1], o_low[2] : o_high[2]] = False
    if keep is not None:
        k_low = tuple(int(keep[0][axis]) - int(low[axis]) for axis in range(3))
        k_high = tuple(int(keep[1][axis]) - int(low[axis]) for axis in range(3))
        # x, then y upward, then z: the cell below is decided before the one above it.
        for ix, iy, iz in np.argwhere(changed):
            on_plot = k_low[0] <= ix <= k_high[0] and k_low[2] <= iz <= k_high[2]
            standing = iy == 0 or not changed[ix, iy - 1, iz]
            if (
                not on_plot
                and standing
                and _cleared_plant(str(first.blocks[ix, iy, iz]), str(second.blocks[ix, iy, iz]))
            ):
                changed[ix, iy, iz] = False
    count = int(np.count_nonzero(changed))
    if count == 0:
        return b"", box, 0
    cells = np.argwhere(changed)
    lo = cells.min(axis=0)
    hi = cells.max(axis=0) + 1
    window = np.array(second.blocks[lo[0]:hi[0], lo[1]:hi[1], lo[2]:hi[2]], dtype=object, copy=True)
    window[~changed[lo[0]:hi[0], lo[1]:hi[1], lo[2]:hi[2]]] = LEAVE_AS_IS
    origin = tuple(int(low[axis]) + int(lo[axis]) for axis in range(3))
    top = tuple(int(low[axis]) + int(hi[axis]) - 1 for axis in range(3))
    masked = Canvas(origin=origin, blocks=window, data_version=second.data_version).encode()
    return masked, (origin, top), count


def _earlier_roads(plots: list[Plot], plot: Plot, style) -> set[tuple[int, int]]:
    """The columns of the plan's roads that come before ``plot`` in its order.

    The order is the plan's own (a plot's position), which no build changes: a
    road added later, a main street or one drawn by hand, comes after the lanes
    that were there, whichever of them is built first. A road that failed or
    was undone keeps its columns too, as a building keeps its footprint: its
    retry paves them.
    """
    claimed: set[tuple[int, int]] = set()
    for other in plots:
        if other.id == plot.id:
            break
        if other.kind is PlotKind.ROAD and other.road_cells:
            claimed |= road_claim(
                [tuple(cell) for cell in other.road_cells], style, other.road_profile
            )
    return claimed


def _pave_capture(
    capture,
    plot: Plot,
    style,
    keep_clear: set[tuple[int, int]] | None = None,
    yield_to: set[tuple[int, int]] | None = None,
):
    """Decode a capture, paint the road into the apply box, hand it back.

    Cropping to the apply box first is not a detail: a capture is grown by the
    model's context halo, and the mod requires an incoming schematic to fill
    its box *exactly*. Encoding the whole capture would land the road at an
    offset nobody chose.
    """
    low, high = capture.apply_box
    size = tuple(high[axis] - low[axis] + 1 for axis in range(3))
    canvas = Canvas.decode(capture.schematic, origin=capture.capture_box[0]).crop(low, size)
    paved = pave(
        canvas,
        [tuple(cell) for cell in plot.road_cells],
        style,
        profile=plot.road_profile,
        keep_clear=keep_clear,
        yield_to=yield_to,
        # ct36: what somebody set down on the road's line (a chest, a post) does not fail the
        # road: it is laid up to it on both sides, and its detail says so.
        leave_standing=standing_allowed(len(plot.road_cells)),
    )
    return canvas.encode(), paved


def _road_band(plot: Plot) -> dict[tuple[int, int], int]:
    """World column -> the height a road plot's paved band holds there (no kerb, no lamp)."""
    points = plot.road_profile
    if not points:
        return {}
    return road_levels(
        [(point.x, point.z) for point in points],
        [point.y for point in points],
        [max(1, int(point.width)) for point in points],
        [(str(point.shape), str(point.facing)) for point in points],
    )


def _left_out(package: WorkPackage) -> str:
    """ct48: what a package that is built but for single cells says of them, for its plot's detail."""
    if package.left <= 0:
        return ""
    cells = "1 cell" if package.left == 1 else f"{package.left} cells"
    why = f" ({package.detail})" if package.detail else ""
    return f", {cells} left as found{why}"


def _wall_material(plot: Plot) -> str:
    """The block a wall plot is built of: the last of its labels (`service/towns.py` writes it)."""
    material = plot.labels[-1] if plot.labels else ""
    if ":" not in material:
        raise ValueError(f"wall plot {plot.key} names no block to be built of")
    return material


def _wall_capture(capture, plot: Plot, material: str, others: list[Plot]):
    """Decode a capture, raise the wall's piece in its apply box, hand it back.

    The plan's roads decide where the wall stands aside: a column a road paves
    is the road's up to its headroom, whatever the order the two are built in.
    A column of a gate's way that no road paves is cleared beside the street
    that leads through the gate; a gate no street was led to stays wall.
    """
    low, high = capture.apply_box
    size = tuple(high[axis] - low[axis] + 1 for axis in range(3))
    canvas = Canvas.decode(capture.schematic, origin=capture.capture_box[0]).crop(low, size)
    roads: dict[tuple[int, int], int] = {}
    for other in others:
        if other.kind is PlotKind.ROAD:
            for column, level in _road_band(other).items():
                roads.setdefault(column, level)
    ways: dict[tuple[int, int], int] = {}
    reach = 2 * GATE_HALF
    for point in plot.road_profile:
        column = (point.x, point.z)
        if point.shape != "gate" or column in roads:
            continue
        near = [
            (abs(dx) + abs(dz), roads[(point.x + dx, point.z + dz)])
            for dx in range(-reach, reach + 1)
            for dz in range(-reach, reach + 1)
            if (point.x + dx, point.z + dz) in roads
        ]
        if near:
            ways[column] = min(near)[1]
    walled = raise_wall(
        canvas,
        [(point.x, point.z, point.y, point.shape) for point in plot.road_profile],
        material,
        roads=roads,
        ways=ways,
    )
    return canvas.encode(), walled


def _generation_prompt(plot: Plot, *, deterministic: bool = False) -> str:
    """Give the draft stage the foundation decision behind its world box."""
    fit = plot.fit
    if fit is None:
        return _within_prompt_limit(plot.prompt, "")
    contact_instruction = (
        "A deterministic terrain pass owns all cutting, filling, grading, and vegetation "
        "cleanup outside the draft box. Generate only the requested structure inside the "
        "draft region; keep its main structure level and do not add surrounding terrain, "
        "trees, decoration, or model-generated seam structures."
        if deterministic
        else
        "Keep the main structure level; resolve the remaining contact with foundations, "
        "retaining edges, steps, or supports inside the blend region."
    )
    context = (
        f"{_water_note(fit)}"
        "Foundation context: use the supplied world context and blend the build into the "
        f"selected horizontal plane. The site is {fit.descriptor}; terrain reaches "
        f"{fit.max_cut_depth} blocks above and {fit.max_fill_depth} blocks below the plane. "
        f"The footprint needs {fit.cut_volume} cut blocks and {fit.fill_volume} fill blocks "
        f"({fit.earthwork_per_block:.2f} weighted blocks per footprint column). "
        f"The solid main-floor/entrance layer is local y={plot.grade_y}; local layers below "
        "it are below terrain grade and may contain footings or requested underground rooms. "
        f"{contact_instruction}"
    )
    return _within_prompt_limit(plot.prompt, context)


#: Footprint fraction at which a site stops being a bank and starts being
#: water. Matches `TerrainFit.descriptor`, which calls the same thing "over
#: water" -- the two must agree or the prompt contradicts itself in one line.
OVER_WATER_FRACTION = 0.6


def _water_note(fit) -> str:
    """Say out loud that the site is wet, when it is.

    The measured fact was already in the prompt -- "the site is over water" --
    buried in a sentence about cut and fill, and the draft stage read it as
    scenery. It designed a building with a stone plinth and a cellar and put it
    in a lake. What was missing was not the measurement but the *instruction*,
    so this is one, in front of the geometry rather than inside it.

    Deterministic on purpose, and deliberately duplicated with what the
    composer is told about the site: the composer writes the brief once, and
    this still has to be right after a building has been dragged onto the water
    by hand, or planned without a model at all.
    """
    if fit.water_fraction >= OVER_WATER_FRACTION:
        return (
            "This building stands OVER WATER: its footprint is open water, not ground. "
            "Carry it above the waterline on piles, stilts or a piered deck and let the "
            "water run underneath; do not fill the site in, and do not give it a cellar "
            "or a plinth cut into a bank. Its main entrance is reached from a jetty, so "
            "put a landing or a walkway deck at the door. Choose materials and a "
            "silhouette that belong on water.\n\n"
        )
    if fit.water_fraction > 0.0:
        return (
            f"This is a waterline site: {fit.water_fraction:.0%} of the footprint is "
            "water. Treat the wet edge as a quay, slipway or piled bank that the "
            "building steps down to, rather than as ground to fill in.\n\n"
        )
    return ""


def _within_prompt_limit(brief: str, context: str) -> str:
    """Compose the brief and the measured context inside the manifest bound.

    The context is measured fact about the box the build is generated for and
    is never the part that gets cut; the brief is prose, and losing its tail
    costs less than losing the whole building to an `invalid_manifest` refusal.
    In practice this never fires -- a plot prompt is capped at 1024 by the
    planner's own API and the bound is four times that -- but the two limits
    live in different repositories, and a job must not fail because they drift.
    """
    composed = f"{brief}\n\n{context}" if context else brief
    if len(composed) <= MAX_GENERATION_PROMPT:
        return composed
    room = MAX_GENERATION_PROMPT - len(context) - len(ELLIPSIS) - 2
    if room <= 0:
        # Nothing but context fits. Send that rather than a truncated sentence
        # of it: the geometry is what the draft stage cannot do without.
        LOGGER.warning("generation prompt: no room left for the brief; sending context only")
        return context[:MAX_GENERATION_PROMPT]
    LOGGER.warning(
        "generation prompt: brief trimmed from %d to %d characters to stay inside the manifest limit",
        len(brief),
        room,
    )
    return f"{brief[:room]}{ELLIPSIS}\n\n{context}"


class _Cancelled(RuntimeError):
    """Internal: the plot was cancelled between checkpoints."""


def _draft_box(plot: Plot):
    """The build box itself, which is the LLM draft region."""
    if plot.origin is None:
        return None
    low_y = int(plot.origin[1])
    if plot.kind is PlotKind.BUILDING and plot.ground is not None:
        low_y = int(plot.ground) - int(plot.grade_y)
    low = (int(plot.origin[0]), low_y, int(plot.origin[2]))
    return (
        low,
        (
            plot.origin[0] + int(plot.size[0]) - 1,
            low_y + int(plot.size[1]) - 1,
            plot.origin[2] + int(plot.size[2]) - 1,
        ),
    )


def _apply_box(plot: Plot, blend_margin: int):
    """The draft box grown by the blend margin: what actually gets written.

    The ring between the two is what the voxel model regenerates to join the
    build to the ground it stands on, which is why a plot on a slope does not
    need flat ground to look like it belongs there.
    """
    draft = _draft_box(plot)
    if draft is None:
        return None
    margin = int(blend_margin)
    return (
        tuple(draft[0][axis] - margin for axis in range(3)),
        tuple(draft[1][axis] + margin for axis in range(3)),
    )


def _relative_keeps(
    keeps: tuple[tuple[tuple[int, int, int], tuple[int, int, int]], ...],
    apply_box: tuple[tuple[int, int, int], tuple[int, int, int]],
) -> list[tuple[tuple[int, int, int], tuple[int, int, int]]]:
    """World keep boxes in the manifest's own frame, clipped to the apply box.

    Clipped rather than rejected. A keep is a promise about ground the plot
    lands on, and the part of it that lies outside the box was never at risk
    in the first place -- the apply cannot reach there. Sending it whole would
    have `/v1` refuse the request over a region that describes blocks nobody
    was going to write.
    """
    low, high = apply_box
    regions: list[tuple[tuple[int, int, int], tuple[int, int, int]]] = []
    for origin, size in keeps:
        start = tuple(max(int(origin[axis]), int(low[axis])) for axis in range(3))
        stop = tuple(
            min(int(origin[axis]) + int(size[axis]) - 1, int(high[axis]))
            for axis in range(3)
        )
        if any(stop[axis] < start[axis] for axis in range(3)):
            continue
        regions.append(
            (
                tuple(start[axis] - int(low[axis]) for axis in range(3)),
                tuple(stop[axis] - start[axis] + 1 for axis in range(3)),
            )
        )
    return regions


def _effective_blend_margin(plot: Plot, maximum: int) -> int:
    """The plot-specific seam, capped by the frozen plan setting."""
    from settlement_planner.placement import recommended_blend_margin

    return recommended_blend_margin(plot.size, plot.fit, maximum=maximum)


def _terrain_contains_region(
    terrain: Terrain,
    origin: tuple[int, int],
    size: tuple[int, int],
) -> bool:
    high = (origin[0] + size[0] - 1, origin[1] + size[1] - 1)
    return terrain.contains_world(origin) and terrain.contains_world(high)


def _others_ground(plots: list[Plot], plot: Plot, style) -> set[tuple[int, int]]:
    """The columns that are another plot's of the same plan: footprints, roads' bands, wall columns (ct36).

    From the plan alone, as a road's claim is (ct7): a plot keeps its ground
    whether it is built, queued or failed.
    """
    claimed: set[tuple[int, int]] = set()
    for other in plots:
        if other.id == plot.id:
            continue
        if other.kind in {PlotKind.BUILDING, PlotKind.BRIDGE} and other.origin is not None:
            claimed.update(
                (other.origin[0] + dx, other.origin[2] + dz)
                for dx in range(other.footprint[0])
                for dz in range(other.footprint[1])
            )
        elif other.kind is PlotKind.ROAD and other.road_cells:
            claimed |= road_claim([tuple(cell) for cell in other.road_cells], style, other.road_profile)
        elif other.kind is PlotKind.WALL:
            claimed.update((int(cell[0]), int(cell[1])) for cell in other.road_cells)
    return claimed


def _others_levels(plots: list[Plot], plot: Plot, style) -> dict[tuple[int, int], int]:
    """The height of other plots' ground by the plan: a building's floor, a road's surface (ct50).

    For the columns :func:`_others_ground` claims, where the plan says a
    height: a building's footprint stands at its plot's ground, built or not;
    a road's band and kerb at its profile's nearest point. A road with no
    profile yet and a wall's columns have none, and a grade ends at them as
    before.
    """
    levels: dict[tuple[int, int], int] = {}
    for other in plots:
        if other.id == plot.id:
            continue
        if other.kind is PlotKind.BUILDING and other.origin is not None and other.ground is not None:
            for dx in range(other.footprint[0]):
                for dz in range(other.footprint[1]):
                    levels[(other.origin[0] + dx, other.origin[2] + dz)] = int(other.ground)
        elif other.kind is PlotKind.ROAD and other.road_cells and other.road_profile:
            points = [(int(point.x), int(point.y), int(point.z)) for point in other.road_profile]
            for x, z in road_claim([tuple(cell) for cell in other.road_cells], style, other.road_profile):
                levels[(x, z)] = min(points, key=lambda point: (max(abs(point[0] - x), abs(point[2] - z)), abs(point[0] - x) + abs(point[2] - z)))[1]
    return levels


def _with_ground(
    terrain: Terrain,
    origin: tuple[int, int],
    ground: np.ndarray | None,
    built: np.ndarray | None = None,
    *,
    claimed: set[tuple[int, int]] | None = None,
) -> Terrain:
    """``terrain`` with the heights of ``ground`` (a block of columns from ``origin``) where it has one (ct34).

    Heights, and with ``built`` (a mask over the same columns: a building's
    footprint) those columns marked as ground nobody reshapes any more: a
    neighbour's floor, at which another site's grade ends and which no
    footprint is offered. ``claimed`` (ct36) marks world columns the same
    way, with no heights. What is water and the rest of what may be reshaped
    stay the survey's (a walled district's ring among them). A column outside
    the terrain, or with :data:`NO_GROUND`, keeps its height.
    """
    if claimed:
        editable = np.array(terrain.road_editable, dtype=bool, copy=True)
        x0, z0 = terrain.origin
        for x, z in claimed:
            if 0 <= x - x0 < editable.shape[0] and 0 <= z - z0 < editable.shape[1]:
                editable[x - x0, z - z0] = False
        terrain = replace(terrain, editable=editable)
    if ground is None:
        return terrain
    low_x, low_z = max(origin[0], terrain.origin[0]), max(origin[1], terrain.origin[1])
    high_x = min(origin[0] + ground.shape[0], terrain.origin[0] + terrain.shape[0])
    high_z = min(origin[1] + ground.shape[1], terrain.origin[1] + terrain.shape[1])
    if low_x >= high_x or low_z >= high_z:
        return terrain
    mine = (slice(low_x - terrain.origin[0], high_x - terrain.origin[0]), slice(low_z - terrain.origin[1], high_z - terrain.origin[1]))
    theirs = (slice(low_x - origin[0], high_x - origin[0]), slice(low_z - origin[1], high_z - origin[1]))
    read = ground[theirs] != NO_GROUND
    taken = np.asarray(built[theirs], dtype=bool) if built is not None else np.zeros(read.shape, dtype=bool)
    if not read.any() and not taken.any():
        return terrain
    surface = np.asarray(terrain.surface, dtype=np.int64).copy()
    surface[mine] = np.where(read, ground[theirs], surface[mine])
    editable = terrain.editable
    if taken.any():
        editable = np.array(terrain.road_editable, dtype=bool, copy=True)
        editable[mine] &= ~taken
    return replace(terrain, surface=surface, editable=editable)


def _merge_terrain_reference(
    frozen: Terrain,
    live: Terrain,
    origin: tuple[int, int],
    size: tuple[int, int],
) -> Terrain:
    """Fill an edge halo from a live survey without thawing stored terrain."""
    if live.origin != origin or live.shape != size:
        raise ValueError(
            f"world API returned terrain {live.origin}/{live.shape}, expected {origin}/{size}"
        )
    surface = np.asarray(live.surface, dtype=np.int64).copy()
    water = np.asarray(live.water, dtype=bool).copy()
    water_surface = (
        np.asarray(live.water_surface, dtype=np.int64).copy()
        if live.water_surface is not None
        else None
    )
    editable = (
        np.asarray(live.editable, dtype=bool).copy()
        if live.editable is not None
        else None
    )

    low_x = max(origin[0], frozen.origin[0])
    low_z = max(origin[1], frozen.origin[1])
    high_x = min(origin[0] + size[0], frozen.origin[0] + frozen.shape[0])
    high_z = min(origin[1] + size[1], frozen.origin[1] + frozen.shape[1])
    if low_x < high_x and low_z < high_z:
        target = (
            slice(low_x - origin[0], high_x - origin[0]),
            slice(low_z - origin[1], high_z - origin[1]),
        )
        source = (
            slice(low_x - frozen.origin[0], high_x - frozen.origin[0]),
            slice(low_z - frozen.origin[1], high_z - frozen.origin[1]),
        )
        surface[target] = frozen.surface[source]
        water[target] = frozen.water[source]
        if water_surface is not None and frozen.water_surface is not None:
            water_surface[target] = frozen.water_surface[source]
        if editable is not None and frozen.editable is not None:
            editable[target] = frozen.editable[source]
    return Terrain(
        origin=origin,
        surface=surface,
        water=water,
        editable=editable,
        water_surface=water_surface,
    )


def _merge_history_transition(
    history: list[tuple[Build, bytes, bytes]],
    current_schematic: bytes,
    apply_box,
    *,
    target_id: str,
    reverse: bool,
) -> tuple[bytes, int]:
    """Toggle one build while composing every overlapping history layer.

    Each stored build owns exactly its ``before != after`` cells. The expected
    world is the oldest baseline with all currently applied layers painted in
    placement order. The desired world differs only in whether ``target_id``
    participates. This makes arbitrary undo order stable: removing a newer
    layer cannot resurrect an older layer that is still marked undone.

    The actual capture must equal the expected or desired value before a cell
    is touched. A third value is an edit outside planner history and wins.
    """
    low, high = apply_box
    size = tuple(int(high[axis]) - int(low[axis]) + 1 for axis in range(3))
    current = Canvas.decode(current_schematic, origin=low)
    if current.size != size:
        raise ValueError(f"fresh world capture has size {current.size}, expected {size}")

    expected = np.array(current.blocks, dtype=object, copy=True)
    desired = np.array(current.blocks, dtype=object, copy=True)
    known = np.zeros(size, dtype=bool)
    target_owned = np.zeros(size, dtype=bool)
    target_found = False

    for candidate, before_schematic, after_schematic in history:
        if candidate.apply_box is None:
            raise ValueError(f"build {candidate.id} has no apply box")
        candidate_low, candidate_high = candidate.apply_box
        candidate_size = tuple(
            int(candidate_high[axis]) - int(candidate_low[axis]) + 1
            for axis in range(3)
        )
        before = Canvas.decode(before_schematic, origin=candidate_low)
        after = Canvas.decode(after_schematic, origin=candidate_low)
        if before.size != candidate_size or after.size != candidate_size:
            raise ValueError(
                f"stored transition {candidate.id} does not fit its recorded box"
            )
        if before.data_version != after.data_version or before.data_version != current.data_version:
            raise ValueError("undo/redo history uses different Minecraft data versions")

        overlap_low = tuple(max(int(low[a]), int(candidate_low[a])) for a in range(3))
        overlap_high = tuple(min(int(high[a]), int(candidate_high[a])) for a in range(3))
        if any(overlap_low[a] > overlap_high[a] for a in range(3)):
            continue
        target_slice = tuple(
            slice(overlap_low[a] - int(low[a]), overlap_high[a] - int(low[a]) + 1)
            for a in range(3)
        )
        candidate_slice = tuple(
            slice(
                overlap_low[a] - int(candidate_low[a]),
                overlap_high[a] - int(candidate_low[a]) + 1,
            )
            for a in range(3)
        )
        before_blocks = before.blocks[candidate_slice]
        after_blocks = after.blocks[candidate_slice]
        owned = before_blocks != after_blocks
        if not np.any(owned):
            if candidate.id == target_id:
                target_found = True
            continue

        known_view = known[target_slice]
        first_owner = owned & ~known_view
        expected_view = expected[target_slice]
        desired_view = desired[target_slice]
        expected_view[first_owner] = before_blocks[first_owner]
        desired_view[first_owner] = before_blocks[first_owner]
        known_view[first_owner] = True

        is_applied = candidate.stage is BuildStage.APPLIED
        if is_applied:
            expected_view[owned] = after_blocks[owned]
        desired_applied = (
            (is_applied and not (reverse and candidate.id == target_id))
            or (not reverse and candidate.id == target_id)
        )
        if desired_applied:
            desired_view[owned] = after_blocks[owned]

        if candidate.id == target_id:
            target_owned[target_slice] |= owned
            target_found = True

    if not target_found:
        raise ValueError("selected build is absent from undo/redo history")
    if not np.any(target_owned):
        # A placement that changed no blocks is still a valid history action.
        return current_schematic, 0
    if not np.all(known[target_owned]):  # pragma: no cover - target itself supplies this
        raise ValueError("undo/redo history has no baseline for an owned cell")

    applicable = target_owned & (current.blocks == expected)
    already_done = target_owned & (current.blocks == desired)
    preserved = int(np.count_nonzero(target_owned & ~applicable & ~already_done))
    merged_blocks = np.array(current.blocks, dtype=object, copy=True)
    merged_blocks[applicable] = desired[applicable]
    return (
        Canvas(origin=low, blocks=merged_blocks, data_version=current.data_version).encode(),
        preserved,
    )


def _rebase_generated_schematic(
    base_schematic: bytes,
    base_origin: tuple[int, int, int],
    desired_schematic: bytes,
    current_schematic: bytes,
    apply_box,
    draft_box,
) -> tuple[bytes, int, int]:
    """Merge a generated full box without replaying its stale surroundings.

    ``base`` is what generation saw, ``desired`` is its complete result and
    ``current`` is an exact capture immediately before apply. Only
    ``desired != base`` belongs to this generation. Concurrent changes in the
    outer halo are kept. Inside the building box the generated result wins:
    that box belongs to this build, and a player edit made while generation was
    running must not turn a successful paid job into a failed plot.
    """
    low, high = apply_box
    size = tuple(int(high[axis]) - int(low[axis]) + 1 for axis in range(3))
    base = Canvas.decode(base_schematic, origin=base_origin).crop(low, size)
    desired = Canvas.decode(desired_schematic, origin=low)
    current = Canvas.decode(current_schematic, origin=low)
    for label, canvas in (("generated result", desired), ("fresh capture", current)):
        if canvas.size != size:
            raise ValueError(f"{label} has size {canvas.size}, expected {size}")
    if desired.data_version != current.data_version:
        raise ValueError(
            "generated result and fresh world capture use different Minecraft data versions"
        )

    owned = desired.blocks != base.blocks
    concurrent = current.blocks != base.blocks
    conflicts = owned & concurrent & (desired.blocks != current.blocks)

    draft_low, draft_high = draft_box
    relative_low = tuple(int(draft_low[axis]) - int(low[axis]) for axis in range(3))
    relative_high = tuple(int(draft_high[axis]) - int(low[axis]) + 1 for axis in range(3))
    if any(relative_low[axis] < 0 or relative_high[axis] > size[axis] for axis in range(3)):
        raise ValueError("draft box does not fit inside its apply box")
    draft_mask = np.zeros(size, dtype=bool)
    draft_mask[
        relative_low[0]:relative_high[0],
        relative_low[1]:relative_high[1],
        relative_low[2]:relative_high[2],
    ] = True
    draft_conflicts = conflicts & draft_mask
    halo_conflicts = conflicts & ~draft_mask

    merged_blocks = np.array(current.blocks, dtype=object, copy=True)
    # All owned changes apply except collisions in the outer halo. Draft-box
    # collisions intentionally apply the generated value and are reported as
    # a warning by the caller.
    safe_changes = owned & ~halo_conflicts
    merged_blocks[safe_changes] = desired.blocks[safe_changes]
    preserved = int(np.count_nonzero(halo_conflicts))
    overwritten = int(np.count_nonzero(draft_conflicts))
    return (
        Canvas(origin=low, blocks=merged_blocks, data_version=current.data_version).encode(),
        preserved,
        overwritten,
    )


__all__ = ["LEAVE_AS_IS", "BudgetExceeded", "Orchestrator", "PackageConflict", "PackageFailed"]
