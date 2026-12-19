"""Serve the settlement planner with a hut drafter, for server tests (agents or admin mode).

The agent repository's server test (``src/build/packages.itest.ts``, round w5)
runs a settlement end to end on a vanilla Minecraft server: the planner
surveys and captures through the agent side's world API, and every build's
last step is a work package that a bot builds in survival. What it needs from
the draft stage is a building, not a model: this injects ``HutDrafter`` as
the planner's inference client, so no provider key is read and nothing is
paid for. Everything else -- survey, solve, roads, terraform, composition, the
three-way merge, the packages -- is the planner's own code.

    .\\.venv\\Scripts\\python.exe tools\\agents_planner.py --port 8797 --world http://127.0.0.1:8767

Round w8 runs the same planner in admin mode (``--placement world``): every
result is placed through the world API, which there is the agent repository's
vanilla admin backend (``src/build/adminWorld.ts``: an observer bot's capture,
placement by server command, undo) instead of the Fabric mod
(``src/build/admin.itest.ts``).

``.env`` is not read; ``PIPELINE_PLANNER_*`` variables still apply (the
terraform halos, for small boxes), and ``placement`` is ``--placement``
(``agents`` by default). The data goes to ``--data`` or a temporary directory
removed on exit.
"""
from __future__ import annotations

import argparse
import tempfile
from pathlib import Path

import numpy as np
import uvicorn

from settlement_planner.inference_client import GenerationOutcome
from settlement_planner.paving import Canvas
from settlement_planner.service.app import configure_logging, create_app
from settlement_planner.service.config import PlannerSettings


class HutDrafter:
    """A small house in every draft box: a floor, walls with the door, a flat roof.

    The floor is the draft's grade layer (cobblestone), the walls stone bricks
    with a two-high doorway where the planner fixed the entrance, the roof oak
    planks. Below grade the context stays, which is the foundation the
    terraform stage prepared. The rest of the target is the context as sent.
    A bridge plot (labelled ``bridge``) gets a plank deck instead (w5d).
    """

    FLOOR = "minecraft:cobblestone"
    WALL = "minecraft:stone_bricks"
    ROOF = "minecraft:oak_planks"
    AIR = "minecraft:air"

    def __init__(self) -> None:
        self.calls = 0

    def generate(self, **kwargs) -> GenerationOutcome:
        self.calls += 1
        target = kwargs["target"]
        canvas = Canvas.decode(kwargs["context_schematic"], origin=(0, 0, 0))
        blocks = np.array(canvas.blocks, dtype=object, copy=True)
        size = tuple(target.draft_size or target.size)
        start = tuple(
            int(target.offset[axis]) + int((target.draft_offset or (0, 0, 0))[axis])
            for axis in range(3)
        )
        if "bridge" in kwargs.get("labels", ()) and target.keep_regions:
            apply = tuple(int(v) for v in target.offset)
            self._deck(blocks, start, size, apply, target.keep_regions)
            # The result is the target box, as /v1 returns it: a bridge's
            # context reaches past its box, a building's is the box.
            extent = tuple(int(v) for v in target.size)
            blocks = blocks[
                apply[0] : apply[0] + extent[0],
                apply[1] : apply[1] + extent[1],
                apply[2] : apply[2] + extent[2],
            ]
            return self._outcome(blocks, canvas)
        grade = int(target.grade_y or 0)
        door = self._door(target.entrance, size)
        top = size[1] - 1
        for x in range(size[0]):
            for z in range(size[2]):
                edge = x in (0, size[0] - 1) or z in (0, size[2] - 1)
                for y in range(grade, size[1]):
                    if y == grade:
                        block = self.FLOOR
                    elif y == top:
                        block = self.ROOF
                    elif edge and not ((x, z) == door and y in (grade + 1, grade + 2)):
                        block = self.WALL
                    else:
                        block = self.AIR
                    blocks[start[0] + x, start[1] + y, start[2] + z] = block
        return self._outcome(blocks, canvas)

    def _deck(self, blocks, start, size, apply, keeps) -> None:
        """A bridge (w5d): a plank deck over the whole draft box at its landings' level.

        The landings are the keep regions (relative to the apply corner
        ``apply``): the walking surface and the head height above it, so the
        lowest of them is the deck's level. Their cells stay as sent; above the
        deck two cells of head height are air.
        """
        deck = apply[1] + min(int(offset[1]) for offset, _ in keeps)
        kept = {
            (apply[0] + offset[0] + dx, apply[1] + offset[1] + dy, apply[2] + offset[2] + dz)
            for offset, extent in keeps
            for dx in range(int(extent[0]))
            for dy in range(int(extent[1]))
            for dz in range(int(extent[2]))
        }
        for x in range(start[0], start[0] + size[0]):
            for z in range(start[2], start[2] + size[2]):
                for y, block in ((deck, self.ROOF), (deck + 1, self.AIR), (deck + 2, self.AIR)):
                    if (x, y, z) not in kept and 0 <= y < blocks.shape[1]:
                        blocks[x, y, z] = block

    def _outcome(self, blocks, canvas) -> GenerationOutcome:
        schematic = Canvas(origin=(0, 0, 0), blocks=blocks, data_version=canvas.data_version).encode()
        return GenerationOutcome(
            job_id=f"hut-{self.calls}",
            schematic=schematic,
            draft=None,
            model="hut-drafter",
            input_tokens=0,
            output_tokens=0,
        )

    @staticmethod
    def _door(entrance, size) -> tuple[int, int] | None:
        """The doorway's column: ``offset`` runs west-east on north/south, north-south on east/west."""
        if entrance is None:
            return (size[0] // 2, size[2] - 1)
        side, offset = str(entrance[0]), int(entrance[1])
        return {
            "north": (offset, 0),
            "south": (offset, size[2] - 1),
            "west": (0, offset),
            "east": (size[0] - 1, offset),
        }[side]

    def cancel(self, job_id: str) -> None:
        pass


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8797)
    parser.add_argument("--world", required=True, help="the world API's URL (the agent side's)")
    parser.add_argument("--data", default="", help="data directory; a temporary one when empty")
    parser.add_argument(
        "--placement",
        default="agents",
        choices=["agents", "world"],
        help="agents: work packages (w5); world: placed through the world API (admin mode, w8)",
    )
    parser.add_argument(
        "--llm",
        default="",
        help="a JSON file with a list of canned replies for the planning model (a town's districts, a"
        " settlement's program), given in order and the last one again after it (ct3: a town with no key)",
    )
    args = parser.parse_args()
    llm = None
    if args.llm:
        import json

        from settlement_planner.llm import StaticLlm

        llm = StaticLlm(json.loads(Path(args.llm).read_text(encoding="utf-8")))
    with tempfile.TemporaryDirectory(prefix="agents-planner-") as scratch:
        settings = PlannerSettings(
            _env_file=None,
            host=args.host,
            port=args.port,
            data_dir=Path(args.data or scratch),
            world_api_url=args.world,
            placement=args.placement,
        )
        configure_logging(settings.log_level)
        app = create_app(settings, inference_client=HutDrafter(), llm=llm)
        uvicorn.run(app, host=args.host, port=args.port, log_level="warning")


if __name__ == "__main__":
    main()
