#!/usr/bin/env python3
"""Can the buildings the inference service drafted be walked? Counted on its stored results.

The service keeps no draft: a job's row has its manifest and a `result.schem`, the finished
target. So this reads the draft box back out of every result and asks of it what a player would:

* **flights** (round ct25): every interior flight of stair blocks, and whether one gets onto
  it, up it and off it (`draft/walkability.py`: two free cells to stand in, three to step up
  from). With `--replay` each flight is read back as the `staircase` op that drew it and
  finished again by the interpreter of this checkout, and counted once more: what the code
  would have built from the same draft. To compare two revisions, run it from both checkouts.

* **flights of full blocks** (round ct26): the same run of steps drawn in a full block, one up
  and one on, with air under each (a `staircase` op whose role named a plain material). With
  `--replay` these are read back as that op too, and come out as stairs where the game has
  the material's stairs. Steps with a fill under them (a `terrace`, stacked boxes) are counted
  apart and left alone: nothing tells them from a stepped plinth.

* **rooms** (round ct27, `--rooms`): the building flooded from its entrance and from the street,
  and what is left sorted into rooms nobody can enter and what is none (a roof void, a cavity,
  a ledge, the roof's top). Counted as built, with the flights finished (`--replay`), and once
  more after `open_rooms` has cut the doorways it finds a plain place for.

* **ceiling lights** (round ct38, always): hanging lanterns, and how many of them hang in a
  diagonal run of three or more (lantern beside lantern, one over and one along). A level whose
  lanterns all lie on lines `x + z = c (mod spacing)` is read back as the `attach` op that hung
  them, and hung again by this checkout's rule; counted once more.

It opens the store read-only and writes nothing. Point it at a copy while a run is live.

    python tools/walk_audit.py --data-dir data --since 2026-12-01T15 --replay --rooms -v
"""
from __future__ import annotations

import argparse
import json
import sqlite3
import sys
from collections import Counter
from pathlib import Path
from types import SimpleNamespace

REPO = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO / "src"))

import numpy as np  # noqa: E402

from building_inference.draft import interpreter  # noqa: E402
from building_inference.draft.block_rules import is_full_block  # noqa: E402
from building_inference.draft.block_states import parse_block_state  # noqa: E402
from building_inference.draft.walkability import (  # noqa: E402
    classify,
    low_rooms,
    open_rooms,
    reach,
    steps,
    unreached_spaces,
)
from building_inference.schematic import read_sponge_schematic  # noqa: E402

MAX_BYTES = 512 * 1024 * 1024
OFFSET = {"north": (0, -1), "south": (0, 1), "west": (-1, 0), "east": (1, 0)}
DIRECTION = {"north": "-z", "south": "+z", "west": "-x", "east": "+x"}

# --------------------------------------------------------------------- store


def stored_results(data_dir: Path, since: str | None, until: str | None):
    """Every succeeded job whose result is still there, oldest first: its draft box as blocks and states."""
    database = data_dir / "pipeline.sqlite3"
    if not database.is_file():
        raise SystemExit(f"no inference database at {database}; point --data-dir at PIPELINE_DATA_DIR")
    connection = sqlite3.connect(f"file:{database}?mode=ro", uri=True)
    rows = connection.execute(
        "select id, manifest_json, created_at from jobs where status = 'succeeded' order by created_at"
    ).fetchall()
    for job, manifest_json, created in rows:
        if (since and created < since) or (until and created >= until):
            continue
        path = data_dir / "blobs" / "jobs" / job / "result.schem"
        if not path.is_file():
            continue
        manifest = json.loads(manifest_json)
        region = manifest["target"].get("draft_region")
        if not region:
            continue
        schematic = read_sponge_schematic(path.read_bytes(), MAX_BYTES)
        ids = np.asarray(schematic.block_data, dtype=np.int32).reshape(
            schematic.height, schematic.length, schematic.width
        ).transpose(2, 0, 1)
        parsed = [parse_block_state(str(entry)) for entry in schematic.palette]
        block_table = np.asarray([item[0] for item in parsed], dtype=object)
        state_table = np.empty(len(parsed), dtype=object)
        state_table[:] = [tuple(item[1]) for item in parsed]
        box = tuple(slice(region["offset"][axis], region["offset"][axis] + region["size"][axis]) for axis in range(3))
        entrance = region.get("entrance")
        yield SimpleNamespace(
            job=job,
            created=created,
            prompt=manifest["generation"]["prompt"].split("\n")[0],
            grade_y=region.get("grade_y"),
            entrance=(entrance["side"], entrance["offset"]) if entrance else None,
            blocks=block_table[ids][box],
            states=state_table[ids][box],
        )


