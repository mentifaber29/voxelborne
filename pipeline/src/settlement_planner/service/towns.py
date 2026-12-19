"""Towns: districts that are each an ordinary settlement, and who builds which (ct1).

A town is planned in two steps. One model call names its districts
(:mod:`settlement_planner.town`) and code lays them out as rectangles side by
side (:mod:`settlement_planner.town_layout`). Then every district is planned by
itself, when its site manager stands in it: surveyed, composed in **one** model
call, fitted to its buildings without a second one, given its lanes and a main
street to each gate, and released. From there on it is a settlement like any
other: drafts, work packages, the dashboard, a restart.

This module is the one place the site managers meet. Each is a whole agent
process of its own (the owner, 2026-11-30) and they share nothing else: which
district a manager holds, what the town looks like now and what the managers
say to each other are all kept here, behind HTTP, so that it does not matter
where a manager's process runs.

**State.** A town is one document in the store, changed only under
:attr:`Towns.lock`. The long steps (the model, a survey) run outside the lock
and read the document again before they write.
"""
from __future__ import annotations

import asyncio
import logging
import math
from dataclasses import asdict, dataclass, field, replace
from datetime import datetime, timedelta
from types import SimpleNamespace
from typing import Any

import numpy as np
from fastapi import HTTPException

from settlement_planner.composer import ComposeFailed, compose_settlement
from settlement_planner.density import DEFAULT_DENSITY, density_of
from settlement_planner.llm import LlmError
from settlement_planner.paving import road_claim
from settlement_planner.program import ProgramError, RoadStyle, SettlementProgram
from settlement_planner.service.helpers import _default_llm, _default_world_client, _plots_from_resolution
from settlement_planner.service.models import (
    DISTRICT_NOTE,
    CompositionRecord,
    Plan,
    PlanStatus,
    Plot,
    PlotKind,
    PlotStatus,
    Region,
    RoadPoint,
    Settlement,
    utcnow,
)
from settlement_planner.service.owner_budget import Spend
from settlement_planner.service.planning import ROAD_SNAP, PlanningError, add_road, resolve_entrances
from settlement_planner.service.serializers import _program_json
from settlement_planner.service.store import new_id
from settlement_planner.service.terrain_io import decode_terrain, encode_terrain
from settlement_planner.service.world_relay import WorldRelay, relayed_world
from settlement_planner.site import Occupancy, Terrain
from settlement_planner.site_summary import SiteSummary
from settlement_planner.town import (
    DISTRICT_PLOTS,
    TownFailed,
    TownProgram,
    compose_town,
    district_prompt,
    ground_text,
    validate_town,
)
from settlement_planner.town_layout import (
    CLAIMED,
    FIXED,
    LONG_SIDE_MAX,
    SKETCHED,
    Fit,
    Gate,
    Rect,
    Slot,
    bounds,
    holds,
    keeps_neighbours,
    lay_out,
    make_gates,
    resize,
    shared_edge,
    side_for_count,
    side_for_plots,
    size_for,
)
from settlement_planner.town_wall import BORDER as WALL_BORDER
from settlement_planner.town_wall import (
    TownGate,
    WallLine,
    WallPiece,
    WallStyle,
    lay_wall,
    open_ground,
    outer_sides,
    reserve_ground,
    validate_wall,
)
from settlement_planner.zoning import resolve_program

LOGGER = logging.getLogger("pipeline.planner.towns")

TOWN_PLANNING = "planning"
TOWN_PLANNED = "planned"
TOWN_FAILED = "failed"

#: How many grounds a district's buildings are placed on at the most while its size is searched
#: for (ct31; a try is a tenth of a second and no model call).
FIT_ATTEMPTS = 8
#: A district's buildings keep this far from its edge, so that two districts' buildings never
#: stand wall to wall and a foundation's seam stays on its own district's ground. Lanes may run there.
BORDER = 3
#: A lane inside a district; the main streets have the town's width.
LANE_WIDTH = 3
#: ct30: the ground kept free for a main street is this much wider each side than the street:
#: a kerb, and a lamp's place.
WAY_SHOULDER = 1
#: A survey that knows less than this share of a district's ground is not planned on.
MIN_KNOWN = 0.6

#: How wide the ground round a town's place is read before its districts are named: the heart in
#: the middle third, a first ring of districts in the eight thirds round it, within one bot's sight.
GROUND_SIDE = 288

#: Where a town's ground is read: ``flat`` (no world: tests, planning ahead), ``world`` (the one
#: world API, as a settlement reads it), ``agents`` (each district through its manager's bots,
#: service/world_relay.py).
SOURCES = ("flat", "world", "agents")


@dataclass
class District:
    key: str
    title: str
    character: str
    buildings: int
    near: str | None = None
    side: str | None = None
    #: ct21: how close its buildings stand: its own where the town call gave it one, else the town's.
    density: str = DEFAULT_DENSITY
    #: ct22: its ground's shape, east-west to north-south; [1, 1]: a square.
    proportion: list[int] = field(default_factory=lambda: [1, 1])
    state: str = SKETCHED
    rect: list[int] | None = None
    #: The square's side the layout plans with: from the number of buildings, then from the plan.
    side_length: int = 0
    gates: list[dict[str, Any]] = field(default_factory=list)
    #: The site manager that holds it ("" none), and when it last gave a sign.
    manager: str = ""
    seen: str | None = None
    settlement_id: str | None = None
    plan_id: str | None = None
    #: "" (not asked or done), "running", "failed".
    planning: str = ""
    detail: str = ""
    notes: list[str] = field(default_factory=list)
    #: ct32: its store's chests (x, y, z), as whoever set it up said; the planner only keeps them.
    store: list[list[int]] = field(default_factory=list)

    def slot(self) -> Slot:
        return Slot(
            key=self.key,
            side_length=self.side_length or side_for_count(self.buildings, density_of(self.density).ground),
            near=self.near,
            side=self.side,
            state=self.state,
            rect=Rect(*self.rect) if self.rect else None,
            gates=[Gate(to=g["to"], side=g["side"], cell=(int(g["cell"][0]), int(g["cell"][1]))) for g in self.gates],
            proportion=(int(self.proportion[0]), int(self.proportion[1])),
        )

    def take(self, slot: Slot) -> None:
        self.rect = slot.rect.as_list() if slot.rect else None
        self.gates = [{"to": g.to, "side": g.side, "cell": [g.cell[0], g.cell[1]]} for g in slot.gates]


