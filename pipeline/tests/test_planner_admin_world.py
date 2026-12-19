"""Admin mode against a world that holds every block in its whole state (w8).

The world API -- the Fabric mod, or the agent repository's vanilla backend
(``src/build/adminWorld.ts``) -- places a bare name as the block's default
state and captures every block with all its properties, sorted. A result that
names a block bare (the paver's ``minecraft:lantern``) therefore never equals
its capture again as text. Kept as sent, the history took such a cell for
newer work on undo and left it standing: two road lamps in w8's first model
run. The fake here remembers what was placed, in whole states, so an undo is
checked against the ground the settlement found.
"""
from __future__ import annotations

import numpy as np
import pytest
from httpx import ASGITransport, AsyncClient

from building_inference.schematic import read_sponge_schematic, write_sponge_schematic
from settlement_planner.inference_client import GenerationOutcome
from settlement_planner.service.app import create_app
from settlement_planner.service.config import PlannerSettings
from settlement_planner.world_client import ArmingState, Capture, Placed

GROUND = 64

#: What a bare name is, placed: its default state, as the game completes it.
WHOLE = {
    "minecraft:lantern": "minecraft:lantern[hanging=false,waterlogged=false]",
    "minecraft:cobblestone_slab": "minecraft:cobblestone_slab[type=bottom,waterlogged=false]",
    "minecraft:grass_block": "minecraft:grass_block[snowy=false]",
}


def whole(name: str) -> str:
    return WHOLE.get(name, name)


def _encode(blocks: np.ndarray) -> bytes:
    names = sorted({str(value) for value in np.unique(blocks)})
    ids = {name: index for index, name in enumerate(names)}
    flat = blocks.transpose(1, 2, 0).reshape(-1)
    return write_sponge_schematic(
        blocks.shape[0], blocks.shape[1], blocks.shape[2], 4671,
        names, [ids[str(value)] for value in flat],
    )


def _decode(payload: bytes) -> np.ndarray:
    schematic = read_sponge_schematic(payload, 64 * 1_024 * 1_024)
    palette = np.asarray(schematic.palette, dtype=object)
    flat = palette[np.asarray(schematic.block_data, dtype=np.int64)]
    return np.ascontiguousarray(
        flat.reshape(schematic.height, schematic.length, schematic.width).transpose(2, 0, 1)
    )


class WholeStateWorld:
    """Grass on dirt, and what was placed, every block in its whole state."""

    def __init__(self) -> None:
        self.blocks: dict[tuple[int, int, int], str] = {}
        self.applies = 0

    def survey(self, origin, size) -> dict:
        return {
            "origin": list(origin),
            "size": list(size),
            "surface": [[GROUND] * size[1] for _ in range(size[0])],
            "water": [[False] * size[1] for _ in range(size[0])],
            "editable": [[True] * size[1] for _ in range(size[0])],
        }

    def arming(self) -> ArmingState:
        return ArmingState(placement_enabled=True, armed=True, seconds_remaining=600, max_arm_seconds=3600)

    def ground(self, x: int, y: int, z: int) -> str:
        if y == GROUND:
            return "minecraft:grass_block[snowy=false]"
        return "minecraft:dirt" if y < GROUND else "minecraft:air"

    def at(self, x: int, y: int, z: int) -> str:
        return self.blocks.get((x, y, z), self.ground(x, y, z))

    def _box(self, low, high) -> np.ndarray:
        size = tuple(high[axis] - low[axis] + 1 for axis in range(3))
        blocks = np.empty(size, dtype=object)
        for ix in range(size[0]):
            for iy in range(size[1]):
                for iz in range(size[2]):
                    blocks[ix, iy, iz] = self.at(low[0] + ix, low[1] + iy, low[2] + iz)
        return blocks

    def capture(self, apply_box, *, draft_box=None, capture_mode="model", dimension=None) -> Capture:
        halo = 0 if capture_mode == "exact" else 8
        low = tuple(apply_box[0][axis] - halo for axis in range(3))
        high = tuple(apply_box[1][axis] + halo for axis in range(3))
        blocks = self._box(low, high)
        return Capture(
            schematic=_encode(blocks),
            schematic_sha256="",
            apply_box=apply_box,
            capture_box=(low, high),
            target_offset=(halo, halo, halo),
            target_size=tuple(apply_box[1][axis] - apply_box[0][axis] + 1 for axis in range(3)),
            context_size=blocks.shape,
            context_margins={side: halo for side in ("west", "east", "down", "up", "north", "south")},
            draft_offset=None
            if draft_box is None
            else tuple(draft_box[0][axis] - apply_box[0][axis] for axis in range(3)),
            draft_size=None
            if draft_box is None
            else tuple(draft_box[1][axis] - draft_box[0][axis] + 1 for axis in range(3)),
            capture_mode=capture_mode,
        )

    def apply(self, apply_box, schematic, *, keeps=None, placement_id=None, dimension=None) -> Placed:
        """As the world API places: the cells whose whole state differs, bare names completed."""
        before = self._box(apply_box[0], apply_box[1])
        target = _decode(schematic)
        changed = 0
        for ix in range(target.shape[0]):
            for iy in range(target.shape[1]):
                for iz in range(target.shape[2]):
                    want = whole(str(target[ix, iy, iz]))
                    cell = (apply_box[0][0] + ix, apply_box[0][1] + iy, apply_box[0][2] + iz)
                    if self.at(*cell) != want:
                        self.blocks[cell] = want
                        changed += 1
        self.applies += 1
        return Placed(
            placement_id=placement_id or f"placement-{self.applies}",
            box=apply_box,
            changed_blocks=changed,
            snapshot=_encode(before),
            snapshot_sha256="",
        )

    def undo(self, box, snapshot, *, dimension=None) -> int:
        raise AssertionError("the planner's undo goes through apply")

    def not_as_found(self) -> list[str]:
        return [
            f"{cell}: {state}"
            for cell, state in sorted(self.blocks.items())
            if state != self.ground(*cell)
        ]