# ------------------------------------------------------------------- flights


def _side_by_side(groups: dict[tuple, list[list[tuple[int, int, int]]]]):
    """Lanes that begin on one row and stand side by side as one flight; more than three are a roof's row."""
    found = []
    for (facing, *_), lanes in groups.items():
        across = (lambda lane: lane[0][2]) if OFFSET[facing][0] else (lambda lane: lane[0][0])
        lanes.sort(key=across)
        run = [lanes[0]]
        for lane in lanes[1:] + [None]:
            if lane is not None and across(lane) == across(run[-1]) + 1:
                run.append(lane)
                continue
            if len(run) <= 3:
                found.append((facing, run))
            run = [lane] if lane is not None else []
    return found


def full_block_flights(blocks: np.ndarray, states: np.ndarray):
    """Steps of full blocks: ``(facing, [lane, ...], treads_only)``, as :func:`flights` reads stair blocks.

    A step is a full block with two free cells over it and two free cells in front of it at its
    own level (so a floor is none); three of them or more, each one up and one on. ``treads_only``:
    under every step but the first there is air, as a `staircase` op draws them.
    """
    size_x, size_y, size_z = blocks.shape
    cells = classify(blocks, states)
    full = np.zeros(blocks.shape, dtype=bool)
    for position in np.ndindex(blocks.shape):
        full[position] = is_full_block(str(blocks[position]), tuple(states[position] or ()))
    groups: dict[tuple, list[list[tuple[int, int, int]]]] = {}
    for facing, (dx, dz) in OFFSET.items():

        def step(x, y, z):
            front_x, front_z = x - dx, z - dz
            return (
                0 <= x < size_x and 0 <= y < size_y - 2 and 0 <= z < size_z
                and 0 <= front_x < size_x and 0 <= front_z < size_z
                and full[x, y, z] and cells.free[x, y + 1, z] and cells.free[x, y + 2, z]
                and cells.free[front_x, y, front_z] and cells.free[front_x, y + 1, front_z]
            )

        for y in range(size_y):
            for z in range(size_z):
                for x in range(size_x):
                    if not step(x, y, z) or step(x - dx, y - 1, z - dz):
                        continue
                    lane = []
                    cx, cy, cz = x, y, z
                    while step(cx, cy, cz):
                        lane.append((cx, cy, cz))
                        cx, cy, cz = cx + dx, cy + 1, cz + dz
                    top_x, top_y, top_z = lane[-1]
                    roofed = any(top_y + k < size_y and not cells.free[top_x, top_y + k, top_z] for k in range(1, 9))
                    if len(lane) >= 3 and roofed:
                        groups.setdefault((facing, x if dx else z, y, len(lane)), []).append(lane)
    return [
        (facing, lanes, all(cells.free[x, y - 1, z] for lane in lanes for x, y, z in lane[1:]))
        for facing, lanes in _side_by_side(groups)
    ]


