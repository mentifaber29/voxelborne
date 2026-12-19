"""Serve the real `/v1` API with the placeholder backend, for protocol tests of another client.

The agent's TypeScript client (src/build/inference.ts in the repository root) speaks the same
`/v1` contract as the planner. This starts the service exactly as `building-inference`
does, with ``LocalPlaceholderBackend`` injected instead of the LLM drafter, so a client can be
checked end to end -- multipart submit, idempotency, status, result download, keep regions --
without a provider key and without paying for a call. The placeholder stays what AGENTS.md says it
is: injected explicitly for protocol tests, never selectable by configuration.

    .\\.venv\\Scripts\\python.exe tools\\placeholder_server.py --port 8796

Its jobs and blobs go to a temporary directory that is removed on exit, and ``.env`` is not read.
"""
from __future__ import annotations

import argparse
import tempfile
from pathlib import Path

import uvicorn

from building_inference.api.app import create_app
from building_inference.config import Settings
from building_inference.local_backend import LocalPlaceholderBackend


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8796)
    parser.add_argument("--delay", type=float, default=0.05, help="seconds the placeholder takes per job")
    args = parser.parse_args()
    with tempfile.TemporaryDirectory(prefix="placeholder-") as data:
        settings = Settings(
            _env_file=None,
            data_dir=Path(data),
            database_path=Path(data) / "jobs.sqlite3",
            local_backend_delay_seconds=args.delay,
        )
        backend = LocalPlaceholderBackend(args.delay, settings.max_uncompressed_schematic_bytes)
        uvicorn.run(create_app(settings, backend=backend), host=args.host, port=args.port, log_level="warning")


if __name__ == "__main__":
    main()
