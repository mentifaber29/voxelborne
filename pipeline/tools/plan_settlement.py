#!/usr/bin/env python3
"""Survey real terrain, plan a settlement on it, and look at the result.

It exercises the whole deterministic half of city planning against actual
world data and gives you something to look at before a single block is
generated.

Three ways to get terrain, in increasing order of realism:

    # 1. Synthetic -- no Minecraft at all, for iterating on the layout rules
    python tools/plan_settlement.py --flat 96x96 --plots village

    # 2. Live from a world API (npm run world-api, or an agent's)
    python tools/plan_settlement.py --world 127.0.0.1:8767 \
        --at -240 512 --size 128x128 --plots village --save-survey site.json

    # 3. Replay a saved survey -- same terrain, fast iteration, no server
    python tools/plan_settlement.py --survey site.json --plots village

And two ways to decide *what* gets built. `--plots` is the hardcoded village.
`--compose` is the abstract planning stage: one LLM call turns a settlement
prompt into zones, buildings and relations, and the same deterministic solver
resolves them against the same heightmap.

    python tools/plan_settlement.py --survey site.json \
        --compose "a fishing village, about 20 buildings, market in the
                   middle, warehouses by the water" --program program.json

**`--compose` costs money**, against OPENAI_API_KEY. Measured on a 128x128
site: ~2.2k prompt and ~3.2k of emitted program for twenty buildings; billed
output runs higher on a reasoning model, so budget around 10k. It generates
nothing -- the output is a layout, and the buildings are still only a plan.
Everything else in this tool is free.

Outputs:

    stdout                an ASCII map and per-plot coordinates
    --plan plan.json      the placements, for whatever submits them later
    --schem markers.schem one coloured slab per plot at its real ground height

The marker schematic is the point of this tool. Paste it with WorldEdit at the
printed coordinate and you are standing in the layout: you can see whether the
market really is on flat ground, whether the houses cleared the river, and
whether the road tree makes sense -- all before spending a single LLM token.
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "src"))

import numpy as np

from settlement_planner import Occupancy, PlotRequest, Terrain, place_plots, road_graph
from settlement_planner.site import UNKNOWN_SURFACE

# Marker blocks, chosen so the layout reads at a glance from above and needs no
# vocabulary: these are written straight into the schematic palette.
MARKER_BLOCKS = [
    "minecraft:red_concrete",
    "minecraft:orange_concrete",
    "minecraft:yellow_concrete",
    "minecraft:lime_concrete",
    "minecraft:light_blue_concrete",
    "minecraft:purple_concrete",
    "minecraft:magenta_concrete",
    "minecraft:white_concrete",
]
DATA_VERSION = 3465


def village_plots() -> list[PlotRequest]:
    """A small settlement: the first milestone's shape."""
    return [
        PlotRequest(key="market", size=(14, 6, 14), priority=10, clearance=4, labels=("market",)),
        PlotRequest(key="hall", size=(12, 10, 10), priority=8, clearance=3, labels=("hall",)),
        PlotRequest(key="smithy", size=(9, 7, 9), priority=5, clearance=3, labels=("smithy",)),
        PlotRequest(key="inn", size=(11, 9, 9), priority=5, clearance=3, labels=("inn",)),
        *[
            PlotRequest(key=f"house-{index}", size=(8, 6, 7), priority=1, clearance=3,
                        labels=("house",))
            for index in range(6)
        ],
    ]


PLOT_SETS = {"village": village_plots}


def anchored(plots: list[PlotRequest], centre: tuple[int, int]) -> list[PlotRequest]:
    """Point every unanchored plot at the settlement centre.

    Without an anchor the solver settles things toward the middle of the
    surveyed region, which is fine for a synthetic square and wrong the moment
    the region is a river valley.
    """
    from dataclasses import replace

    return [plot if plot.anchor else replace(plot, anchor=centre) for plot in plots]


# --------------------------------------------------------------------- input


def load_survey(path: Path) -> Terrain:
    payload = json.loads(path.read_text(encoding="utf-8"))
    surface = np.asarray(payload["surface"], dtype=np.int64)
    sentinel = int(payload.get("unknownSurface", UNKNOWN_SURFACE))
    if sentinel != UNKNOWN_SURFACE:
        surface = np.where(surface == sentinel, UNKNOWN_SURFACE, surface)
    return Terrain(
        origin=(int(payload["origin"][0]), int(payload["origin"][1])),
        surface=surface,
        water=np.asarray(payload["water"], dtype=bool),
    )