def flights(blocks: np.ndarray, states: np.ndarray):
    """Interior flights of stair blocks: ``(facing, [lane, ...])``, a lane the treads from the lowest up.

    A flight is three treads or more, each one up and one on from the last, with the building
    over its top (a roof's stairs have the sky); lanes side by side are one flight, and more
    than three of them are a roof's row.
    """
    size_x, size_y, size_z = blocks.shape
    cells = classify(blocks, states)

    def state(x, y, z):
        return dict(item.split("=", 1) for item in (states[x, y, z] or ()))

    def tread(x, y, z, facing=None):
        if not (0 <= x < size_x and 0 <= y < size_y and 0 <= z < size_z) or not str(blocks[x, y, z]).endswith("_stairs"):
            return False
        held = state(x, y, z)
        return held.get("half") != "top" and "facing" in held and (facing is None or held["facing"] == facing)

    seen: set[tuple[int, int, int]] = set()
    groups: dict[tuple, list[list[tuple[int, int, int]]]] = {}
    for y in range(size_y):
        for z in range(size_z):
            for x in range(size_x):
                if not tread(x, y, z) or (x, y, z) in seen:
                    continue
                facing = state(x, y, z)["facing"]
                dx, dz = OFFSET[facing]
                if tread(x - dx, y - 1, z - dz, facing):
                    continue
                lane = []
                cx, cy, cz = x, y, z
                while tread(cx, cy, cz, facing):
                    lane.append((cx, cy, cz))
                    seen.add((cx, cy, cz))
                    cx, cy, cz = cx + dx, cy + 1, cz + dz
                top_x, top_y, top_z = lane[-1]
                roofed = any(top_y + k < size_y and not cells.free[top_x, top_y + k, top_z] for k in range(1, 9))
                if len(lane) >= 3 and roofed:
                    groups.setdefault((facing, x if dx else z, y, len(lane)), []).append(lane)
    return _side_by_side(groups)


def stairs_in_the_floor(blocks: np.ndarray, flight) -> int:
    """Rows of stair blocks beyond a flight's top tread, at its level: a landing drawn as stairs (ct28)."""
    facing, lanes = flight
    dx, dz = OFFSET[facing]
    most = 0
    for lane in lanes:
        x, y, z = lane[-1]
        rows = 0
        while True:
            x, z = x + dx, z + dz
            if not (0 <= x < blocks.shape[0] and 0 <= z < blocks.shape[2]) or not str(blocks[x, y, z]).endswith("_stairs"):
                break
            rows += 1
        most = max(most, rows)
    return most


def verdict(blocks: np.ndarray, states: np.ndarray, flight) -> str:
    """``ok``, or the part of the flight a player cannot do: ``foot``, ``climb``, ``top``."""
    _, lanes = flight
    cells = classify(blocks, states)
    standing = cells.standing()
    on = [[(x, y + 1, z) for x, y, z in lane] for lane in lanes]
    members = {cell for lane in on for cell in lane}

    def stands(cell) -> bool:
        return all(0 <= cell[axis] < blocks.shape[axis] for axis in range(3)) and bool(standing[cell])

    # Onto the first tread, or the second (a first one sunk in a thicker floor), from outside the flight.
    entered = {
        cell
        for lane in on
        for cell in lane[:2]
        if stands(cell) and any(other not in members and other[1] <= cell[1] for other in steps(cells, standing, cell))
    }
    if not entered:
        return "foot"
    reached, todo = set(entered), list(entered)
    while todo:
        for other in steps(cells, standing, todo.pop()):
            if other in members and other not in reached:
                reached.add(other)
                todo.append(other)
    tops = [lane[-1] for lane in on if lane[-1] in reached]
    if not tops:
        return "climb"
    # Off the flight onto a floor: six standing cells beyond its treads, not a landing in a shaft.
    beyond: set = set()
    todo = [other for top in tops for other in steps(cells, standing, top) if other not in members and other[1] >= top[1]]
    while todo and len(beyond) < 6:
        cell = todo.pop()
        if cell in beyond or cell in members:
            continue
        beyond.add(cell)
        todo += [other for other in steps(cells, standing, cell) if other[1] >= tops[0][1]]
    return "ok" if len(beyond) >= 6 else "top"


