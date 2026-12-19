"""Raising a piece of a town's wall into a captured box of world (ct19).

The wall's counterpart of :mod:`settlement_planner.paving`. The plan says, for
every column of a piece, how high the wall reaches (:mod:`settlement_planner.town_wall`);
this module reads the ground as it stands *now* and fills each column from
there up. So the wall stands on the ground the town left, not on the survey's,
and a column already built is found built.

Three kinds of column get something else than a full one:

- **Under a road.** Where a road of the plan runs through the wall's line, the
  road keeps its surface and its headroom, and the wall begins above them: an
  arch. Every road that crosses the line is a gate that way, whether it was
  planned as one or not, and no cell is in both a road's and the wall's work
  package.
- **A gate's way** beside the street that leads through it: the same height is
  kept clear, on a sill of the wall's own block level with the street.
- **Water.** A column whose ground is under water is left as it is. The line
  was planned round the water the survey knew; this is the net for water it
  did not.
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Iterable, Mapping

from settlement_planner.paving import AIR, Canvas
from settlement_planner.roads import HEADROOM


@dataclass(frozen=True)
class Walled:
    """What raising a piece did, for the build row's detail line."""

    changed: int
    columns: int
    #: Columns that begin above a road or a gate's way.
    arched: int = 0
    #: Columns left out because their ground is under water.
    wet: int = 0
    #: Columns whose ground already reaches the wall's top.
    buried: int = 0
    #: Columns with no ground in the box, filled from its floor.
    carried: int = 0

    def describe(self) -> str:
        text = f"{self.changed} blocks over {self.columns} columns"
        if self.arched:
            text += f", {self.arched} columns arched over a way"
        if self.carried:
            text += f", {self.carried} columns carried over hollow ground"
        if self.buried:
            text += f", {self.buried} columns under ground that is as high as the wall"
        if self.wet:
            text += f", {self.wet} columns left out over water"
        return text


def raise_wall(
    canvas: Canvas,
    columns: Iterable[tuple[int, int, int, str]],
    material: str,
    *,
    roads: Mapping[tuple[int, int], int] | None = None,
    ways: Mapping[tuple[int, int], int] | None = None,
    headroom: int = HEADROOM,
) -> Walled:
    """Fill every ``(x, z, top, part)`` column of a piece with ``material``, from the ground up to ``top``.

    ``roads`` are the columns a road of the plan paves, with the height of its
    surface there: the wall writes nothing at or under that road's headroom.
    ``ways`` are the other columns of a gate's way, with the street's height:
    the wall lays its sill there, clears the way and goes on above it.
    """
    roads = roads or {}
    ways = ways or {}
    changed = 0
    done = 0
    arched = wet = buried = carried = 0
    floor = canvas.origin[1]
    ceiling = floor + canvas.size[1] - 1

    def put(x: int, y: int, z: int, block: str) -> None:
        nonlocal changed
        if floor <= y <= ceiling and canvas.set(x, y, z, block):
            changed += 1

    for x, z, top, _part in columns:
        if not canvas.contains(x, floor, z):
            continue
        column = (x, z)
        if column in roads:
            start = int(roads[column]) + headroom + 1
            arched += 1
        elif column in ways:
            level = int(ways[column])
            ground, _ = canvas.ground_at(x, z)
            # The sill, down to the ground where the ground lies lower.
            for y in range(floor if ground is None else min(ground + 1, level), level + 1):
                put(x, y, z, material)
            for y in range(level + 1, level + headroom + 1):
                put(x, y, z, AIR)
            start = level + headroom + 1
            arched += 1
        else:
            ground, submerged = canvas.ground_at(x, z)
            if submerged:
                wet += 1
                continue
            if ground is None:
                carried += 1
                start = floor
            else:
                start = ground + 1
        if start > top:
            buried += 1
            continue
        for y in range(start, int(top) + 1):
            put(x, y, z, material)
        done += 1
    return Walled(changed=changed, columns=done, arched=arched, wet=wet, buried=buried, carried=carried)


__all__ = ["Walled", "raise_wall"]