def survey_world(address: str, origin, size, *, token: str | None, dimension: str | None):
    from settlement_planner.world_client import HttpWorldTransport, WorldClient

    base = address if address.startswith("http") else f"http://{address}"
    transport = HttpWorldTransport(base, token=token)
    raw = transport.get(
        "/world/terrain",
        {
            "x": int(origin[0]),
            "z": int(origin[1]),
            "sizeX": int(size[0]),
            "sizeZ": int(size[1]),
            **({"dimension": dimension} if dimension else {}),
        },
    )
    return WorldClient(transport).terrain(origin, size, dimension=dimension), raw


# -------------------------------------------------------------------- output


def describe_terrain(terrain: Terrain) -> str:
    known = terrain.known
    if not known.any():
        return "  no known columns -- the region is not loaded; fly through it once"
    heights = terrain.surface[known]
    lines = [
        f"  region      origin={terrain.origin} size={terrain.shape}",
        f"  known       {known.mean():.0%} of columns ({int((~known).sum())} unloaded)",
        f"  height      {int(heights.min())}..{int(heights.max())} (median {int(np.median(heights))})",
        f"  water       {terrain.water.mean():.0%} of columns",
        f"  slope       max {int(terrain.slope().max())} blocks between neighbours",
    ]
    return "\n".join(lines)