class HouseInference:
    """A stone box with a bare-named lantern on its floor, the rest as the context had it."""

    def __init__(self) -> None:
        self.calls: list[dict] = []

    def generate(self, **kwargs) -> GenerationOutcome:
        self.calls.append(kwargs)
        target = kwargs["target"]
        blocks = _decode(kwargs["context_schematic"])
        offset = target.draft_offset or (0, 0, 0)
        size = target.draft_size or target.size
        grade = target.grade_y or 0
        for ix in range(size[0]):
            for iy in range(grade, size[1]):
                for iz in range(size[2]):
                    wall = ix in (0, size[0] - 1) or iz in (0, size[2] - 1) or iy in (grade, size[1] - 1)
                    blocks[offset[0] + ix, offset[1] + iy, offset[2] + iz] = (
                        "minecraft:stone_bricks" if wall else "minecraft:air"
                    )
        blocks[offset[0] + 2, offset[1] + grade + 1, offset[2] + 2] = "minecraft:lantern"
        return GenerationOutcome(
            job_id=f"job-{len(self.calls)}",
            schematic=_encode(blocks),
            draft=None,
            model="test-model",
            input_tokens=10,
            output_tokens=5,
        )

    def cancel(self, job_id: str) -> None:
        pass


@pytest.fixture
def world() -> WholeStateWorld:
    return WholeStateWorld()


@pytest.fixture
def app(tmp_path, world):
    return create_app(
        PlannerSettings(
            _env_file=None,
            data_dir=tmp_path / "planner",
            terraform_cleanup_halo=2,
            terraform_tree_capture_halo=2,
            terraform_canopy_clearance=12,
        ),
        world_client=world,
        inference_client=HouseInference(),
        run_orchestrator=False,
    )


@pytest.fixture
async def client(app):
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://planner") as http:
        async with app.router.lifespan_context(app):
            yield http


async def test_a_settlement_with_bare_named_lamps_is_undone_to_the_ground_it_found(client, app, world):
    created = await client.post(
        "/api/settlements",
        json={
            "name": "Lamplight",
            "origin": [0, 0],
            "size": [64, 64],
            "source": "survey",
            "survey": world.survey((0, 0), (64, 64)),
        },
    )
    assert created.status_code == 201, created.text
    plan_id = created.json()["plan"]["id"]
    for key, x in (("west", 18), ("east", 46)):
        response = await client.post(
            f"/api/plans/{plan_id}/plots",
            json={"key": key, "prompt": "a hut", "size": [7, 6, 7], "anchor": [x, 30], "grade_y": 1},
        )
        assert response.status_code == 201, response.text
    styled = await client.patch(
        f"/api/plans/{plan_id}",
        json={
            "road_style": {
                "surface": "minecraft:cobblestone",
                "width": 2,
                "slab": "minecraft:cobblestone_slab",
                "stairs": "minecraft:cobblestone_stairs",
                "slope_mode": "blocks",
                "edge": "",
                "lamp": "minecraft:lantern",
                "lamp_spacing": 4,
            }
        },
    )
    assert styled.status_code == 200, styled.text
    laid = await client.post(f"/api/plans/{plan_id}/roads")
    assert laid.status_code == 200, laid.text
    released = await client.post(f"/api/plans/{plan_id}/release")
    assert released.status_code == 200, released.text
    while await app.state.orchestrator.run_once():
        pass
    plan = (await client.get(f"/api/plans/{plan_id}")).json()["plan"]
    assert {plot["status"] for plot in plan["plots"]} == {"applied"}, [
        (plot["key"], plot["statusDetail"]) for plot in plan["plots"]
    ]
    lamps = [cell for cell, state in world.blocks.items() if state.startswith("minecraft:lantern")]
    assert len(lamps) >= 3, "the houses' lanterns and the road's lamps stand"
    assert all(world.blocks[cell] == WHOLE["minecraft:lantern"] for cell in lamps)

    undone = await client.post(f"/api/plans/{plan_id}/undo")
    assert undone.status_code == 200, undone.text
    assert undone.json()["stoppedAt"] is None, undone.json()
    assert world.not_as_found() == [], "every cell back as the settlement found it"
    for build in (await client.get(f"/api/plans/{plan_id}/builds")).json()["builds"]:
        assert "preserved" not in build["detail"], build["detail"]