@dataclass
class Town:
    id: str
    name: str
    prompt: str
    origin: list[int]
    dimension: str = "minecraft:overworld"
    source: str = "agents"
    flat_height: int = 64
    buildings: int | None = None
    district_plots: int = DISTRICT_PLOTS
    #: The blocks every building may be made of (the agents' chests); empty: the designer is free.
    blocks: list[str] = field(default_factory=list)
    #: The agent that asked for the town: its first site manager.
    owner: str = ""
    #: Where the ground round the town's place is asked before the districts are named (the asker's eyes); "" none.
    ground_channel: str = ""
    #: How many site managers are to build at the same time, as the asker says; None: not said.
    managers: int | None = None
    #: ct32: how many builders each site manager is to have beside itself, as the asker says; None: not said.
    builders: int | None = None
    status: str = TOWN_PLANNING
    detail: str = ""
    style: str = ""
    #: ct21: how close the town's buildings stand, as the town call decided it.
    density: str = DEFAULT_DENSITY
    main_road: dict[str, Any] = field(default_factory=dict)
    districts: list[District] = field(default_factory=list)
    notes: list[str] = field(default_factory=list)
    #: Said with the notes when the ground round the town's place could not be read (ct4).
    ground_note: str = ""
    #: ct19: the wall round the town, as the town call decided it: ``material`` and ``height``;
    #: empty: the town has none. Its line is worked out once every district is planned
    #: (``wall_laid``), and each district's pieces are then plots of that district's plan.
    wall: dict[str, Any] = field(default_factory=dict)
    wall_laid: bool = False
    wall_cells: int = 0
    #: Its gates: ``district``, ``side``, ``cell``; each with a main street led to it.
    wall_gates: list[dict[str, Any]] = field(default_factory=list)
    wall_notes: list[str] = field(default_factory=list)
    #: Per site manager (lower case): the number of the last message it said it had read.
    read: dict[str, int] = field(default_factory=dict)
    model: str = ""
    input_tokens: int = 0
    output_tokens: int = 0
    created_at: str = ""

    def district(self, key: str) -> District | None:
        return next((d for d in self.districts if d.key == key), None)

    def to_doc(self) -> dict[str, Any]:
        return asdict(self)

    @classmethod
    def from_doc(cls, doc: dict[str, Any]) -> "Town":
        fields = {k: v for k, v in doc.items() if k != "districts"}
        town = cls(**fields)
        town.districts = [District(**d) for d in doc.get("districts", [])]
        return town

    def channel(self, key: str) -> str:
        return f"{self.id}:{key}"

    def program(self) -> TownProgram:
        return validate_town(
            {
                "style": self.style,
                "density": self.density,
                "main_road": self.main_road,
                **({"wall": {"material": self.wall["material"], "height": self.wall["height"]}} if self.wall else {}),
                "districts": [
                    {"key": d.key, "title": d.title, "character": d.character, "buildings": d.buildings}
                    | ({"near": d.near, "side": d.side} if d.near else {})
                    | ({"density": d.density} if d.density != self.density else {})
                    | ({"proportion": list(d.proportion)} if list(d.proportion) != [1, 1] else {})
                    for d in self.districts
                ],
            },
            # A stored town is not held to the number again: a district's count is what it was planned with.
            district_plots=max([self.district_plots, *(d.buildings for d in self.districts)]),
        )

    def main_style(self) -> RoadStyle:
        from settlement_planner.program import validate_road_style

        return validate_road_style(self.main_road or None)

    def wall_style(self) -> WallStyle | None:
        return WallStyle(material=str(self.wall["material"]), height=int(self.wall["height"])) if self.wall else None


class TownError(Exception):
    """A refusal a caller can act on, with the HTTP status it maps to."""

    def __init__(self, status: int, message: str) -> None:
        super().__init__(message)
        self.status = status
        self.message = message


