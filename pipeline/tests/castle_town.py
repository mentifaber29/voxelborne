"""The castle town of 2026-12-01 (round ct24), to plan again with no model and no world.

``fixtures/castle_town_ct24.json`` holds what the planning model answered in
that run: the town call's districts and each district's composition (the
buildings' prompts cut to a sentence; sizes, zones, entrances and priorities
as they came). ``fixtures/castle_town_ct24.npz`` is the ground the four site
managers' eyes read for their districts, 288 by 288 round the town's place.
Ground the run never read (beyond its districts) is continued from the
nearest column that was read, so that a district laid elsewhere than in the
run still has ground under it.

:func:`plan_castle_town` plans the town through the planner's own HTTP API,
the districts one after another in the run's order, and returns what a test
looks at. Rounds ct30 and following hold the run's findings against it
(docs/phases/ct24.md, section 4).
"""
from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import numpy as np
from httpx import ASGITransport, AsyncClient

from settlement_planner.llm import StaticLlm
from settlement_planner.service.app import create_app
from settlement_planner.service.config import PlannerSettings
from settlement_planner.site import UNKNOWN_SURFACE, Terrain

FIXTURES = Path(__file__).parent / "fixtures"
_NOT_READ = -9999


def run_record() -> dict[str, Any]:
    return json.loads((FIXTURES / "castle_town_ct24.json").read_text(encoding="utf-8"))


class RunGround:
    """The run's ground as a world API: ``terrain`` is all a town's planning asks of it."""

    def __init__(self) -> None:
        record = run_record()
        self.origin = (int(record["ground"]["origin"][0]), int(record["ground"]["origin"][1]))
        with np.load(FIXTURES / "castle_town_ct24.npz") as loaded:
            surface = loaded["surface"].astype(np.int64)
            water = loaded["water"].astype(bool)
            water_surface = loaded["water_surface"].astype(np.int64)
        read = surface != _NOT_READ
        self.read = read
        # The nearest read column, for every column that was not.
        xs, zs = np.nonzero(read)
        gx, gz = np.meshgrid(np.arange(surface.shape[0]), np.arange(surface.shape[1]), indexing="ij")
        nearest = np.zeros(surface.shape, dtype=np.int64)
        for start in range(0, surface.shape[0], 16):
            rows = slice(start, start + 16)
            distance = (gx[rows, :, None] - xs[None, None, :]) ** 2 + (gz[rows, :, None] - zs[None, None, :]) ** 2
            nearest[rows] = distance.argmin(axis=2)
        self.surface = np.where(read, surface, surface[xs[nearest], zs[nearest]])
        self.water = np.where(read, water, False)
        self.water_surface = np.where(read, water_surface, self.surface)
        self.asked: list[tuple[tuple[int, int], tuple[int, int]]] = []

    def terrain(self, origin: tuple[int, int], size: tuple[int, int], *, dimension: str | None = None) -> Terrain:
        self.asked.append(((int(origin[0]), int(origin[1])), (int(size[0]), int(size[1]))))
        x, z = int(origin[0]) - self.origin[0], int(origin[1]) - self.origin[1]
        surface = np.full((int(size[0]), int(size[1])), UNKNOWN_SURFACE, dtype=np.int64)
        water = np.zeros(surface.shape, dtype=bool)
        water_surface = np.full(surface.shape, UNKNOWN_SURFACE, dtype=np.int64)
        low_x, low_z = max(0, x), max(0, z)
        high_x, high_z = min(self.surface.shape[0], x + int(size[0])), min(self.surface.shape[1], z + int(size[1]))
        if low_x < high_x and low_z < high_z:
            mine = (slice(low_x - x, high_x - x), slice(low_z - z, high_z - z))
            theirs = (slice(low_x, high_x), slice(low_z, high_z))
            surface[mine] = self.surface[theirs]
            water[mine] = self.water[theirs]
            water_surface[mine] = self.water_surface[theirs]
        return Terrain(origin=(int(origin[0]), int(origin[1])), surface=surface, water=water, water_surface=water_surface)


@dataclass
class Planned:
    town: dict[str, Any]
    #: Per district: its plan as ``/api/plans/{id}`` answers it.
    plans: dict[str, dict[str, Any]]
    ground: RunGround
    model_calls: int

    def district(self, key: str) -> dict[str, Any]:
        return next(d for d in self.town["districts"] if d["key"] == key)

    def plots(self, key: str, kind: str) -> list[dict[str, Any]]:
        return [p for p in self.plans[key]["plots"] if p["kind"] == kind]

    def notes(self) -> list[str]:
        return [note for d in self.town["districts"] for note in d["notes"]] + list((self.town.get("wall") or {}).get("notes", []))


async def plan_castle_town(data_dir: Path, *, wall: bool = True) -> Planned:
    record = run_record()
    answer = dict(record["town"])
    if not wall:
        answer.pop("wall", None)
    order = [d["key"] for d in answer["districts"]]
    ground = RunGround()
    settings = PlannerSettings(_env_file=None, data_dir=data_dir, placement="agents")
    llm = StaticLlm([answer, *(record["districts"][key] for key in order)], repeat_last=False)
    app = create_app(settings, llm=llm, world_client=ground, run_orchestrator=False)
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://planner") as http:
        async with app.router.lifespan_context(app):
            made = await http.post(
                "/api/towns",
                json={
                    "name": "MrBob's town",
                    "prompt": record["prompt"],
                    "origin": record["origin"],
                    "buildings": record["buildings"],
                    "source": "world",
                    "manager": "MrBob",
                    "wait": True,
                },
            )
            assert made.status_code == 201, made.text
            town = made.json()["town"]
            assert town["status"] == "planned", town
            for key in order:
                answered = await http.post(f"/api/towns/{town['id']}/districts/{key}/plan", json={"manager": "MrBob", "wait": True})
                assert answered.status_code == 200, answered.text
                town = answered.json()["town"]
                district = next(d for d in town["districts"] if d["key"] == key)
                assert district["planning"] == "", district["detail"]
            town = (await http.get(f"/api/towns/{town['id']}")).json()["town"]
            plans = {}
            for district in town["districts"]:
                plans[district["key"]] = (await http.get(f"/api/plans/{district['planId']}")).json()["plan"]
    return Planned(town=town, plans=plans, ground=ground, model_calls=llm.calls)
