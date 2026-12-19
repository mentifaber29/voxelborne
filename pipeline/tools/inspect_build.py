#!/usr/bin/env python3
"""Diff what a planner build actually wrote against the world it replaced.

The planner keeps two complete volumes for every build it placed, both covering
the same apply box: the `snapshot` the world API handed back from just before the
paste, and the `result` it pasted. Their difference *is* the build. Restricting
that difference to the ground **outside** the draft box answers the question
this tool exists for: did anything appear where only the deterministic terrain
stage was allowed to write?

Inside the draft box, differences are the building and expected. Outside it,
the only legitimate changes are terrain -- cut, fill, and vegetation cleanup.
A plank, a fence or a pane out there is a bug, and this prints it with the
world coordinate to fly to.

Usage:

    python tools/inspect_build.py --list
    python tools/inspect_build.py --list --plan plan_a1b2c3d4
    python tools/inspect_build.py --build bld_1234
    python tools/inspect_build.py --plot warehouse --dump out_dir

Without `--build` the newest applied build is used. `--dump` additionally
writes `snapshot.schem` and `result.schem` so they can be opened in Minecraft
or fed to the other tools here.

"""
from __future__ import annotations

import argparse
import json
import sqlite3
import sys
from collections import Counter
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO / "src"))

import numpy as np  # noqa: E402

from building_inference.schematic import read_sponge_schematic  # noqa: E402

MAX_BYTES = 512 * 1024 * 1024


# --------------------------------------------------------------------- store


def open_store(data_dir: Path) -> tuple[sqlite3.Connection, Path]:
    database = data_dir / "planner.sqlite3"
    blobs = data_dir / "blobs"
    if not database.is_file():
        raise SystemExit(
            f"no planner database at {database}\n"
            "Point --data-dir at PIPELINE_PLANNER_DATA_DIR (default: data/planner)."
        )
    connection = sqlite3.connect(f"file:{database}?mode=ro", uri=True)
    connection.row_factory = sqlite3.Row
    return connection, blobs


def builds(connection: sqlite3.Connection, *, plan: str | None, plot: str | None) -> list[sqlite3.Row]:
    sql = (
        "SELECT b.*, p.key AS plot_key, p.kind AS plot_kind FROM builds b"
        " JOIN plots p ON p.id = b.plot_id WHERE b.result_key IS NOT NULL"
    )
    parameters: list[str] = []
    if plan:
        sql += " AND b.plan_id = ?"
        parameters.append(plan)
    if plot:
        sql += " AND p.key = ?"
        parameters.append(plot)
    sql += " ORDER BY b.created_at DESC"
    return list(connection.execute(sql, parameters))


def box(raw: str | None):
    if not raw:
        return None
    low, high = json.loads(raw)
    return tuple(int(v) for v in low), tuple(int(v) for v in high)


# ------------------------------------------------------------------ volumes


def volume(payload: bytes) -> tuple[np.ndarray, list[str]]:
    """Decode a Sponge v2 schematic to an [x, y, z] array of palette indices."""
    parsed = read_sponge_schematic(payload, MAX_BYTES)
    # Sponge order is x fastest, then z, then y.
    indices = np.asarray(parsed.block_data, dtype=np.int32)
    indices = indices.reshape((parsed.height, parsed.length, parsed.width))
    return np.transpose(indices, (2, 0, 1)), list(parsed.palette)


def named(volume_array: np.ndarray, palette: list[str]) -> np.ndarray:
    """Palette indices -> block-state strings, so two volumes are comparable.

    Two schematics of the same box have unrelated palettes; comparing raw
    indices would report every block as changed.
    """
    lookup = np.array(palette, dtype=object)
    return lookup[volume_array]


def outside(shape: tuple[int, int, int], apply_box, draft_box) -> np.ndarray:
    """Mask of the apply box that is not inside the draft box."""
    mask = np.ones(shape, dtype=bool)
    if draft_box is None:
        return mask
    (low, high), (draft_low, draft_high) = apply_box, draft_box
    slices = tuple(
        slice(
            max(0, draft_low[axis] - low[axis]),
            min(shape[axis], draft_high[axis] - low[axis] + 1),
        )
        for axis in range(3)
    )
    mask[slices] = False
    return mask


# ------------------------------------------------------------------ reporting


#: Everything the deterministic terrain stage is allowed to place outside the
#: draft box. Anything else out there came from somewhere it should not have.
TERRAIN_WORDS = (
    "air", "dirt", "grass", "stone", "sand", "gravel", "clay", "water", "lava",
    "snow", "ice", "podzol", "mycelium", "mud", "moss", "deepslate", "andesite",
    "diorite", "granite", "tuff", "sandstone", "terracotta", "path", "farmland",
    "log", "leaves", "flower", "bush", "fern", "seagrass", "kelp", "sugar_cane",
    "bamboo", "vine", "mushroom", "sapling", "dead_bush", "lily_pad", "coral",
    "rooted", "hanging_roots", "azalea", "cactus", "wheat", "tall_",
)


#: Worked wood reads as "log" but is construction, not a tree. Without this the
#: filter waves through a hundred stripped-log columns as vegetation.
WORKED_WORDS = ("stripped_", "_planks", "_slab", "_stairs", "_fence", "_pane", "_door")