def replay(blocks: np.ndarray, states: np.ndarray, grade_y: int | None):
    """The result with every flight finished again by this checkout's interpreter: ``(blocks, states, faults, notes)``."""
    names = sorted({str(name) for name in blocks.ravel()})
    roles = {f"r{index}": name for index, name in enumerate(names) if name != "minecraft:air"}
    role_of = {name: role for role, name in roles.items()} | {"minecraft:air": "air"}
    palette = interpreter._CellPalette(SimpleNamespace(palette_roles=roles))
    volume = interpreter._WriteTrackedVolume.empty(blocks.shape)
    raw = np.asarray(volume)
    for position in np.ndindex(blocks.shape):
        raw[position] = palette.cell(role_of[str(blocks[position])], states=tuple(states[position] or ()))
    # A result is the draft laid into the world: every cell is what stands there, none is "left as it is".
    volume._written[...] = True
    ops = []
    plain = [(facing, lanes) for facing, lanes, treads_only in full_block_flights(blocks, states) if treads_only]
    for facing, lanes in flights(blocks, states) + plain:
        treads = [cell for lane in lanes for cell in lane]
        # The stair blocks lying in the floor beyond the top tread were the op's landing rows.
        dx, dz = OFFSET[facing]
        for row in range(1, stairs_in_the_floor(blocks, (facing, lanes)) + 1):
            treads += [(lane[-1][0] + row * dx, lane[-1][1], lane[-1][2] + row * dz) for lane in lanes]
        low = tuple(min(cell[axis] for cell in treads) for axis in range(3))
        high = tuple(max(cell[axis] for cell in treads) for axis in range(3))
        ops.append(
            {
                "type": "staircase",
                "min": (low[0], low[1] - 1, low[2]),
                "max": high,
                "block": role_of[str(blocks[lanes[0][0]])],
                "direction": DIRECTION[facing],
                "headroom": 3,
            }
        )
    faults, notes = interpreter._finish_staircases(volume, ops, palette, grade_y)
    block_table, state_table = palette.tables()
    return block_table[np.asarray(volume)], state_table[np.asarray(volume)], faults, notes


# --------------------------------------------------------------------- rooms


def spaces(result, blocks: np.ndarray, states: np.ndarray):
    """What nobody reaches in a building entered at its entrance and from the street."""
    cells = classify(blocks, states)
    standing, reached = reach(cells, result.grade_y, result.entrance)
    return unreached_spaces(cells, standing, reached, blocks)


def storeys_too_low(result, blocks: np.ndarray, states: np.ndarray):
    """The storeys one cell high that somebody meant to be entered (round ct29)."""
    cells = classify(blocks, states)
    standing, reached = reach(cells, result.grade_y, result.entrance)
    return low_rooms(cells, standing, reached, blocks, result.grade_y)


# -------------------------------------------------------------------- lights


def hanging_lanterns(blocks: np.ndarray, states: np.ndarray) -> list[tuple[int, int, int]]:
    return [
        (int(x), int(y), int(z))
        for x, y, z in zip(*np.nonzero(np.vectorize(lambda name: str(name).endswith("lantern"))(blocks)))
        if "hanging=true" in tuple(states[x, y, z] or ())
    ]


def _runs(lights) -> list[tuple[int, list[tuple[int, int, int]]]]:
    """Diagonal runs of three or more on one level: ``(+1 or -1, cells)``, each cell one over and one along."""
    there = set(lights)
    found = []
    for x, y, z in lights:
        for dz in (1, -1):
            if (x - 1, y, z - dz) in there:
                continue
            run = []
            cx, cz = x, z
            while (cx, y, cz) in there:
                run.append((cx, y, cz))
                cx, cz = cx + 1, cz + dz
            if len(run) >= 3:
                found.append((dz, run))
    return found


def diagonal_runs(lights) -> tuple[int, int]:
    """``(runs, lights in them)``."""
    runs = _runs(lights)
    return len(runs), len({cell for _, run in runs for cell in run})