class Towns:
    """The towns of one planner. One per app, on ``app.state.towns``."""

    def __init__(self, app: Any, relay: WorldRelay) -> None:
        self.app = app
        self.relay = relay
        self.lock = asyncio.Lock()
        #: One wall is laid at a time: it reads every district's plan and adds to each.
        self._wall_lock = asyncio.Lock()
        self._tasks: set[asyncio.Task] = set()

    async def managers_at_work(self, plan: Plan) -> int:
        """How many site managers build the town this plan is a district of: the orchestrator shares its build slots among them."""
        _, _, town_id = plan.note.partition(" of town ")
        doc = await self.store.town_doc(town_id.strip()) if town_id.strip() else None
        if doc is None:
            return 1
        town = Town.from_doc(doc)
        there = len({d.manager.lower() for d in town.districts if d.manager and not self._silent(d)})
        # Those said to come count from the start: the first district is planned before the
        # second manager has joined, and would take every slot (the town series, 2026-11-30).
        return max(1, there, min(int(town.managers or 1), len(town.districts)))

    # ----------------------------------------------------------------- pieces

    @property
    def store(self):
        return self.app.state.store

    @property
    def settings(self):
        return self.app.state.settings

    def _request(self) -> Any:
        """What the planner's own route functions read off a request: the app."""
        return SimpleNamespace(app=self.app)

    def _llm(self):
        return self.app.state.llm or _default_llm(self.settings)

    async def load(self, town_id: str) -> Town:
        doc = await self.store.town_doc(town_id)
        if doc is None:
            raise TownError(404, f"no town {town_id}")
        return Town.from_doc(doc)

    async def save(self, town: Town) -> None:
        await self.store.save_town(town.id, town.name, town.to_doc(), datetime.fromisoformat(town.created_at))
        self.app.state.bus.publish("town.updated", {"townId": town.id, "status": town.status})

    def _background(self, coroutine) -> None:
        task = asyncio.create_task(coroutine)
        self._tasks.add(task)
        task.add_done_callback(self._tasks.discard)

    async def close(self) -> None:
        for task in list(self._tasks):
            task.cancel()
        await asyncio.gather(*self._tasks, return_exceptions=True)

    async def recover(self) -> None:
        """After a restart: what was being planned when the process ended is said to have failed."""
        for doc in await self.store.town_docs():
            town = Town.from_doc(doc)
            changed = False
            if town.status == TOWN_PLANNING:
                town.status, town.detail, changed = TOWN_FAILED, "the planner was started again while this town was planned; ask for it again", True
            for district in town.districts:
                if district.planning == "running":
                    await self._drop_draft(district)
                    district.planning, district.detail, changed = "failed", "the planner was started again while this district was planned; ask for it again", True
            if changed:
                await self.save(town)

    # ------------------------------------------------------------------- town

    async def create(
        self,
        *,
        name: str,
        prompt: str,
        origin: tuple[int, int],
        buildings: int | None,
        dimension: str,
        source: str,
        flat_height: int,
        owner: str,
        blocks: list[str],
        district_plots: int | None,
        wait: bool,
        ground_channel: str = "",
        managers: int | None = None,
        builders: int | None = None,
    ) -> Town:
        if source not in SOURCES:
            raise TownError(400, f"source is one of {', '.join(SOURCES)}")
        town = Town(
            id=new_id("town"),
            name=name,
            prompt=prompt,
            origin=[int(origin[0]), int(origin[1])],
            dimension=dimension,
            source=source,
            flat_height=int(flat_height),
            buildings=buildings,
            district_plots=int(district_plots or self.settings.district_plots),
            blocks=blocks,
            owner=owner,
            ground_channel=ground_channel,
            managers=managers,
            builders=builders,
            created_at=utcnow().isoformat(),
        )
        budget = getattr(self.app.state, "owner_budget", None)
        spent = await budget.spent() if budget else None
        if spent:
            raise TownError(402, f"no town: {spent}")
        async with self.lock:
            await self.save(town)
        if wait:
            await self._plan_town(town.id)
        else:
            self._background(self._plan_town(town.id))
        return await self.load(town.id)

    async def _ground(self, town: Town) -> tuple[str, str]:
        """The ground round the town's place, in the composer's own words (sectors, no coordinate), and why it is not known.

        The first is "" when it is not known; the second then says why, when
        it was asked for (ct4: a town planned without its ground said nothing
        of it, and a quarter stood in the sea again).

        Read through the eyes of the agent that asks (its loaded chunks, about
        150 blocks each way), before the districts are named: so that the
        harbour is put where the water is and no quarter of houses into the
        sea. The town series of 2026-11-30 planned a craft quarter that was
        99 % open water, because the town call knew nothing of the ground.
        """
        if town.source == "flat" or (town.source == "agents" and not town.ground_channel):
            return "", ""
        side = GROUND_SIDE
        origin = (town.origin[0] - side // 2, town.origin[1] - side // 2)
        try:
            if town.source == "agents":
                reply = await asyncio.to_thread(
                    self.relay.ask,
                    town.ground_channel,
                    "GET",
                    "/world/terrain",
                    {"x": origin[0], "z": origin[1], "sizeX": side, "sizeZ": side, "dimension": town.dimension},
                    timeout=self.settings.world_relay_timeout_seconds,
                )
                from settlement_planner.service.helpers import _terrain_from_survey
                from settlement_planner.service.schemas import SurveyPayload

                terrain = _terrain_from_survey(SurveyPayload(**{k: reply[k] for k in ("origin", "size", "surface", "water", "waterSurface", "editable", "unknownSurface") if k in reply}))
            else:
                client = self.app.state.world_client or _default_world_client(self.settings)
                terrain = await asyncio.to_thread(client.terrain, origin, (side, side), dimension=town.dimension)
        except Exception as error:  # noqa: BLE001 - a town is planned without it, as before
            LOGGER.warning("the ground round town %s could not be read: %s", town.id, error)
            return "", f"the ground round the town's place could not be read, so the districts were placed without knowing where water is ({str(error)[:200]})"
        return ground_text(SiteSummary.of(terrain)), ""

    async def _plan_town(self, town_id: str) -> None:
        town = await self.load(town_id)
        budget = getattr(self.app.state, "owner_budget", None)
        materials = self.settings.default_materials()
        ground, ground_note = await self._ground(town)
        try:
            composition = await asyncio.to_thread(
                compose_town,
                self._llm(),
                town.prompt,
                buildings=town.buildings,
                district_plots=town.district_plots,
                materials=materials,
                ground=ground,
            )
        except TownFailed as failed:
            if budget:
                await budget.tell(Spend(kind="composer", who=town.name, model=failed.model or "unknown", input_tokens=failed.input_tokens, cached_input_tokens=0, output_tokens=failed.output_tokens))
            await self._town_failed(town_id, failed.reason, failed.input_tokens, failed.output_tokens)
            return
        except (LlmError, ProgramError, HTTPException) as error:
            detail = error.detail if isinstance(error, HTTPException) else str(error)
            await self._town_failed(town_id, f"the planning model could not be asked: {detail}")
            return
        except Exception as error:  # noqa: BLE001 - a town must not stay "planning" for ever
            LOGGER.exception("planning town %s failed", town_id)
            await self._town_failed(town_id, str(error))
            return
        if budget:
            await budget.tell(Spend(kind="composer", who=town.name, model=composition.model or "unknown", input_tokens=composition.input_tokens, cached_input_tokens=0, output_tokens=composition.output_tokens))
        program = composition.program
        async with self.lock:
            town = await self.load(town_id)
            town.style = program.style
            town.density = program.density
            road = program.main_road
            town.main_road = {
                "surface": road.surface,
                "edge": road.edge,
                "width": road.width,
                "lamp": road.lamp,
                "lamp_spacing": road.lamp_spacing,
                "slope_mode": road.slope_mode,
                "slab": road.slab,
                "stairs": road.stairs,
            }
            town.wall = {"material": program.wall.material, "height": program.wall.height} if program.wall else {}
            town.districts = [
                District(
                    key=d.key,
                    title=d.title,
                    character=d.character,
                    buildings=d.buildings,
                    near=d.near,
                    side=d.side,
                    density=d.density or program.density,
                    proportion=list(d.proportion),
                    side_length=side_for_count(d.buildings, density_of(d.density or program.density).ground),
                )
                for d in program.districts
            ]
            if town.owner and town.districts:
                # The agent that asked is the first district's site manager.
                town.districts[0].manager = town.owner
                town.districts[0].seen = utcnow().isoformat()
            town.notes = self._lay_out(town)
            for district in town.districts:
                width, depth = district.slot().size
                east, south = district.proportion
                if max(width, depth) >= LONG_SIDE_MAX and max(width, depth) * min(east, south) < min(width, depth) * max(east, south):
                    town.notes.append(
                        f"{district.key} is {width} by {depth} blocks, less of a strip than {east} to {south}: a longer"
                        " one would reach past the ground its site manager's eyes read from its middle"
                    )
            town.ground_note = ground_note
            town.status = TOWN_PLANNED
            town.detail = ""
            town.model = composition.model
            town.input_tokens = composition.input_tokens
            town.output_tokens = composition.output_tokens
            await self.save(town)

    async def _town_failed(self, town_id: str, reason: str, input_tokens: int = 0, output_tokens: int = 0) -> None:
        async with self.lock:
            town = await self.load(town_id)
            town.status, town.detail = TOWN_FAILED, reason[:1000]
            town.input_tokens, town.output_tokens = input_tokens, output_tokens
            await self.save(town)

    def _lay_out(self, town: Town) -> list[str]:
        """Every sketched district placed anew; the town's document takes the rectangles."""
        slots = [d.slot() for d in town.districts]
        notes = lay_out(slots, (town.origin[0], town.origin[1]))
        for district, slot in zip(town.districts, slots):
            district.take(slot)
        return notes

    # ---------------------------------------------------------- who holds what

    def _silent(self, district: District) -> bool:
        if not district.manager:
            return True
        if not district.seen:
            return False
        return utcnow() - datetime.fromisoformat(district.seen) > timedelta(seconds=self.settings.district_hold_seconds)

    async def seen(self, town_id: str, manager: str) -> None:
        """A manager's sign of life: its districts stay its own."""
        if not manager:
            return
        async with self.lock:
            town = await self.load(town_id)
            mine = [d for d in town.districts if d.manager.lower() == manager.lower()]
            if not mine:
                return
            now = utcnow().isoformat()
            for district in mine:
                district.seen = now
            await self.store.save_town(town.id, town.name, town.to_doc(), datetime.fromisoformat(town.created_at))

    async def read_from(self, town_id: str, manager: str, after: int | None) -> int:
        """From which message on a manager reads: what it says it has, else what it last said it had.

        A manager's process that was started again knows no number; the town
        does. What it read and never said (the process ended between a fetch
        and the next) comes once more, which is the better of the two mistakes.
        """
        async with self.lock:
            town = await self.load(town_id)
            key = manager.lower()
            if after is None:
                return int(town.read.get(key, 0))
            if key and after > int(town.read.get(key, 0)):
                town.read[key] = int(after)
                await self.store.save_town(town.id, town.name, town.to_doc(), datetime.fromisoformat(town.created_at))
            return int(after)

    async def claim(self, town_id: str, manager: str) -> District | None:
        """The district this manager works on: the one it holds, else the next that nobody does.

        In town order, the heart first. A district whose manager has been
        silent for the hold time is nobody's; taking it over takes its plan
        with it. None when the town has no district left to build.
        """
        async with self.lock:
            town = await self.load(town_id)
            if town.status != TOWN_PLANNED:
                raise TownError(409, f"the town is {town.status}{': ' + town.detail if town.detail else ''}")
            done = {d.key for d in town.districts if (await self._progress(d))["built"]}
            mine = next((d for d in town.districts if d.manager.lower() == manager.lower() and d.key not in done), None)
            chosen = mine or next((d for d in town.districts if d.key not in done and self._silent(d)), None)
            if chosen is None:
                return None
            if chosen.manager.lower() != manager.lower():
                if chosen.manager:
                    chosen.notes.append(f"{manager} took it over from {chosen.manager}, which gave no sign for {self.settings.district_hold_seconds:.0f} s")
                chosen.manager = manager
            chosen.seen = utcnow().isoformat()
            await self.save(town)
            return chosen

    async def set_store(self, town_id: str, key: str, chests: list[list[int]]) -> Town:
        """ct32: where a district's store stands, as whoever set it up says."""
        async with self.lock:
            town = await self.load(town_id)
            district = town.district(key)
            if district is None:
                raise TownError(404, f"the town has no district {key}")
            district.store = chests
            await self.save(town)
            return town

    # --------------------------------------------------------------- districts

    async def start_district(self, town_id: str, key: str, manager: str, *, blocks: list[str] | None, wait: bool) -> Town:
        async with self.lock:
            town = await self.load(town_id)
            if town.status != TOWN_PLANNED:
                raise TownError(409, f"the town is {town.status}")
            district = town.district(key)
            if district is None:
                raise TownError(404, f"the town has no district {key}")
            if district.manager and district.manager.lower() != manager.lower() and not self._silent(district):
                raise TownError(409, f"{district.title} is {district.manager}'s district")
            district.manager = manager
            district.seen = utcnow().isoformat()
            if district.state == FIXED or district.planning == "running":
                # Planned already (a manager back after a restart), or being planned: as it stands.
                await self.save(town)
                return town
            if blocks is not None:
                town.blocks = blocks
            district.state = CLAIMED
            district.planning = "running"
            district.detail = "surveying its ground"
            district.notes = []
            await self.save(town)
        if wait:
            await self._plan_district_safely(town_id, key)
        else:
            self._background(self._plan_district_safely(town_id, key))
        return await self.load(town_id)

    async def _plan_district_safely(self, town_id: str, key: str) -> None:
        try:
            await self._plan_district(town_id, key)
        except asyncio.CancelledError:
            raise
        except Exception as error:  # noqa: BLE001 - said to the manager, which asks again
            if isinstance(error, HTTPException):
                detail = error.detail if isinstance(error.detail, str) else str((error.detail or {}).get("message", error.detail))
            else:
                detail = str(error)
            if not isinstance(error, (TownError, HTTPException, LlmError, ProgramError)):
                LOGGER.exception("planning district %s of %s failed", key, town_id)
            async with self.lock:
                town = await self.load(town_id)
                district = town.district(key)
                if district is not None:
                    await self._drop_draft(district)
                    district.planning, district.detail = "failed", detail[:1000]
                    await self.save(town)

    async def _drop_draft(self, district: District) -> None:
        """A district's settlement that was never released goes; a released one is history and stays."""
        if not district.settlement_id:
            return
        plan = await self.store.plan(district.plan_id) if district.plan_id else None
        if plan is not None and plan.status is not PlanStatus.DRAFT:
            return
        await self.store.delete_settlement(district.settlement_id)
        district.settlement_id = None
        district.plan_id = None

    async def _status(self, town_id: str, key: str, detail: str) -> None:
        async with self.lock:
            town = await self.load(town_id)
            district = town.district(key)
            if district is not None:
                district.detail = detail
                await self.save(town)

    async def _survey(self, town: Town, district: District, rect: Rect) -> Terrain:
        if town.source == "flat":
            return Terrain.flat((rect.w, rect.d), height=town.flat_height, origin=(rect.x, rect.z))
        if town.source == "agents":
            client = relayed_world(self.relay, town.channel(district.key))
        else:
            client = self.app.state.world_client or _default_world_client(self.settings)
        try:
            terrain = await asyncio.to_thread(client.terrain, (rect.x, rect.z), (rect.w, rect.d), dimension=town.dimension)
        except Exception as error:  # noqa: BLE001
            raise TownError(502, f"its ground could not be surveyed: {error}") from error
        known = float(terrain.known.mean())
        if known < MIN_KNOWN:
            cx, cz = rect.centre
            raise TownError(
                409,
                f"only {known:.0%} of its ground could be read from where the agents stand: its manager has to"
                f" stand in its middle, at ({cx}, {cz})",
            )
        return terrain

    async def _plan_district(self, town_id: str, key: str) -> None:
        """A district from its rectangle to a released plan (the design's section 5)."""
        store = self.store
        settings = self.settings
        request = self._request()
        program: SettlementProgram | None = None
        settlement: Settlement | None = None
        plan: Plan | None = None
        terrain: Terrain
        plots: list[Plot] = []
        notes: list[str] = []
        fitted: list[str] = []
        wet = 0.0

        # The first ground is a sketch from the number of buildings: enough to read the site and
        # to ask for the composition. What the district is built on is found below (ct31).
        town = await self.load(town_id)
        district = town.district(key)
        if district is None or district.rect is None:
            raise TownError(409, "the district has no ground")
        first = Rect(*district.rect)
        walled = bool(town.wall)
        border = WALL_BORDER if walled else BORDER
        way = int(town.main_style().width) + 2 * WAY_SHOULDER
        read = await self._survey(town, district, first)
        # ct19: the ground along its edge is the town wall's. Which edges carry wall is known
        # only when every district stands, so the whole ring is kept: no road runs there, and
        # a building's earthwork ends at it.
        terrain = reserve_ground(read) if walled else read
        settlement = Settlement(
            id=new_id("stl"),
            name=f"{town.name}: {district.title}"[:120],
            dimension=town.dimension,
            region=Region(origin=(first.x, first.z), size=tuple(terrain.shape)),
            terrain_key=store.blobs.put(encode_terrain(terrain), suffix="npz"),
            world_channel=town.channel(key) if town.source == "agents" else None,
        )
        await store.create_settlement(settlement)
        plan = Plan(
            id=new_id("plan"),
            settlement_id=settlement.id,
            revision=1,
            blend_margin=settings.default_blend_margin,
            token_budget=settings.default_token_budget,
            materials=settings.default_materials(),
            density=district.density,
            note=f"{DISTRICT_NOTE}{key} of town {town.id}",
        )
        await store.create_plan(plan)
        async with self.lock:
            fresh = await self.load(town_id)
            held = fresh.district(key)
            held.settlement_id, held.plan_id = settlement.id, plan.id
            await self.save(fresh)
        await self._status(town_id, key, "planning its buildings")
        program = await self._compose(town, district, settlement, plan, terrain)

        # ct31: the smallest ground that holds its buildings and the ways of its main streets.
        # It begins at what the footprints need, not at their number (the castle town of
        # 2026-12-01: 16 by 16 a building is a hut's ground, and every district of halls and
        # warehouses was set anew once or twice, a third larger a side each time). A try places
        # the same program again, which costs a tenth of a second and no model call; the ground
        # is read anew only where a try reaches past what was read.
        await self._status(town_id, key, "fitting its ground to its buildings")
        proportion = (int(district.proportion[0]), int(district.proportion[1]))
        gap = density_of(district.density).gap
        sizes = [plot.size for plot in program.plots]
        ways = len(self._gates_on([d.slot() for d in town.districts], key, first, terrain))
        fit = Fit(floor=side_for_plots(sizes, gap, proportion, border, slack=1.0))
        want: int | None = side_for_plots(sizes, gap, proportion, border, ways=ways, way_width=way)
        tries: list[_Try] = []
        for _ in range(FIT_ATTEMPTS):
            assert want is not None
            ground = await self._ground_for(town_id, key, want, read)
            if ground is None:
                width, depth = size_for(want, proportion)
                notes.append(
                    f"its area could not be set to {width} by {depth} for its buildings: other districts that"
                    " are planned already lie round it"
                )
                break
            rect, read, layout = ground
            cut = _crop(read, rect)
            gates = self._gates_on(layout, key, rect, cut)
            tried = await asyncio.to_thread(_place, plan.id, program, cut, want, rect, border, walled, gates, way)
            tries.append(tried)
            want = fit.next(want, len(tried.unplaced), len(tried.plots))
            if want is None:
                break
        chosen = await self._take_ground(town_id, key, tries, fit.held)

        # The gates: where this district's main streets end, facing the neighbours' own. Set now
        # that its ground stands, and before its buildings are taken: their ways were kept for
        # the gates this ground was expected to have.
        town = await self.load(town_id)
        district = town.district(key)
        rect = Rect(*district.rect)
        side = district.side_length or round(math.sqrt(rect.w * rect.d))
        if chosen is None and not _covers(read, rect):
            read = await self._survey(town, district, rect)
        ground_now = chosen.terrain if chosen is not None else (reserve_ground(_crop(read, rect)) if walled else _crop(read, rect))
        async with self.lock:
            fresh = await self.load(town_id)
            slots = [d.slot() for d in fresh.districts]
            notes.extend(make_gates(slots, key, _usable(ground_now)))
            for other, slot in zip(fresh.districts, slots):
                other.take(slot)
            await self.save(fresh)
            gates = [g for g in next(s for s in slots if s.key == key).gates]
        ends = [(gate.cell, gate.side) for gate in gates]
        if chosen is None or sorted(chosen.gates) != sorted(ends):
            # No try stands on the ground the district holds (none fitted, or a neighbour set a
            # gate the chosen one would lose), or its gates came to lie elsewhere than its ways
            # were kept for (a neighbour was fixed meanwhile): placed once more, as it is now.
            chosen = await asyncio.to_thread(_place, plan.id, program, _crop(read, rect), side, rect, border, walled, ends, way)
        terrain, plots, wet = chosen.terrain, chosen.plots, chosen.wet
        notes.extend(chosen.notes)
        if (chosen.rect.w, chosen.rect.d) != (first.w, first.d):
            fitted.append(
                f"{chosen.rect.w} by {chosen.rect.d}, the smallest of {max(1, len(tries))} grounds tried that holds them"
                if not chosen.unplaced
                else f"{chosen.rect.w} by {chosen.rect.d}"
            )
            fitted.append(f"first sketched {first.w} by {first.d} from their number")
        settlement.region = Region(origin=(chosen.rect.x, chosen.rect.z), size=tuple(terrain.shape))
        settlement.terrain_key = store.blobs.put(encode_terrain(terrain), suffix="npz")
        await store.update_settlement(settlement)

        assert plan is not None and settlement is not None and program is not None
        if wet >= 0.5:
            notes.append(f"{wet:.0%} of its ground is open water: what is built there stands on the water")
        if fitted:
            notes.append(f"its area was set anew to fit its buildings: {fitted[0]} ({fitted[1]})")
        for plot in [p for p in plots if not p.placed]:
            notes.append(f"{plot.key} found no place and was left out (the ground is too wet, too steep or not read)")
        plots = [p for p in plots if p.placed]
        if not plots:
            raise TownError(409, "none of its buildings found a place on its ground")
        plots = resolve_entrances(terrain, plots)
        for plot in [p for p in plots if p.kind is PlotKind.BUILDING and p.resolved_entrance is None]:
            notes.append(f"{plot.key} has no entrance a road can reach and was left out")
        plots = [p for p in plots if p.resolved_entrance is not None]
        if not plots:
            raise TownError(409, "none of its buildings has an entrance a road can reach")

        town = await self.load(town_id)
        only = f" Use only these blocks: {', '.join(town.blocks)}." if town.blocks else ""
        if only:
            # The draft stage reads a building's prompt and nothing else: the blocks at hand
            # go into every one, so that its design can be finished (the agent's w5b).
            plots = [p if only.strip() in p.prompt else replace(p, prompt=f"{p.prompt[: max(0, 1024 - len(only))]}{only}") for p in plots]
        await store.replace_plots(plan.id, plots)

        # One family of roads for the whole town: the lanes are the main road's blocks, narrower.
        main, swapped = self._main_style(town)
        if swapped:
            notes.append(swapped)
        plan.road_style = replace(main, width=min(LANE_WIDTH, main.width))
        await store.update_plan(plan)

        await self._status(town_id, key, "laying its roads")
        if sum(1 for p in plots if p.kind is PlotKind.BUILDING and p.connect) >= 2:
            from settlement_planner.service.routers.roads import lay_roads

            try:
                laid = await lay_roads(request, plan.id)
                for first, second, reason in ((u["from"], u["to"], u["reason"]) for u in laid.get("unroutable", [])):
                    notes.append(f"no lane from {first} to {second}: {reason}")
            except HTTPException as error:
                notes.append(f"no lanes: {error.detail if isinstance(error.detail, str) else error.detail.get('message', error.detail)}")

        plots = await store.plots(plan.id)
        buildings = [p for p in plots if p.kind is PlotKind.BUILDING and p.connect and p.entrance_world is not None]
        if gates and buildings:
            heart = _heart(buildings)
            # ct19: through the ring a walled district keeps along its edge, at its gates only.
            streets = (
                open_ground(terrain, [(gate.cell, gate.side) for gate in gates], half=int(main.width) // 2)
                if town.wall
                else terrain
            )
            # ct30: each gate's street leads to the middle of the district, along the way that
            # was kept free for it, and the streets of all gates meet there: a way through the
            # district from gate to gate, at the town's width. The focal building is joined to
            # that crossing by a street of its own, as wide as its neighbours leave room for.
            crossing = _crossing(streets, plots)
            met = False
            for gate in gates:
                laid: tuple[list[Plot], int] | None = None
                refused = ""
                for end in ([crossing] if crossing is not None else []) + [heart]:
                    try:
                        laid = await asyncio.to_thread(
                            _street, streets, plots, [gate.cell, end], main, f"main-street-{gate.to}", plan.id
                        )
                    except PlanningError as error:
                        refused = str(error)
                        continue
                    met = met or end == crossing
                    break
                if laid is None:
                    notes.append(f"no main street to the gate towards {gate.to}: {refused}")
                    continue
                plots, width = laid
                if width != int(main.width):
                    notes.append(
                        f"the main street to the gate towards {gate.to} is {width} wide, not {int(main.width)}:"
                        " the ground between its buildings leaves no room for more"
                    )
            if met and crossing is not None:
                try:
                    joined, _ = await asyncio.to_thread(_street, streets, plots, [crossing, heart], main, "main-street-heart", plan.id)
                except PlanningError as error:
                    notes.append(f"no street from the district's middle to its focal building: {error}")
                else:
                    # A link that runs on other roads' ground all its way is no road of its own:
                    # its package would name no cell (ct7: a column is the earlier road's).
                    if _own_ground(plots, joined[len(plots) :], plan.road_style):
                        plots = joined
            await store.replace_plots(plan.id, plots)

        from settlement_planner.service.routers.plans import release

        await release(request, plan.id)
        async with self.lock:
            fresh = await self.load(town_id)
            held = fresh.district(key)
            held.state = FIXED
            held.planning = ""
            held.detail = ""
            held.notes = notes
            held.settlement_id, held.plan_id = settlement.id, plan.id
            fresh.notes = self._lay_out(fresh)
            await self.save(fresh)
        LOGGER.info("district %s of %s is planned: %s plots, plan %s", key, town_id, len(plots), plan.id)
        await self._lay_wall_safely(town_id)

    @staticmethod
    def _gates_on(layout: list[Slot], key: str, rect: Rect, ground: Terrain) -> list[tuple[tuple[int, int], str]]:
        """The gates the district would have on ``rect`` in that layout: each ``(cell, side)``. Changes nothing."""
        sketch = [replace(slot, gates=list(slot.gates)) for slot in layout]
        mine = next(slot for slot in sketch if slot.key == key)
        mine.rect = rect
        make_gates(sketch, key, _usable(ground))
        return [(gate.cell, gate.side) for gate in mine.gates]

    async def _ground_for(self, town_id: str, key: str, side: int, read: Terrain) -> tuple[Rect, Terrain, list[Slot]] | None:
        """The district's rectangle for a ground of ``side``, the survey that covers it, and the layout it lies in; None when no such ground is free.

        A rectangle inside the ground the district holds is only tried: nothing
        is written, and its ground is cut from what was read. One that reaches
        past it is taken at once (the town's document, the sketched districts
        laid out anew round it), because ground has to be the district's
        before it is planned on, and is read then. The layout is the town's
        as it would be with that rectangle: the sketched districts round it.
        """
        async with self.lock:
            fresh = await self.load(town_id)
            held = fresh.district(key)
            if held is None or held.rect is None:
                raise TownError(409, "the district has no ground")
            now = Rect(*held.rect)
            if size_for(side, (int(held.proportion[0]), int(held.proportion[1]))) == (now.w, now.d):
                rect = now
            else:
                rect = resize([d.slot() for d in fresh.districts], key, side)
                if rect is None:
                    return None
                if not _inside(rect, now):
                    held.rect, held.side_length = rect.as_list(), int(side)
                    fresh.notes = self._lay_out(fresh)
                    await self.save(fresh)
            layout = [d.slot() for d in fresh.districts]
            mine = next(slot for slot in layout if slot.key == key)
            if mine.rect != rect:
                mine.rect, mine.side_length = rect, int(side)
                lay_out(layout, (fresh.origin[0], fresh.origin[1]))
            district = held
        if not _covers(read, rect):
            read = await self._survey(fresh, district, rect)
        return rect, read, layout

    async def _take_ground(self, town_id: str, key: str, tries: list["_Try"], held_side: int | None) -> "_Try | None":
        """Make the best try's rectangle the district's: the smallest ground that held every building, else the try that left the fewest out.

        None when that rectangle cannot be the district's any more.
        """
        if not tries:
            return None
        best = next((t for t in tries if t.side == held_side and not t.unplaced), None)
        if best is None:
            best = min(tries, key=lambda t: (len(t.unplaced), t.side))
        async with self.lock:
            fresh = await self.load(town_id)
            held = fresh.district(key)
            if held is None or held.rect is None:
                return None
            now = Rect(*held.rect)
            if best.rect == now:
                return best
            slot = held.slot()
            if not _inside(best.rect, now) or not all(holds(best.rect, gate) for gate in slot.gates):
                return next((t for t in tries if t.rect == now), None)
            if not keeps_neighbours([d.slot() for d in fresh.districts], key, best.rect):
                # ct51: a district was laid against this ground since the try was made, and the
                # smaller rectangle would stand off from it (town5-s7: two columns, no gate between
                # the two, a wall round each). The ground stays as it is held.
                return next((t for t in tries if t.rect == now), None)
            held.rect, held.side_length = best.rect.as_list(), int(best.side)
            fresh.notes = self._lay_out(fresh)
            await self.save(fresh)
        return best

    def _main_style(self, town: Town) -> tuple[RoadStyle, str]:
        """The town's main road as its districts lay it, and what was changed about it ("" nothing)."""
        main = town.main_style()
        if self.settings.placement == "agents" and ("dirt_path" in main.surface or "grass_path" in main.surface):
            # A dirt path is a shovel's click on grass, which the agents' hands do not do yet.
            return (
                replace(main, surface="minecraft:gravel"),
                "the roads are gravel rather than a dirt path, which the agents' hands do not make yet",
            )
        return main, ""

    # ------------------------------------------------------------------- wall

    async def give_wall(self, town_id: str, raw: dict[str, Any] | None) -> Town:
        """Lay the town's wall now; with ``raw`` (material, height), give a town that has none its wall first.

        The wall is laid by itself when the last district is planned; this is
        for a wall that could not be laid then, and for a town that was
        planned without one. Such a town kept no ring free along its edges:
        its buildings stand three cells in all the same, and where one of its
        lanes runs in the wall's line the wall arches over the lane.
        """
        async with self.lock:
            town = await self.load(town_id)
            if town.status != TOWN_PLANNED:
                raise TownError(409, f"the town is {town.status}")
            if raw:
                if town.wall_laid:
                    raise TownError(409, "the town's wall is laid already")
                try:
                    style = validate_wall(raw)
                except ProgramError as invalid:
                    raise TownError(400, str(invalid)) from invalid
                town.wall = {"material": style.material, "height": style.height}
                await self.save(town)
            elif not town.wall:
                raise TownError(409, "the town has no wall: name its material and height")
        await self._lay_wall(town_id)
        return await self.load(town_id)

    async def _lay_wall_safely(self, town_id: str) -> None:
        try:
            await self._lay_wall(town_id)
        except asyncio.CancelledError:
            raise
        except Exception as error:  # noqa: BLE001 - a district's plan stands whatever becomes of the wall
            if not isinstance(error, TownError):
                LOGGER.exception("laying the wall of town %s failed", town_id)
            async with self.lock:
                town = await self.load(town_id)
                town.wall_notes = [f"the wall could not be laid: {getattr(error, 'message', None) or error}"[:500]]
                await self.save(town)

    async def _lay_wall(self, town_id: str) -> None:
        """The town's wall, once every district stands: its line, and each district's pieces into that district's plan.

        Not before: a district that is still sketched or being planned may move
        or grow, and a stretch built on an edge another district then comes to
        lie against would stand inside the town. So the districts planned
        first get their stretches when the last one is planned, as plots added
        to plans that are released and at work. The line is the town's: every
        height in it is worked out over all districts at once, so a stretch
        meets its neighbour's at the same height whoever was planned first.
        """
        store = self.store
        async with self._wall_lock:
            town = await self.load(town_id)
            style = town.wall_style()
            if style is None or town.wall_laid or not town.districts:
                return
            if any(d.state != FIXED or not d.plan_id or not d.rect for d in town.districts):
                return
            rects = {d.key: Rect(*d.rect) for d in town.districts}
            terrains: dict[str, Terrain] = {}
            plans: dict[str, Plan] = {}
            for district in town.districts:
                plan = await store.plan(district.plan_id)
                settlement = await store.settlement(district.settlement_id) if district.settlement_id else None
                if plan is None or settlement is None or plan.status is not PlanStatus.RELEASED or not settlement.terrain_key:
                    raise TownError(409, f"{district.title} has no released plan to take its stretch of the wall")
                terrains[district.key] = decode_terrain(store.blobs.get(settlement.terrain_key))
                plans[district.key] = plan

            def ground(x: int, z: int) -> tuple[int | None, bool]:
                for key, rect in rects.items():
                    if rect.contains((x, z)):
                        terrain = terrains[key]
                        grid = terrain.to_grid((x, z))
                        if not terrain.contains(grid) or not bool(terrain.known[grid]):
                            return (None, False)
                        return (int(terrain.surface[grid]), bool(terrain.water[grid]))
                return (None, False)

            line: WallLine = await asyncio.to_thread(lay_wall, rects, ground, style)
            main, _ = self._main_style(town)
            notes = list(line.notes)
            gates: list[TownGate] = []
            additions: dict[str, list[Plot]] = {}
            for district in town.districts:
                plan = plans[district.key]
                plots = await store.plots(plan.id)
                added: list[Plot] = []
                if any(p.kind is PlotKind.WALL for p in plots):
                    # Laid before and not said so (the planner ended between the plans and the
                    # town's document): this district has its pieces.
                    additions[district.key] = added
                    gates.extend(g for g in line.gates if g.district == district.key)
                    continue
                buildings = [p for p in plots if p.kind is PlotKind.BUILDING and p.connect and p.entrance_world is not None]
                for gate in [g for g in line.gates if g.district == district.key]:
                    if not buildings:
                        notes.append(f"no main street to the town's {gate.side} gate: {district.title} has no building a road reaches")
                        continue
                    streets = open_ground(terrains[district.key], [(gate.cell, gate.side)], half=int(main.width) // 2)
                    # ct30: to the crossing of the district's main streets, which joins the gate
                    # to every other; else to its focal building.
                    crossing = _crossing(streets, plots)
                    if crossing not in {cell for p in plots if p.kind is PlotKind.ROAD for cell in p.road_cells}:
                        crossing = None
                    laid: tuple[list[Plot], int] | None = None
                    refused = ""
                    for end in ([crossing] if crossing is not None else []) + [_heart(buildings)]:
                        try:
                            laid = await asyncio.to_thread(
                                _street, streets, plots + added, [gate.cell, end], main, f"main-street-{gate.side}-gate", plan.id
                            )
                        except PlanningError as error:
                            refused = str(error)
                            continue
                        break
                    if laid is None:
                        notes.append(f"no main street to the town's {gate.side} gate in {district.title} ({refused}): the wall is closed there")
                        continue
                    grown, width = laid
                    if width != int(main.width):
                        notes.append(
                            f"the main street to the town's {gate.side} gate in {district.title} is {width} wide, not"
                            f" {int(main.width)}: the ground between its buildings leaves no room for more"
                        )
                    added.extend(grown[len(plots) + len(added) :])
                    gates.append(gate)
                taken = {p.key for p in plots} | {p.key for p in added}
                for piece in line.of(district.key):
                    key = piece.key
                    while key in taken:
                        key = f"{key}x"
                    taken.add(key)
                    added.append(_wall_plot(plan.id, key, piece, style))
                additions[district.key] = added
            if line.pieces and not gates:
                notes.append("the wall has no gate with a street through it")

            # Everything is worked out; only now is anything written.
            for district in town.districts:
                added = additions[district.key]
                if added:
                    await store.append_plots(
                        plans[district.key].id,
                        [p.with_status(PlotStatus.QUEUED, "waiting for a worker") for p in added],
                    )
                    self.app.state.bus.publish(
                        "plan.released",
                        {"planId": plans[district.key].id, "settlementId": plans[district.key].settlement_id, "queued": len(added)},
                    )
            async with self.lock:
                fresh = await self.load(town_id)
                fresh.wall_laid = True
                fresh.wall_cells = line.length
                fresh.wall_gates = [{"district": g.district, "side": g.side, "cell": [g.cell[0], g.cell[1]]} for g in gates]
                fresh.wall_notes = notes
                await self.save(fresh)
            LOGGER.info(
                "the wall of town %s is laid: %s cells of line in %s pieces, %s gates",
                town_id,
                line.length,
                len(line.pieces),
                len(gates),
            )
        orchestrator = getattr(self.app.state, "orchestrator", None)
        if orchestrator is not None:
            orchestrator.wake()

    async def _compose(self, town: Town, district: District, settlement: Settlement, plan: Plan, terrain: Terrain) -> SettlementProgram:
        """The district's one model call, with its spend recorded whether or not it is usable."""
        store = self.store
        budget = getattr(self.app.state, "owner_budget", None)
        spent = await budget.spent() if budget else None
        if spent:
            raise TownError(402, f"no composition: {spent}")
        # Which sides a main street will enter on: where a neighbour lies now.
        rect = Rect(*district.rect)
        sides: dict[str, str] = {}
        for other in town.districts:
            if other.key == district.key or not other.rect:
                continue
            edge = shared_edge(rect, Rect(*other.rect))
            if edge is not None and edge[0] not in sides:
                sides[edge[0]] = other.title
        rects = {d.key: Rect(*d.rect) for d in town.districts if d.rect}
        prompt = district_prompt(
            town.program(),
            district.key,
            town_name=town.name,
            gates=sides,
            wall_sides=outer_sides(rects, district.key) if town.wall else None,
        )
        try:
            composition = await asyncio.to_thread(
                compose_settlement,
                self._llm(),
                terrain,
                prompt,
                max_plots=district.buildings,
                materials=plan.materials,
                area_follows=True,
                # ct21: its ground was sized for this level; the composition keeps to it.
                density=district.density,
            )
        except ComposeFailed as failed:
            await store.create_composition(
                CompositionRecord(id=new_id("cmp"), plan_id=plan.id, prompt=prompt, model=failed.model, input_tokens=failed.input_tokens, output_tokens=failed.output_tokens, detail=failed.reason[:500])
            )
            if budget:
                await budget.tell(Spend(kind="composer", who=settlement.name, model=failed.model or "unknown", input_tokens=failed.input_tokens, cached_input_tokens=0, output_tokens=failed.output_tokens))
            raise TownError(502, failed.reason) from failed
        except LlmError as error:
            raise TownError(502, f"the planning model could not be reached: {error}") from error
        program_key = store.blobs.put(_program_json(composition).encode("utf-8"), suffix="json")
        if budget:
            await budget.tell(Spend(kind="composer", who=settlement.name, model=composition.model or "unknown", input_tokens=composition.input_tokens, cached_input_tokens=0, output_tokens=composition.output_tokens))
        await store.create_composition(
            CompositionRecord(
                id=new_id("cmp"),
                plan_id=plan.id,
                prompt=prompt,
                model=composition.model,
                input_tokens=composition.input_tokens,
                output_tokens=composition.output_tokens,
                plots=len(composition.program.plots),
                zones=len(composition.program.zones),
                program_key=program_key,
                detail=composition.program.style[:500],
            )
        )
        return composition.program

    # ------------------------------------------------------------------ views

    async def _progress(self, district: District) -> dict[str, Any]:
        plots = await self.store.plots(district.plan_id) if district.state == FIXED and district.plan_id else []
        applied = sum(1 for p in plots if p.status is PlotStatus.APPLIED)
        failed = sum(1 for p in plots if p.status is PlotStatus.FAILED)
        return {
            "plots": len(plots),
            "applied": applied,
            "failed": failed,
            # ct37: a plot the planner gave up after its tries no longer holds its district:
            # built is every plot applied or given up, and something applied. (A failed plot
            # is only ever one that was given up: a failure with a try left is queued again.)
            "built": bool(plots) and applied > 0 and applied + failed == len(plots),
            "ended": bool(plots) and applied + failed == len(plots),
            "givenUp": [p.key for p in plots if p.status is PlotStatus.FAILED],
        }

    async def view(self, town: Town) -> dict[str, Any]:
        slots = [d.slot() for d in town.districts]
        area = bounds(slots)
        districts = []
        for district in town.districts:
            rect = Rect(*district.rect) if district.rect else None
            districts.append(
                {
                    "key": district.key,
                    "title": district.title,
                    "character": district.character,
                    "buildings": district.buildings,
                    "near": district.near,
                    "side": district.side,
                    "density": district.density,
                    "state": district.state,
                    "rect": district.rect,
                    "middle": list(rect.centre) if rect else None,
                    "gates": district.gates,
                    "manager": district.manager,
                    "managerSeen": district.seen,
                    "held": bool(district.manager) and not self._silent(district),
                    "settlementId": district.settlement_id,
                    "planId": district.plan_id,
                    "planning": district.planning,
                    "detail": district.detail,
                    "notes": district.notes,
                    "progress": await self._progress(district),
                    "eyes": town.source != "agents" or self.relay.listening(town.channel(district.key)),
                    "store": district.store,
                }
            )
        return {
            "id": town.id,
            "name": town.name,
            "status": town.status,
            "detail": town.detail,
            "prompt": town.prompt,
            "style": town.style,
            "density": town.density,
            "mainRoad": town.main_road,
            "origin": town.origin,
            "dimension": town.dimension,
            "source": town.source,
            "buildings": town.buildings,
            "planned": sum(d.buildings for d in town.districts),
            "districtPlots": town.district_plots,
            "blocks": town.blocks,
            "owner": town.owner,
            "builders": town.builders,
            "bounds": area.as_list() if area else None,
            "notes": [*([town.ground_note] if town.ground_note else []), *town.notes],
            "wall": (
                {
                    "material": town.wall["material"],
                    "height": town.wall["height"],
                    "laid": town.wall_laid,
                    "cells": town.wall_cells,
                    "gates": town.wall_gates,
                    # Until every district is planned the wall has no line: these it waits for.
                    "waitsFor": [] if town.wall_laid else [d.key for d in town.districts if d.state != FIXED],
                    "notes": town.wall_notes,
                }
                if town.wall
                else None
            ),
            "model": town.model,
            "tokens": {"input": town.input_tokens, "output": town.output_tokens},
            "createdAt": town.created_at,
            "districts": districts,
            "built": bool(districts) and all(d["progress"]["built"] for d in districts),
        }


@dataclass
class _Try:
    """A district's program placed on one ground (ct31)."""

    side: int
    rect: Rect
    #: The ground as it is planned on: with the wall's ring kept, in a walled town.
    terrain: Terrain
    plots: list[Plot]
    notes: list[str]
    wet: float
    #: The gates its ways were kept for: each ``(cell, side)``.
    gates: list[tuple[tuple[int, int], str]]

    @property
    def unplaced(self) -> list[Plot]:
        return [plot for plot in self.plots if not plot.placed]


def _place(
    plan_id: str,
    program: SettlementProgram,
    ground: Terrain,
    side: int,
    rect: Rect,
    border: int,
    walled: bool,
    gates: list[tuple[tuple[int, int], str]],
    way: int,
) -> _Try:
    """The program's buildings placed on that ground: a border free along its edges, and a way from each gate to the middle (ct30)."""
    terrain = reserve_ground(ground) if walled else ground
    reserved = Occupancy.empty(terrain.shape)
    if min(terrain.shape) > 4 * border:
        reserved.taken[:border, :] = True
        reserved.taken[-border:, :] = True
        reserved.taken[:, :border] = True
        reserved.taken[:, -border:] = True
    keep_ways(reserved, terrain, gates, width=way)
    resolution = resolve_program(terrain, program, occupancy=reserved, standing={})
    plots = _plots_from_resolution(plan_id, program, resolution, taken=set())
    return _Try(
        side=int(side),
        rect=rect,
        terrain=terrain,
        plots=plots,
        notes=list(resolution.notes),
        wet=float(terrain.water.mean()),
        gates=list(gates),
    )


def _covers(terrain: Terrain, rect: Rect) -> bool:
    x, z = terrain.origin
    return x <= rect.x and z <= rect.z and rect.x1 <= x + terrain.shape[0] and rect.z1 <= z + terrain.shape[1]


def _inside(rect: Rect, other: Rect) -> bool:
    return other.x <= rect.x and other.z <= rect.z and rect.x1 <= other.x1 and rect.z1 <= other.z1


def _crop(terrain: Terrain, rect: Rect) -> Terrain:
    """The part of a survey that is ``rect``'s ground."""
    if terrain.origin == (rect.x, rect.z) and terrain.shape == (rect.w, rect.d):
        return terrain
    x, z = rect.x - terrain.origin[0], rect.z - terrain.origin[1]
    cut = (slice(x, x + rect.w), slice(z, z + rect.d))
    return Terrain(
        origin=(rect.x, rect.z),
        surface=terrain.surface[cut].copy(),
        water=terrain.water[cut].copy(),
        editable=None if terrain.editable is None else terrain.editable[cut].copy(),
        water_surface=None if terrain.water_surface is None else terrain.water_surface[cut].copy(),
    )


def _usable(terrain: Terrain):
    """Whether a cell is ground a gate can be set on: read, and dry."""

    def usable(cell: tuple[int, int]) -> bool:
        grid = terrain.to_grid(cell)
        return terrain.contains(grid) and bool(terrain.known[grid]) and not bool(terrain.water[grid])

    return usable


def keep_ways(reserved: Occupancy, terrain: Terrain, gates: list[tuple[tuple[int, int], str]], *, width: int) -> None:
    """Mark a way from each gate ``(cell, side)`` to the middle of the ground as taken: no building is placed on it (ct30).

    The castle town of 2026-12-01 placed a district's buildings first and
    looked for its main streets afterwards: five blocks wide, between
    buildings three apart. Eight of them found no way, and two of the wall's
    four gates stayed closed. A street is part of what a district's ground has
    to hold, so its ground is kept before the first building is placed:
    straight in from the gate to the middle line, then along it to the middle,
    where the ways of all gates meet. Buildings stand along it; the router
    still chooses the street's own line afterwards, and finds this ground free.
    """
    half = max(0, int(width)) // 2
    cx, cz = terrain.shape[0] // 2, terrain.shape[1] // 2

    def band(x0: int, x1: int, z0: int, z1: int) -> None:
        low_x, high_x = max(0, min(x0, x1) - half), min(terrain.shape[0], max(x0, x1) + half + 1)
        low_z, high_z = max(0, min(z0, z1) - half), min(terrain.shape[1], max(z0, z1) + half + 1)
        reserved.taken[low_x:high_x, low_z:high_z] = True

    for cell, side in gates:
        gx, gz = terrain.to_grid(cell)
        if not terrain.contains((gx, gz)):
            continue
        if side in ("west", "east"):
            band(gx, cx, gz, gz)
            band(cx, cx, gz, cz)
        else:
            band(gx, gx, gz, cz)
            band(gx, cx, cz, cz)


def _crossing(terrain: Terrain, plots: list[Plot]) -> tuple[int, int] | None:
    """Where a district's main streets meet: the middle of its ground, or the nearest cell to it a road can lie on (ct30).

    None when there is none within a street's reach of the middle. Not a cell
    beside a building: a road's end that near one is read as its doorway
    (:data:`ROAD_SNAP`).
    """
    cx, cz = terrain.shape[0] // 2, terrain.shape[1] // 2
    beside = np.zeros(terrain.shape, dtype=bool)
    for plot in plots:
        if plot.kind is not PlotKind.BUILDING or plot.origin is None:
            continue
        x, z = terrain.to_grid((plot.origin[0], plot.origin[2]))
        beside[
            max(0, x - ROAD_SNAP) : max(0, x + int(plot.size[0]) + ROAD_SNAP),
            max(0, z - ROAD_SNAP) : max(0, z + int(plot.size[2]) + ROAD_SNAP),
        ] = True
    free = terrain.road_editable & ~terrain.water & ~beside
    for reach in range(0, 9):
        ring = [
            (x, z)
            for x in range(cx - reach, cx + reach + 1)
            for z in range(cz - reach, cz + reach + 1)
            if max(abs(x - cx), abs(z - cz)) == reach and terrain.contains((x, z)) and bool(free[x, z])
        ]
        if ring:
            x, z = min(ring, key=lambda cell: (abs(cell[0] - cx) + abs(cell[1] - cz), cell))
            return (terrain.origin[0] + x, terrain.origin[1] + z)
    return None


def _own_ground(plots: list[Plot], added: list[Plot], style: RoadStyle) -> bool:
    """Whether the roads ``added`` pave a column no road of ``plots`` holds."""
    held: set[tuple[int, int]] = set()
    for plot in plots:
        if plot.kind is PlotKind.ROAD and plot.road_cells:
            held |= road_claim([tuple(cell) for cell in plot.road_cells], style, plot.road_profile)
    return any(
        road_claim([tuple(cell) for cell in plot.road_cells], style, plot.road_profile) - held
        for plot in added
        if plot.road_cells
    )


def _street(
    terrain: Terrain,
    plots: list[Plot],
    points: list[tuple[int, int]],
    main: RoadStyle,
    key: str,
    plan_id: str,
) -> tuple[list[Plot], int]:
    """A main street through those points, as wide as the ground between the buildings lets it be (ct30).

    At the town's width where a way that wide is found; else at a lane's
    width, else one block wide: a street narrower than asked for joins two
    districts, and none does not. Returns the plots with the street's and the
    width it was laid at; raises :class:`PlanningError` when no way is found
    at any width.
    """
    widths = sorted({int(main.width), min(int(main.width), LANE_WIDTH), 1}, reverse=True)
    for index, width in enumerate(widths):
        try:
            laid = add_road(
                terrain,
                plots,
                points,
                replace(main, width=width),
                key=key,
                plan_id=plan_id,
                identify=lambda: new_id("plot"),
            )
        except PlanningError:
            if index + 1 == len(widths):
                raise
            continue
        return laid, width
    raise PlanningError("no way through the surveyed ground between those points")


def _heart(buildings: list[Plot]) -> tuple[int, int]:
    """The middle of a district's focal building: where its main streets lead."""
    focal = max(buildings, key=lambda p: (p.priority, p.size[0] * p.size[2]))
    return (focal.origin[0] + focal.size[0] // 2, focal.origin[2] + focal.size[2] // 2)


def _wall_plot(plan_id: str, key: str, piece: WallPiece, style: WallStyle, *, of: str = "the town wall") -> Plot:
    """A piece of the town's wall as a plot of its district's plan.

    Its columns are the plan's, as a road's cells are: ``road_cells`` every
    column, ``road_profile`` each with its top and what it is. The block is
    the last label, which is where the orchestrator reads it. ``of`` names
    whose wall it is in the plot's words (swall1: a settlement's own).
    """
    low, high = piece.box
    block = style.material.removeprefix("minecraft:").replace("_", " ")
    what = "A tower" if piece.part == "tower" else "A stretch"
    return Plot(
        id=new_id("plot"),
        plan_id=plan_id,
        key=key,
        prompt=f"{what} of {of}: {block}, the wall walk {style.height} blocks above the ground.",
        size=tuple(high[axis] - low[axis] + 1 for axis in range(3)),
        labels=("wall", piece.part, style.material),
        kind=PlotKind.WALL,
        pinned=True,
        clearance=0,
        connect=False,
        origin=low,
        ground=piece.ground,
        road_cells=tuple((column.x, column.z) for column in piece.columns),
        road_profile=tuple(RoadPoint(column.x, column.top, column.z, column.part, "", 1) for column in piece.columns),
    )


__all__ = ["District", "Town", "TownError", "Towns", "SOURCES"]