def looks_like_terrain(name: str) -> bool:
    base = name.split("[")[0].lower()
    if any(word in base for word in WORKED_WORDS):
        return False
    return any(word in base for word in TERRAIN_WORDS)


def report(before: np.ndarray, after: np.ndarray, mask: np.ndarray, origin, *, limit: int) -> int:
    changed = mask & (before != after)
    total = int(changed.sum())
    print(f"\n  changed outside the draft box: {total} blocks")
    if not total:
        print("  -> nothing was written out there. The build stayed in its box.")
        return 0

    pairs = Counter(
        (str(a), str(b)) for a, b in zip(before[changed].ravel(), after[changed].ravel())
    )
    suspicious = {
        pair: count for pair, count in pairs.items() if not looks_like_terrain(pair[1])
    }

    print(f"  distinct transitions: {len(pairs)}")
    print("\n  --- all transitions, most frequent first ---")
    for (was, now), count in pairs.most_common(limit):
        flag = "  " if looks_like_terrain(now) else "**"
        print(f"  {flag} {count:>7}x  {was:<44} -> {now}")

    if suspicious:
        print(
            f"\n  ** {sum(suspicious.values())} blocks are NOT terrain. "
            "Outside the draft box only cut, fill and vegetation cleanup are legitimate."
        )
        print("  --- one world coordinate per suspicious transition, to fly to ---")
        for (was, now), count in sorted(suspicious.items(), key=lambda i: -i[1])[:limit]:
            spot = np.argwhere(changed & (before == was) & (after == now))[0]
            world = tuple(int(origin[axis] + spot[axis]) for axis in range(3))
            print(f"     {count:>7}x  {now:<44} first at x={world[0]} y={world[1]} z={world[2]}")
    else:
        print("\n  Everything out there reads as terrain. No foreign blocks in the seam.")
    return sum(suspicious.values())


# ---------------------------------------------------------------------- main


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--data-dir", type=Path, default=REPO / "data" / "planner")
    parser.add_argument("--list", action="store_true", help="list applied builds and exit")
    parser.add_argument("--build", help="build id; default is the newest match")
    parser.add_argument("--plan", help="restrict to one plan")
    parser.add_argument("--plot", help="restrict to one plot key, e.g. warehouse")
    parser.add_argument("--limit", type=int, default=25, help="transitions to print")
    parser.add_argument("--dump", type=Path, help="also write the volumes as .schem here")
    arguments = parser.parse_args()

    connection, blobs = open_store(arguments.data_dir)
    rows = builds(connection, plan=arguments.plan, plot=arguments.plot)
    if arguments.build:
        rows = [row for row in rows if row["id"] == arguments.build]
    if not rows:
        raise SystemExit("no applied build matches. Try --list.")

    if arguments.list:
        width = max([20] + [len(row["plot_key"]) + 2 for row in rows])
        print(f"{'build':<24}{'plot':<{width}}{'kind':<10}{'stage':<10}{'snapshot':<10}created")
        for row in rows:
            has = "yes" if row["snapshot_key"] else "-"
            print(
                f"{row['id']:<24}{row['plot_key']:<{width}}{row['plot_kind']:<10}"
                f"{row['stage']:<10}{has:<10}{row['created_at']}"
            )
        return 0

    row = rows[0]
    apply_box, draft_box = box(row["apply_box"]), box(row["draft_box"])
    print(f"build      {row['id']}  ({row['plot_key']}, {row['plot_kind']}, {row['stage']})")
    print(f"job        {row['job_id']}")
    print(f"apply box  {apply_box}")
    print(f"draft box  {draft_box}")
    if not row["snapshot_key"]:
        raise SystemExit(
            "this build has no snapshot, so there is nothing to diff against.\n"
            "Only an applied build stores the world it replaced."
        )

    result_bytes = (blobs / row["result_key"]).read_bytes()
    snapshot_bytes = (blobs / row["snapshot_key"]).read_bytes()
    result, result_palette = volume(result_bytes)
    snapshot, snapshot_palette = volume(snapshot_bytes)
    if result.shape != snapshot.shape:
        raise SystemExit(
            f"result is {result.shape} and snapshot is {snapshot.shape}. They must cover the "
            "same apply box -- a mismatch here is already the bug."
        )
    expected = tuple(apply_box[1][axis] - apply_box[0][axis] + 1 for axis in range(3))
    if result.shape != expected:
        print(f"\n  !! the volumes are {result.shape} but the recorded apply box is {expected}")
        print("     A size mismatch means the diff below is offset. Investigate that first.")

    if arguments.dump:
        arguments.dump.mkdir(parents=True, exist_ok=True)
        (arguments.dump / "snapshot.schem").write_bytes(snapshot_bytes)
        (arguments.dump / "result.schem").write_bytes(result_bytes)
        print(f"\n  wrote snapshot.schem and result.schem to {arguments.dump}")

    suspicious = report(
        named(snapshot, snapshot_palette),
        named(result, result_palette),
        outside(result.shape, apply_box, draft_box),
        apply_box[0],
        limit=arguments.limit,
    )
    return 1 if suspicious else 0


if __name__ == "__main__":
    raise SystemExit(main())
