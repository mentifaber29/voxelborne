"""History geometry and the efficient order for whole-plan undo.

The mod's world API has no history or build ownership. The planner therefore
stores each build's before/after transition and compares it with a fresh world
capture when an individual structure is undone or redone.

Apply boxes overlap more readily than you would guess. A plot's apply box is
its footprint grown by a dynamic seam (1 up to the plan cap, 8 by default) on
every side, while the solver only keeps *footprints* apart by the clearance (5
by default). Two neighbours at the minimum spacing can therefore have strongly
overlapping apply boxes. Replaying an older full snapshot would restore its
pre-placement state across that overlap -- and the newer building's wall could
be standing in it.

Individual undo/redo is conflict-aware in the orchestrator: it composes every
overlapping stored transition in stable placement order and toggles only the
selected layer against a fresh capture. Whole-plan undo still uses newest-first
order because it restores the most blocks with the fewest preserved conflicts.
"""
from __future__ import annotations

from settlement_planner.service.models import Build

Box = tuple[tuple[int, int, int], tuple[int, int, int]]


def boxes_overlap(first: Box | None, second: Box | None) -> bool:
    """Whether two inclusive block boxes share any voxel.

    A missing box counts as overlapping. An old build with no recorded
    geometry could be anywhere, and guessing "probably not in the way" is the
    guess that silently eats a building.
    """
    if first is None or second is None:
        return True
    for axis in range(3):
        if first[1][axis] < second[0][axis] or second[1][axis] < first[0][axis]:
            return False
    return True


def undo_order(applied: list[Build]) -> list[Build]:
    """The whole standing stack in an order that is safe to undo.

    Newest first. Reverse chronological order is always safe without any
    overlap analysis: whatever a build covered up, it covered up something
    that was already there, so putting them back in the reverse order of how
    they went down restores exactly the state before the first of them.
    """
    return sorted(applied, key=_sort_key, reverse=True)


def _sort_key(build: Build):
    # Drafts are submitted in plot order but finish in arbitrary order. The
    # stable placement timestamp records the serial world order; created_at is
    # the compatibility fallback for rows written before that column existed.
    return (build.applied_at or build.created_at, build.id)


__all__ = ["boxes_overlap", "undo_order"]
