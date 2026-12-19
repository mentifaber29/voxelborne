from __future__ import annotations

import uvicorn

from building_inference.api.app import create_app
from building_inference.config import get_settings

app = create_app()


def configure_logging(level: str) -> None:
    """Give the ``pipeline.*`` loggers a handler, at the CLI entry point only.

    Not at import time and not in ``create_app``: configuring logging is the
    application's decision, and a library that did it on import would silently
    take over the configuration of anything that embedded it -- including the
    test run, where the captured output is the assertion.

    Uvicorn configures its own loggers and leaves the root alone, so without
    this the service's own INFO lines would go nowhere and its warnings would
    reach stderr only through the last-resort handler.
    """
    import logging

    resolved = getattr(logging, str(level).strip().upper(), logging.INFO)
    logging.basicConfig(
        level=resolved,
        format="%(asctime)s %(levelname)-8s %(name)s  %(message)s",
        datefmt="%H:%M:%S",
    )
    logging.getLogger("pipeline").setLevel(resolved)


def run() -> None:
    settings = get_settings()
    configure_logging(settings.log_level)
    uvicorn.run(
        "building_inference.main:app",
        host=settings.host,
        port=settings.port,
        reload=False,
        # Java's HttpClient sends an "Upgrade: h2c" preamble on new plain-HTTP connections.
        # uvicorn's httptools implementation drops request bodies of such upgrade requests,
        # which breaks multipart submits; the h11 implementation parses them normally.
        http="h11",
    )


if __name__ == "__main__":
    run()
