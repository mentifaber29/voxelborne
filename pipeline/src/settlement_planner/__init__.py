"""Settlement planning on top of the building inference service.

A separate concern from inference, and deliberately a separate package: this
one turns *one city* into *many generation requests*,
and is a client of the public `/v1` API exactly like the Minecraft mod is. It
imports the public request models and nothing from the model side, so lifting
it into its own repository later is a directory move.

The division of labour it is built around:

    the LLM plans abstractly, deterministic code places.

An LLM is good at deciding that the smithy belongs by the market and that this
district is timber-and-thatch. It is bad at holding a hundred rectangles, a
hillside and a road network in its head without contradicting itself. So it
never emits world coordinates for a settlement; it emits zones and plot
requests, and :mod:`settlement_planner.placement` resolves them against the real
heightmap in :mod:`settlement_planner.site`.

Both halves are here, and the boundary between them is a schema:

    prompt -> composer  -> program  -> zoning   -> placement -> orchestrator
              (one LLM    (no        (heightmap   (greedy      (mod + /v1)
               call)       numbers)   maths)       solver)

Only :mod:`~settlement_planner.composer` talks to a model, and only
:mod:`~settlement_planner.zoning` onward knows what a coordinate is. The program
in between has no field one could be written into, which is what makes the
guarantee structural rather than a matter of prompt discipline.
"""

from settlement_planner.placement import (
    Placement,
    TerrainFit,
    PlacementResult,
    PlotRequest,
    Rejection,
    place_plots,
    road_graph,
    with_margin,
)
from settlement_planner.program import (
    PlotWish,
    ProgramError,
    RoadStyle,
    SettlementProgram,
    ZoneWish,
    validate_program,
)
from settlement_planner.site import FoundationProfile, Occupancy, Terrain, UNKNOWN_SURFACE
from settlement_planner.site_summary import SiteSummary
from settlement_planner.zoning import Resolution, ResolvedZone, resolve_program, resolve_zones

__all__ = [
    "Occupancy",
    "FoundationProfile",
    "Placement",
    "PlacementResult",
    "PlotRequest",
    "PlotWish",
    "ProgramError",
    "Rejection",
    "Resolution",
    "ResolvedZone",
    "RoadStyle",
    "SettlementProgram",
    "SiteSummary",
    "Terrain",
    "TerrainFit",
    "UNKNOWN_SURFACE",
    "ZoneWish",
    "place_plots",
    "resolve_program",
    "resolve_zones",
    "road_graph",
    "validate_program",
    "with_margin",
]
