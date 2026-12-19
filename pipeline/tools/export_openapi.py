"""Write the planner's OpenAPI document to ui/openapi.json.

The first half of typing the UI. The second is `npm run types` in `ui/`, which
turns this file into `src/lib/api-schema.d.ts`.

Two steps rather than one because they need different runtimes: the schema only
exists once FastAPI has built the app, and the generator is a Node tool. The
document is committed, so a checkout can typecheck the UI without a Python
environment.

Usage:  python tools/export_openapi.py
"""
from __future__ import annotations

import json
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))

from settlement_planner.service.app import create_app  # noqa: E402
from settlement_planner.service.config import PlannerSettings  # noqa: E402


def main() -> None:
    app = create_app(PlannerSettings(_env_file=None), run_orchestrator=False)
    spec = app.openapi()
    out = ROOT / "ui" / "openapi.json"
    out.write_text(json.dumps(spec, indent=1) + "\n")
    schemas = spec.get("components", {}).get("schemas", {})
    print(f"{out.relative_to(ROOT)}: {len(spec['paths'])} paths, {len(schemas)} schemas")


if __name__ == "__main__":
    main()