def ascii_map(terrain: Terrain, placements, *, width: int = 96) -> str:
    """One character per column, downsampled to fit a terminal."""
    step = max(1, max(terrain.shape) // width)
    # Size the raster from the actual downsampled slice; deriving it from
    # shape // step is one too many whenever the step does not divide evenly.
    sampled_water = np.asarray(terrain.water[::step, ::step], dtype=bool)
    grid = np.full(sampled_water.shape, ".", dtype="<U1")
    grid[sampled_water] = "~"
    grid[~np.asarray(terrain.known[::step, ::step], dtype=bool)] = "?"
    for index, placement in enumerate(placements):
        symbol = MARKER_SYMBOLS[index % len(MARKER_SYMBOLS)]
        low_x, low_z = terrain.to_grid((placement.origin[0], placement.origin[2]))
        for x in range(low_x, low_x + placement.size[0]):
            for z in range(low_z, low_z + placement.size[2]):
                cell_x, cell_z = x // step, z // step
                if 0 <= cell_x < grid.shape[0] and 0 <= cell_z < grid.shape[1]:
                    grid[cell_x, cell_z] = symbol
    # Printed with z down the page and x across, i.e. a map seen from above.
    rows = ["    " + "".join(grid[x, z] for x in range(grid.shape[0])) for z in range(grid.shape[1])]
    return "\n".join(rows)


MARKER_SYMBOLS = "MHSIabcdefghijklmnop"


def marker_schematic(terrain: Terrain, placements) -> tuple[bytes, tuple[int, int, int]]:
    """One coloured slab per plot at its real ground height.

    Paste this and you are standing in the layout. The height span is the
    terrain's own, so a settlement on a slope shows up as one -- which is the
    thing a flat ASCII map cannot tell you.
    """
    from building_inference.schematic import write_sponge_schematic

    if not placements:
        raise SystemExit("nothing placed, so there is nothing to mark")
    low_x = min(p.origin[0] for p in placements)
    low_z = min(p.origin[2] for p in placements)
    low_y = min(p.origin[1] for p in placements)
    high_x = max(p.origin[0] + p.size[0] for p in placements)
    high_z = max(p.origin[2] + p.size[2] for p in placements)
    high_y = max(p.origin[1] for p in placements) + 1

    width, height, length = high_x - low_x, max(1, high_y - low_y), high_z - low_z
    palette = ["minecraft:air", *MARKER_BLOCKS]
    data = [0] * (width * height * length)
    for index, placement in enumerate(placements):
        block = 1 + index % len(MARKER_BLOCKS)
        y = placement.origin[1] - low_y
        for x in range(placement.origin[0] - low_x, placement.origin[0] - low_x + placement.size[0]):
            for z in range(placement.origin[2] - low_z, placement.origin[2] - low_z + placement.size[2]):
                # Sponge order is x fastest, then z, then y.
                data[y * length * width + z * width + x] = block
    return (
        write_sponge_schematic(width, height, length, DATA_VERSION, palette, data),
        (low_x, low_y, low_z),
    )


# ------------------------------------------------------------------- compose


def compose(terrain, args):
    """The abstract planning stage, against a real provider. Costs money.

    Printed loudly before the call rather than after it: everything else this
    tool does is free, and a flag that quietly starts spending would be a bad
    surprise in a script that mostly does not.
    """
    import os

    from settlement_planner.composer import compose_settlement
    from settlement_planner.llm import OpenAiLlm
    from settlement_planner.site_summary import SiteSummary
    from settlement_planner.zoning import resolve_program

    key = os.environ.get("OPENAI_API_KEY", "").strip()
    if not key:
        raise SystemExit("--compose needs OPENAI_API_KEY in the environment")

    summary = SiteSummary.of(terrain)
    print(f"\n{summary.text()}")
    print(
        f"\n[LLM ] calling {args.compose_model} for up to {args.compose_max_plots}"
        " buildings -- this costs roughly 10k tokens"
    )
    composition = compose_settlement(
        OpenAiLlm(api_key=key, model=args.compose_model),
        terrain,
        args.compose,
        max_plots=args.compose_max_plots,
    )
    program = composition.program
    print(
        f"[LLM ] {composition.input_tokens} in + {composition.output_tokens} out"
        f" = {composition.total_tokens} tokens"
        f"{', one repair retry' if composition.repaired else ''}"
    )
    if composition.repaired:
        print(f"       repaired: {composition.repair_reason}")
    if program.style:
        print(f"[STYLE] {program.style}")

    result = resolve_program(terrain, program)
    for zone in program.zones:
        anchor = result.zones[zone.id].anchor
        where = f"{zone.feature}" + (f", {zone.sector}" if zone.sector else "")
        if zone.near:
            where += f", {zone.distance} to {zone.near}"
        print(f"[ZONE] {zone.id:<14} {where:<34} -> {anchor}")
    for note in result.notes:
        print(f"[NOTE] {note}")

    if args.program:
        # The cost goes into the file, not only onto the terminal. What a
        # composition spent is the one number you cannot re-derive from the
        # artifact afterwards, and re-running to find it out pays for it twice.
        args.program.write_text(
            json.dumps(
                {
                    "model": composition.model,
                    "prompt": args.compose,
                    "tokens": {
                        "input": composition.input_tokens,
                        "output": composition.output_tokens,
                        "total": composition.total_tokens,
                    },
                    "attempts": composition.attempts,
                    "repaired": composition.repaired,
                    "repairReason": composition.repair_reason,
                    "program": composition.raw,
                },
                indent=2,
            ),
            encoding="utf-8",
        )
        print(f"[OUT ] program -> {args.program}")
    return result


# ----------------------------------------------------------------------- cli


def parse_size(text: str) -> tuple[int, int]:
    parts = text.lower().split("x")
    if len(parts) != 2:
        raise argparse.ArgumentTypeError(f"expected WIDTHxDEPTH, got {text!r}")
    return (int(parts[0]), int(parts[1]))


def main() -> int:
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument("--flat", type=parse_size, help="synthetic flat terrain, e.g. 96x96")
    source.add_argument("--world", help="live survey from a world API, e.g. 127.0.0.1:8767")
    source.add_argument("--survey", type=Path, help="replay a saved survey JSON")
    parser.add_argument("--at", type=int, nargs=2, metavar=("X", "Z"), default=(0, 0),
                        help="world minimum corner for --world")
    parser.add_argument("--size", type=parse_size, default=(128, 128), help="survey size for --world")
    parser.add_argument("--dimension", help="e.g. minecraft:the_nether")
    parser.add_argument("--token", help="bearer token when the world API requires one")
    parser.add_argument("--plots", default="village", choices=sorted(PLOT_SETS))
    parser.add_argument("--compose", metavar="PROMPT",
                        help="plan the settlement with one LLM call instead of --plots. "
                             "COSTS MONEY (~5-11k tokens against OPENAI_API_KEY)")
    parser.add_argument("--compose-model", default="gpt-5.6-sol")
    parser.add_argument("--compose-max-plots", type=int, default=24)
    parser.add_argument("--program", type=Path,
                        help="write the composed settlement program as JSON")
    parser.add_argument("--max-relief", type=int, default=None,
                        help="hard refusal above this relief; off by default, because the "
                             "draft is told about the slope and the voxel model blends it")
    parser.add_argument("--flatness-pull", type=float, default=2.0,
                        help="blocks of drift accepted per weighted earthwork block per footprint column")
    parser.add_argument("--save-survey", type=Path, help="write the raw survey for later replay")
    parser.add_argument("--plan", type=Path, help="write the placements as JSON")
    parser.add_argument("--schem", type=Path, help="write a marker schematic")
    args = parser.parse_args()

    if args.flat:
        terrain = Terrain.flat(args.flat, height=64)
        print(f"[INFO] synthetic flat terrain {args.flat[0]}x{args.flat[1]}")
    elif args.survey:
        terrain = load_survey(args.survey)
        print(f"[INFO] replayed survey from {args.survey}")
    else:
        terrain, raw = survey_world(
            args.world, tuple(args.at), args.size, token=args.token, dimension=args.dimension
        )
        print(f"[INFO] surveyed {args.size[0]}x{args.size[1]} at {tuple(args.at)} via {args.world}")
        if args.save_survey:
            args.save_survey.write_text(json.dumps(raw), encoding="utf-8")
            print(f"    wrote {args.save_survey}")

    print(describe_terrain(terrain))
    if not terrain.known.any():
        return 1

    if args.compose:
        result = compose(terrain, args)
    else:
        centre_cell = (terrain.shape[0] // 2, terrain.shape[1] // 2)
        plots = anchored(PLOT_SETS[args.plots](), terrain.to_world(centre_cell))
        from dataclasses import replace

        plots = [
            replace(plot, max_relief=args.max_relief, flatness_pull=args.flatness_pull)
            for plot in plots
        ]
        result = place_plots(terrain, plots, occupancy=Occupancy.empty(terrain.shape))

    print(f"\n[PLAN] {result.summary()}")
    for placement in result.placements:
        fit = placement.fit
        site = (
            f"{fit.descriptor}, plane {fit.ground}, earthwork {fit.earthwork_per_block:.2f}/block"
            if fit
            else ""
        )
        if fit and fit.water_fraction:
            site += f", {fit.water_fraction:.0%} water"
        print(
            f"    {placement.key:10s} origin={placement.origin} size={placement.size} "
            f"ground={placement.ground}  [{site}]"
        )
    for rejection in result.rejected:
        print(f"    {rejection.key:10s} REJECTED: {rejection.reason}")

    edges = road_graph(result.placements)
    if edges:
        print("\n[ROADS] " + "  ".join(f"{a}~{b}" for a, b in edges))

    print("\n[MAP] . ground  ~ water  ? unloaded   " + "  ".join(
        f"{MARKER_SYMBOLS[i % len(MARKER_SYMBOLS)]}={p.key}"
        for i, p in enumerate(result.placements)
    ))
    print(ascii_map(terrain, result.placements))

    if args.plan:
        args.plan.write_text(
            json.dumps(
                {
                    "origin": list(terrain.origin),
                    "size": list(terrain.shape),
                    "placements": [
                        {
                            "key": p.key,
                            "origin": list(p.origin),
                            "size": list(p.size),
                            "ground": p.ground,
                            "labels": list(p.labels),
                            # What the build has to be designed around. The
                            # draft stage turns this into prompt context.
                            "fit": {
                                "relief": p.fit.relief,
                                "lowest": p.fit.lowest,
                                "waterFraction": round(p.fit.water_fraction, 3),
                                "cutVolume": p.fit.cut_volume,
                                "fillVolume": p.fit.fill_volume,
                                "earthworkPerBlock": round(p.fit.earthwork_per_block, 4),
                                "maxCutDepth": p.fit.max_cut_depth,
                                "maxFillDepth": p.fit.max_fill_depth,
                                "descriptor": p.fit.descriptor,
                            } if p.fit else None,
                        }
                        for p in result.placements
                    ],
                    "roads": [list(edge) for edge in edges],
                    "rejected": [{"key": r.key, "reason": r.reason} for r in result.rejected],
                },
                indent=2,
            ),
            encoding="utf-8",
        )
        print(f"\n[OUT] plan -> {args.plan}")

    if args.schem:
        payload, corner = marker_schematic(terrain, result.placements)
        args.schem.write_bytes(payload)
        print(f"[OUT] markers -> {args.schem}")
        print(f"      paste with WorldEdit at {corner}:  //schem load {args.schem.stem}  then  //paste -o")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
