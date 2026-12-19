"""The town call against the real model: a series, by hand, a few cents (ct1).

    cd pipeline
    python tools/town_series.py --env .env            # three towns: the districts only
    python tools/town_series.py --env .env --district # and one district's composition (its largest)
    python tools/town_series.py --env .env --coast east   # the towns on ground with the sea in the east

Model-facing text is behaviour (the agent repository's AGENTS.md, section 5):
the town call's prompt and the description a district's composition is asked
with are both new, so both are measured here and not argued for. Per town it
prints whether the first answer was valid, the districts and their numbers
against what was asked, the tokens and the time; with ``--district`` the same
for one district's buildings on flat ground. Nothing is written anywhere.

It reads the planner's own settings (``PIPELINE_PLANNER_LLM_*``) and prints no
key. Run it after changing ``town.py``'s prompt or ``district_prompt``.
"""
from __future__ import annotations

import argparse
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from settlement_planner.composer import compose_settlement  # noqa: E402
from settlement_planner.program import ProgramError  # noqa: E402
from settlement_planner.service.config import PlannerSettings  # noqa: E402
from settlement_planner.service.helpers import _default_llm  # noqa: E402
from settlement_planner.site import Terrain  # noqa: E402
from settlement_planner.town import compose_town, district_prompt  # noqa: E402
from settlement_planner.town_layout import Slot, bounds, lay_out, side_for_count, side_for_sizes  # noqa: E402

TOWNS: list[tuple[str, int, str]] = [
    (
        "Saltmere",
        60,
        "A fishing town on a bay: a market by the quay, net lofts and warehouses along the water, a quarter of"
        " craftsmen behind them. Weathered spruce and cobblestone.",
    ),
    (
        "Hohenfurt",
        160,
        "A walled trading town at a river ford, about 160 buildings: a market square with the town hall and the"
        " church, a merchants' quarter, a craft quarter with smithies and tanneries downstream, a quarter of small"
        " houses for labourers, and farms with barns at the edge. Timber framing over stone footings, red brick"
        " chimneys.",
    ),
    (
        "Eisenhain",
        400,
        "A large mining city in the hills: an old town round the guild hall, quarters of miners' rows, smelters"
        " and foundries, a market for ore and tools, a quarter of wealthy mine owners with gardens, inns and"
        " stables for carters, and smallholdings at the outskirts. Dark stone, deepslate tiles, spruce beams.",
    ),
]


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n", 1)[0])
    parser.add_argument("--env", default=".env", help="the planner's dotenv (PIPELINE_PLANNER_LLM_*)")
    parser.add_argument("--district", action="store_true", help="also compose the second town's largest district")
    parser.add_argument("--district-plots", type=int, default=40)
    parser.add_argument(
        "--coast",
        choices=["north", "east", "south", "west"],
        default="",
        help="tell the town call the ground round its place: dry land, the sea on that side (the third there open water)",
    )
    args = parser.parse_args()
    ground = ""
    if args.coast:
        import numpy as np

        from settlement_planner.site_summary import SiteSummary
        from settlement_planner.town import ground_text

        side = 288
        water = np.zeros((side, side), dtype=bool)
        third = side // 3
        if args.coast == "east":
            water[side - third :, :] = True
        elif args.coast == "west":
            water[:third, :] = True
        elif args.coast == "north":
            water[:, :third] = True
        else:
            water[:, side - third :] = True
        surface = np.where(water, 50, 64).astype(np.int64)
        ground = ground_text(SiteSummary.of(Terrain(origin=(-side // 2, -side // 2), surface=surface, water=water, editable=np.ones((side, side), dtype=bool))))
        print(ground)

    settings = PlannerSettings(_env_file=args.env)
    llm = _default_llm(settings)
    print(f"model: {settings.llm_provider}:{settings.llm_model}, at most {settings.llm_max_tokens} tokens an answer")

    second = None
    for name, buildings, prompt in TOWNS:
        started = time.monotonic()
        try:
            composition = compose_town(llm, prompt, buildings=buildings, district_plots=args.district_plots, materials="survival", ground=ground)
        except ProgramError as failed:
            print(f"\n{name}: FAILED after {time.monotonic() - started:.1f} s: {failed}")
            continue
        program = composition.program
        slots = [Slot(d.key, side_for_count(d.buildings), d.near, d.side) for d in program.districts]
        notes = lay_out(slots, (0, 0))
        overlap = any(a.rect.overlaps(b.rect) for i, a in enumerate(slots) for b in slots[i + 1 :])
        area = bounds(slots)
        print(
            f"\n{name}: asked {buildings}, planned {program.buildings} in {len(program.districts)} districts;"
            f" {'valid at the first answer' if not composition.repaired else 'REPAIRED: ' + composition.repair_reason};"
            f" {composition.input_tokens} tokens in, {composition.output_tokens} out, {time.monotonic() - started:.1f} s"
        )
        print(f"  style: {program.style}")
        road = program.main_road
        print(f"  main road: {road.surface}, edge {road.edge or '-'}, width {road.width}, lamp {road.lamp or '-'}")
        for district in program.districts:
            where = f"{district.side} of {district.near}" if district.near else "the heart"
            print(f"  {district.key:<18} {district.buildings:>3}  {where:<22} {district.character[:110]}")
        print(f"  laid out on {area.w} by {area.d} blocks, overlap: {overlap}, notes: {notes or 'none'}")
        if args.coast:
            there = [d.key for d in program.districts if d.side == args.coast and d.near == program.districts[0].key]
            print(f"  on the {args.coast} side of the heart, where the sea is: {', '.join(there) or 'no district'}")
        if name == "Hohenfurt":
            second = (name, program)

    if args.district and second is not None:
        name, program = second
        district = max(program.districts, key=lambda d: d.buildings)
        side = side_for_count(district.buildings)
        terrain = Terrain.flat((side, side), origin=(0, 0))
        prompt = district_prompt(program, district.key, town_name=name, gates={"north": program.districts[0].title})
        started = time.monotonic()
        try:
            composed = compose_settlement(llm, terrain, prompt, max_plots=district.buildings, materials="survival", area_follows=True)
        except ProgramError as failed:
            print(f"\n{name}, district {district.key}: FAILED after {time.monotonic() - started:.1f} s: {failed}")
            return 1
        plots = composed.program.plots
        needed = side_for_sizes(p.size for p in plots)
        print(
            f"\n{name}, district {district.key}: asked {district.buildings}, planned {len(plots)} buildings in"
            f" {len(composed.program.zones)} zones; {'valid at the first answer' if not composed.repaired else 'REPAIRED: ' + composed.repair_reason};"
            f" {composed.input_tokens} tokens in, {composed.output_tokens} out"
            f" ({composed.output_tokens / max(1, len(plots)):.0f} a building), {time.monotonic() - started:.1f} s"
        )
        print(f"  first guess of its ground {side} by {side}; its buildings need {needed} by {needed}")
        print(f"  style: {composed.program.style}")
        for plot in plots[:6]:
            print(f"  {plot.key:<22} {'x'.join(map(str, plot.size)):<9} prio {plot.priority:>3}  {plot.prompt[:120]}")
        focal = max(plots, key=lambda p: p.priority)
        print(f"  focal: {focal.key} (priority {focal.priority}); with the town's style in its prompt: {'yes' if any(w in focal.prompt.lower() for w in program.style.lower().split()[:3]) else 'check by eye'}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