def hung_again(blocks: np.ndarray, states: np.ndarray, lights) -> list[tuple[int, int, int]]:
    """The lanterns as this checkout's `attach` hangs them: level by level, where a level has a diagonal run.

    The spacing the op had is read off the runs: the lines of one direction lie ``spacing`` apart
    (a `mirror` after the op gives the other half the other direction), and a single line is as
    long as the room is wide.
    """
    from math import gcd

    cells = classify(blocks, states)
    full = np.vectorize(lambda name: is_full_block(str(name)))(blocks)
    again: list[tuple[int, int, int]] = []
    for level in sorted({y for _, y, _ in lights}):
        here = [(x, z) for x, y, z in lights if y == level]
        runs = [(dz, run) for dz, run in _runs([(x, level, z) for x, z in here])]
        if not runs or level + 1 >= blocks.shape[1]:
            again += [(x, level, z) for x, z in here]
            continue
        spacings = []
        for direction in (1, -1):
            lines = sorted({x - direction * z for dz, run in runs if dz == direction for x, _, z in run})
            if len(lines) >= 2:
                step = 0
                for first, second in zip(lines, lines[1:]):
                    step = gcd(step, second - first)
                spacings.append(step)
            elif lines:
                spacings.append(max(len(run) for dz, run in runs if dz == direction))
        spacing = max(2, min(spacings))
        x0, x1 = min(x for x, _ in here), max(x for x, _ in here)
        z0, z1 = min(z for _, z in here), max(z for _, z in here)
        candidates = np.zeros((blocks.shape[0], blocks.shape[2]), dtype=bool)
        for x in range(x0, x1 + 1):
            for z in range(z0, z1 + 1):
                empty = str(blocks[x, level, z]) == "minecraft:air" or (x, z) in here
                candidates[x, z] = empty and bool(full[x, level + 1, z]) and bool(cells.free[x, level, z])
        chosen = interpreter.spread_on_grid(candidates, spacing)
        again += [(int(x), level, int(z)) for x, z in zip(*np.nonzero(chosen))]
    return again


