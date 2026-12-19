"""Storing and serving a surveyed heightmap.

A settlement-sized survey is a few hundred thousand columns, which is too big
for a database row and too big to send to a browser on every poll. So it is
stored once as a compressed blob and served with an explicit downsample step:
the 2D map only ever needs a few hundred pixels across, and asking for the full
resolution should be a decision rather than the default.
"""
from __future__ import annotations

import io

import numpy as np

from settlement_planner.site import Terrain, UNKNOWN_SURFACE


def encode_terrain(terrain: Terrain) -> bytes:
    """Compressed ``.npz`` of one survey."""
    buffer = io.BytesIO()
    np.savez_compressed(
        buffer,
        # int32 is plenty for a Minecraft y and halves the uncompressed size;
        # the sentinel fits with room to spare.
        surface=terrain.surface.astype(np.int32),
        water_surface=(
            terrain.water_surface.astype(np.int32)
            if terrain.water_surface is not None
            else terrain.surface.astype(np.int32)
        ),
        water=terrain.water.astype(bool),
        editable=terrain.road_editable.astype(bool),
        origin=np.asarray(terrain.origin, dtype=np.int64),
    )
    return buffer.getvalue()


def decode_terrain(payload: bytes) -> Terrain:
    with np.load(io.BytesIO(payload)) as loaded:
        editable = loaded["editable"].astype(bool) if "editable" in loaded.files else None
        water_surface = (
            loaded["water_surface"].astype(np.int64)
            if "water_surface" in loaded.files
            else None
        )
        return Terrain(
            origin=(int(loaded["origin"][0]), int(loaded["origin"][1])),
            surface=loaded["surface"].astype(np.int64),
            water=loaded["water"].astype(bool),
            editable=editable,
            water_surface=water_surface,
        )


def shade(terrain: Terrain, *, step: int = 1) -> dict:
    """The map's view of the terrain: heights, water and an unknown mask.

    Heights come out as a 0..255 ramp plus the real range, not as raw y values.
    The map wants relief, and normalising here means the client does not have
    to scan the whole array to find the extremes before it can draw anything.
    """
    step = max(1, int(step))
    surface = np.asarray(terrain.surface[::step, ::step])
    water = np.asarray(terrain.water[::step, ::step], dtype=bool)
    known = surface != UNKNOWN_SURFACE

    if known.any():
        heights = surface[known]
        low, high = int(heights.min()), int(heights.max())
    else:
        low, high = 0, 0

    span = max(1, high - low)
    normalised = np.zeros(surface.shape, dtype=np.uint8)
    normalised[known] = np.clip(
        ((surface[known] - low) * 255) // span, 0, 255
    ).astype(np.uint8)

    return {
        "origin": [int(terrain.origin[0]), int(terrain.origin[1])],
        "size": [int(surface.shape[0]), int(surface.shape[1])],
        "step": step,
        "heightRange": [low, high],
        # Row-major [x][z], matching the world API and the Terrain indexing, so
        # nothing downstream has to guess which axis it is looking at.
        "shade": normalised.tolist(),
        "water": water.astype(np.uint8).tolist(),
        "known": known.astype(np.uint8).tolist(),
        "knownFraction": float(known.mean()) if known.size else 0.0,
    }


__all__ = ["decode_terrain", "encode_terrain", "shade"]
