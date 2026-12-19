"""A walled settlement's composition against the real model: a series, by hand, a few cents a sample (swall1).

    cd pipeline
    python tools/settlement_wall_series.py --key-env ../.env                       # one composition on flat ground
    python tools/settlement_wall_series.py --key-env ../.env --survey <survey.npz> # on a stored survey of the planner
    python tools/settlement_wall_series.py --key-env ../.env --samples 3 --arms said,unsaid --out <dir>

Model-facing text is behaviour (the agent repository's AGENTS.md, section 5): a
settlement with a wall of its own tells its composition that the wall is code's
(``settlement_wall.said``), and that sentence is measured here, not argued for.
The description is a village's whose owner asked for a wall round it and whose
agent still wrote the wall into the description, as the working model does in
some answers (the agent repository's ``src/build/swall1.series.ts``). The arms:

    said    the description with the sentence, as the service asks since swall1
    unsaid  the description alone, as a settlement was asked before the round

Per sample it prints whether the first answer was valid, the buildings, the
tokens and the time, and every building whose key or prompt names a wall, a
gate or a tower, for a reader to judge: a church tower is none of the wall's.
With ``--out`` each composition is written as the service stores one
(``<arm>-<n>.json``), to be replayed on its survey. Nothing else is written.

It reads the planner's own settings (``PIPELINE_PLANNER_LLM_*`` of ``--env``,
the pipeline's ``.env``) and prints no key. The key is that file's, else the
process's ``OPENAI_API_KEY`` or ``ANTHROPIC_API_KEY`` as for the service;
``--key-env`` takes those two from another dotenv (the agent repository's
``.env``, which is where ``npm run up`` has them from). Run it after changing
``settlement_wall.said``.
"""
from __future__ import annotations

import argparse
import os
import re
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from settlement_planner.composer import compose_settlement  # noqa: E402
from settlement_planner.program import ProgramError  # noqa: E402
from settlement_planner.service import settlement_wall  # noqa: E402
from settlement_planner.service.config import PlannerSettings  # noqa: E402
from settlement_planner.service.helpers import _default_llm  # noqa: E402
from settlement_planner.service.serializers import _program_json  # noqa: E402
from settlement_planner.service.terrain_io import decode_terrain  # noqa: E402
from settlement_planner.site import Terrain  # noqa: E402
from settlement_planner.town_wall import WallStyle  # noqa: E402

VILLAGE = (
    "A fishing village on the waterfront with exactly ten buildings: a massive oak-and-cobblestone town hall, a huge"
    " church whose nave is sized for about 100 people, a horse stable, a market hall, a fishers' guild, three lived-in"
    " cottages, a smokehouse, and a shore-side boathouse. Arrange them around a central market square and connect"
    " every plot with a continuous road. Enclose the entire village with a strong cobblestone wall and gates."
    " Practical coastal style with oak timber and cobblestone foundations, the town hall and church much larger than"
    " the homes. Use only these blocks: oak logs, oak planks, oak stairs, oak slabs, oak fences, oak doors, oak"
    " trapdoors, cobblestone, cobblestone stairs, cobblestone slabs, cobblestone walls, stone, dirt, sand, glass,"
    " torches."
)
STYLE = WallStyle(material="minecraft:cobblestone", height=5)
OF_A_WALL = re.compile(r"gate|rampart|palisade|battlement|watch ?tower|wall tower|(town|village|settlement|curtain|defensive|enclosing|perimeter) wall", re.I)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n", 1)[0])
    parser.add_argument("--env", default=".env", help="the planner's dotenv (PIPELINE_PLANNER_LLM_*)")
    parser.add_argument("--key-env", default="", help="a dotenv to take OPENAI_API_KEY and ANTHROPIC_API_KEY from")
    parser.add_argument("--survey", default="", help="a stored survey (.npz of the planner's blobs); flat ground without")
    parser.add_argument("--samples", type=int, default=1)
    parser.add_argument("--arms", default="said")
    parser.add_argument("--buildings", type=int, default=10)
    parser.add_argument("--out", default="", help="a directory for the compositions, as the service stores them")
    args = parser.parse_args()

    terrain = decode_terrain(Path(args.survey).read_bytes()) if args.survey else Terrain.flat((100, 100), origin=(0, 0))
    if args.key_env:
        from dotenv import dotenv_values

        keys = dotenv_values(args.key_env)
        for name in ("OPENAI_API_KEY", "ANTHROPIC_API_KEY"):
            if keys.get(name):
                os.environ[name] = str(keys[name])
    settings = PlannerSettings(_env_file=args.env)
    llm = _default_llm(settings)
    print(f"model: {settings.llm_provider}:{settings.llm_model}; ground {terrain.shape[0]} by {terrain.shape[1]}, water {terrain.water.mean():.2f}")
    failed = 0
    for arm in [a.strip() for a in args.arms.split(",") if a.strip()]:
        walled = arm == "said"
        ground = settlement_wall.reserved(terrain) if walled else terrain
        prompt = f"{VILLAGE}\n\n{settlement_wall.said(STYLE)}" if walled else VILLAGE
        for number in range(1, args.samples + 1):
            started = time.monotonic()
            try:
                composed = compose_settlement(llm, ground, prompt, max_plots=args.buildings, materials="survival", area_follows=True)
            except ProgramError as wrong:
                failed += 1
                print(f"\n{arm} {number}: FAILED after {time.monotonic() - started:.1f} s: {wrong}")
                continue
            plots = composed.program.plots
            print(
                f"\n{arm} {number}: {len(plots)} buildings in {len(composed.program.zones)} zones, {composed.program.density};"
                f" {'valid at the first answer' if not composed.repaired else 'REPAIRED: ' + composed.repair_reason[:160]};"
                f" {composed.input_tokens} tokens in, {composed.output_tokens} out, {time.monotonic() - started:.1f} s"
            )
            print(f"  buildings: {', '.join(p.key + ' ' + 'x'.join(map(str, p.size)) for p in plots)}")
            named = [p for p in plots if OF_A_WALL.search(p.key) or OF_A_WALL.search(p.prompt)]
            for plot in named:
                found = OF_A_WALL.search(plot.key) or OF_A_WALL.search(plot.prompt)
                at = max(0, found.start() - 90) if found and not OF_A_WALL.search(plot.key) else 0
                print(f"  of a wall, a gate or a tower: {plot.key}: ...{plot.prompt[at:at + 240]}")
            if not named:
                print("  of a wall, a gate or a tower: no building")
            if OF_A_WALL.search(composed.program.style):
                print(f"  the style names one: {composed.program.style[:240]}")
            if args.out:
                Path(args.out).mkdir(parents=True, exist_ok=True)
                (Path(args.out) / f"{arm}-{number}.json").write_text(_program_json(composed), encoding="utf-8")
    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(main())