# ---------------------------------------------------------------------- main


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.split("\n", 1)[0])
    parser.add_argument("--data-dir", type=Path, default=REPO / "data", help="the inference service's data directory")
    parser.add_argument("--since", help="only jobs created at or after this (ISO, e.g. 2026-12-01T15)")
    parser.add_argument("--until", help="only jobs created before this")
    parser.add_argument("--replay", action="store_true", help="finish every flight again with this checkout's code")
    parser.add_argument("--rooms", action="store_true", help="the spaces nobody reaches (after --replay, if given)")
    parser.add_argument("-v", "--verbose", action="store_true", help="one line per building with a fault")
    arguments = parser.parse_args()

    total: Counter[str] = Counter()
    for result in stored_results(arguments.data_dir, arguments.since, arguments.until):
        total["buildings"] += 1
        lights = hanging_lanterns(result.blocks, result.states)
        runs, in_runs = diagonal_runs(lights)
        again = hung_again(result.blocks, result.states, lights)
        runs_again, in_runs_again = diagonal_runs(again)
        total["hanging lanterns, stored"] += len(lights)
        total["hanging lanterns in a diagonal run, stored"] += in_runs
        total["diagonal runs of hanging lanterns, stored"] += runs
        total["buildings with a diagonal run of hanging lanterns, stored"] += bool(runs)
        total["buildings with hanging lanterns"] += bool(lights)
        total["hanging lanterns, hung again"] += len(again)
        total["hanging lanterns in a diagonal run, hung again"] += in_runs_again
        total["diagonal runs of hanging lanterns, hung again"] += runs_again
        total["buildings with a diagonal run of hanging lanterns, hung again"] += bool(runs_again)
        low_stored = storeys_too_low(result, result.blocks, result.states)
        total["storeys one cell high, stored"] += len(low_stored)
        total["buildings with a storey one cell high, stored"] += bool(low_stored)
        left = spaces(result, result.blocks, result.states)
        for space in left:
            total[f"unreached, stored: {space.kind}"] += 1
        total["buildings with a room nobody can enter, stored"] += any(space.is_room for space in left)
        stored = [verdict(result.blocks, result.states, flight) for flight in flights(result.blocks, result.states)]
        total["flights with stair blocks in the floor beyond their top, stored"] += sum(
            1 for flight in flights(result.blocks, result.states) if stairs_in_the_floor(result.blocks, flight)
        )
        of_full_blocks = full_block_flights(result.blocks, result.states)
        total["flights of full blocks, stored"] += sum(1 for *_, treads_only in of_full_blocks if treads_only)
        total["steps of full blocks with a fill under them, stored"] += sum(1 for *_, treads_only in of_full_blocks if not treads_only)
        total["buildings with a flight of full blocks"] += any(treads_only for *_, treads_only in of_full_blocks)
        if arguments.rooms:
            blocks, states = result.blocks, result.states
            if arguments.replay:
                blocks, states, _, _ = replay(blocks, states, result.grade_y)
            after = spaces(result, blocks, states)
            for space in after:
                total[f"unreached, flights finished: {space.kind}"] += 1
            total["buildings with a room nobody can enter, flights finished"] += any(space.is_room for space in after)
            blocks, states = blocks.copy(), states.copy()
            report = open_rooms(blocks, states, None, grade_y=result.grade_y, entrance=result.entrance)
            raised = [line for line in report.notes if line.startswith("the ceiling")]
            too_low = [line for line in report.faults if "is one cell high" in line]
            total["doorways opened"] += len(report.notes) - len(raised)
            total["storeys raised"] += len(raised)
            total["storeys one cell high, after the mends"] += len(too_low)
            total["buildings with a storey one cell high, after the mends"] += bool(too_low)
            total["rooms nobody can enter, doorways opened"] += len(report.faults) - len(too_low)
            total["buildings with a room nobody can enter, doorways opened"] += len(report.faults) > len(too_low)
            total["flights one can walk, after the mends"] += [
                verdict(blocks, states, flight) for flight in flights(blocks, states)
            ].count("ok")
            if arguments.verbose and (report.notes or report.faults):
                shape = "x".join(str(v) for v in result.blocks.shape)
                print(f"{result.job[:12]} {shape} grade {result.grade_y} entrance {result.entrance} :: {result.prompt[:60]}")
                for space in after:
                    if space.kind != "outdoors":
                        print(f"    {space.kind}: {len(space.cells)} cells, {space.box()}")
                for line in report.notes:
                    print(f"    mend:  {line}")
                for line in report.faults:
                    print(f"    fault: {line[:110]}")
        if not stored and not of_full_blocks:
            continue
        total["buildings with a flight"] += bool(stored)
        total["flights, stored"] += len(stored)
        total["flights one can walk, stored"] += stored.count("ok")
        for kind in stored:
            if kind != "ok":
                total[f"stored, not walkable at the {kind}"] += 1
        replayed: list[str] = []
        faults: tuple[str, ...] = ()
        notes: tuple[str, ...] = ()
        if arguments.replay:
            blocks, states, faults, notes = replay(result.blocks, result.states, result.grade_y)
            replayed = [verdict(blocks, states, flight) for flight in flights(blocks, states)]
            total["flights, replayed"] += len(replayed)
            total["flights with stair blocks in the floor beyond their top, replayed"] += sum(
                1 for flight in flights(blocks, states) if stairs_in_the_floor(blocks, flight)
            )
            total["flights of full blocks, replayed"] += sum(1 for *_, only in full_block_flights(blocks, states) if only)
            total["flights one can walk, replayed"] += replayed.count("ok")
            total["replayed, faults left"] += len(faults)
            total["replayed, buildings with a fault left"] += bool(faults)
            total["replayed, mends"] += len(notes)
        if arguments.verbose and (faults or notes or of_full_blocks or any(kind != "ok" for kind in stored + replayed)):
            shape = "x".join(str(v) for v in result.blocks.shape)
            print(f"{result.job[:12]} {result.created[:16]} {shape} stored {stored} replayed {replayed} :: {result.prompt[:60]}")
            for facing, lanes, treads_only in of_full_blocks:
                x, y, z = lanes[0][0]
                kind = "a flight" if treads_only else "steps with a fill under them"
                print(f"    {kind} of {result.blocks[x, y, z]}: {len(lanes[0])} up to the {facing} from {[x, y, z]}, {len(lanes)} wide")
            for line in faults:
                print(f"    fault: {line}")
            for line in notes:
                print(f"    mend:  {line}")
    for key in sorted(total):
        print(f"{key}: {total[key]}")


if __name__ == "__main__":
    main()
