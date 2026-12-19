"""The planner's HTTP routes, one module per resource."""
from settlement_planner.service.routers import (
    builds,
    meta,
    packages,
    plans,
    plots,
    roads,
    settlements,
    towns,
    walls,
    world,
)

ALL = (meta, settlements, plans, plots, roads, walls, builds, world, packages, towns)

__all__ = ["ALL", "builds", "meta", "packages", "plans", "plots", "roads", "settlements", "towns", "walls", "world"]
