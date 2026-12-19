"""The planner as a running service: state, HTTP and live updates.

Split from the deterministic core (:mod:`settlement_planner.site`,
:mod:`settlement_planner.placement`) on purpose. The core is numpy over a
heightmap and has no idea that a database or a browser exists; this package is
everything that makes it a thing you can leave running and come back to.

Load order, if you are reading for the first time:

``models``      what a settlement, plan, plot and build are, and the rules
                about how a plot's status may change
``planning``    editing a *draft* plan -- solve, move, insert -- on top of the
                deterministic solver
``store``       SQLite plus a filesystem blob store, because undo has to
                survive both processes restarting
``events``      SSE fan-out; a nudge to refetch, never the source of truth
``app``         the FastAPI surface tying those together
"""
