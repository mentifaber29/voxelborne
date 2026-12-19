"""sec2: the /v1 service and the planner answer under their own names only, and to no other site's page.

The rule is ``browser_refusal`` (building_inference/api/browser_guard.py); the apps put it in
front of every route. A program sends no ``Origin`` and no ``Sec-Fetch-Site`` and is answered as
before; the service's own page and a plain link followed from elsewhere are too.
"""
from __future__ import annotations

import json
import logging
from pathlib import Path

import pytest
from httpx import ASGITransport, AsyncClient
from pydantic import ValidationError

from building_inference.api.browser_guard import BrowserGuard, browser_refusal
from building_inference.api.app import create_app as create_v1
from building_inference.config import Settings
from building_inference.local_backend import LocalPlaceholderBackend

SETTING = "PIPELINE_ALLOWED_HOSTS"

#: What Chrome sends with a script's request from another site's page (fetch, no-cors or cors).
PAGE = {"Origin": "https://evil.example", "Sec-Fetch-Site": "cross-site", "Sec-Fetch-Mode": "no-cors", "Sec-Fetch-Dest": "empty"}
#: A link to the service followed on another site's page.
LINK = {"Sec-Fetch-Site": "cross-site", "Sec-Fetch-Mode": "navigate", "Sec-Fetch-Dest": "document", "Sec-Fetch-User": "?1"}


def rule(
    host="127.0.0.1:8768",
    *,
    method="GET",
    origin=None,
    site=None,
    mode=None,
    dest=None,
    own="127.0.0.1",
    allowed=(),
):
    refused = browser_refusal(
        method=method,
        host=host,
        origin=origin,
        fetch_site=site,
        fetch_mode=mode,
        fetch_dest=dest,
        own_address=own,
        allowed_hosts=allowed,
        setting=SETTING,
    )
    return None if refused is None else (refused.status, refused.code)


def test_a_program_is_answered_under_every_name_of_this_machine():
    assert rule("127.0.0.1:8768") is None
    assert rule("localhost:8768") is None
    assert rule("LOCALHOST") is None
    assert rule("[::1]:8766", own="::1") is None
    assert rule("127.0.0.2:8766") is None
    # A client in the LAN that names the machine by the address the connection came in on.
    assert rule("192.168.1.5:8766", own="192.168.1.5") is None
    assert rule("192.168.1.5:8766", own="::ffff:192.168.1.5") is None
    # The port is not compared: a tunnel may give the service another one.
    assert rule("localhost:9000") is None
    # An in-process transport names the server by the URL's name (the tests' "planner", "test").
    assert rule("planner", own="planner") is None
    assert rule("evil.example", own="planner") == (421, "wrong_host")


def test_a_name_of_another_is_refused_as_a_rebinding_pages_would_be():
    assert rule("evil.example:8768") == (421, "wrong_host")
    assert rule("evil.example") == (421, "wrong_host")
    assert rule("192.168.1.6:8766", own="192.168.1.5") == (421, "wrong_host")
    assert rule(None) == (421, "wrong_host")
    assert rule("") == (421, "wrong_host")
    # Only the names the owner gives besides, or all with "*".
    assert rule("mypc.lan:8766", allowed=("mypc.lan",)) is None
    assert rule("evil.example:8766", allowed=("mypc.lan",)) == (421, "wrong_host")
    assert rule("evil.example:8766", allowed=("*",)) is None


def test_the_refusal_says_which_setting_takes_a_name():
    refused = browser_refusal(
        method="GET", host="mypc.lan:8766", origin=None, fetch_site=None, fetch_mode=None,
        fetch_dest=None, own_address="127.0.0.1", allowed_hosts=(), setting=SETTING,
    )
    assert refused is not None and SETTING in refused.detail and "mypc.lan:8766" in refused.detail


def test_the_own_page_passes_and_another_sites_does_not():
    # The service's own page: same-origin, an Origin of its own on a write.
    assert rule(method="POST", origin="http://127.0.0.1:8768", site="same-origin", mode="cors", dest="empty") is None
    assert rule("localhost:8768", method="POST", origin="http://localhost:8768", site="same-origin") is None
    # An address typed or a bookmark.
    assert rule(site="none", mode="navigate", dest="document") is None
    # The dashboard's dev server, which passes /api on with the browser's Origin.
    assert rule(method="POST", origin="http://localhost:5173", site="same-origin") is None
    assert rule(method="POST", origin="http://127.0.0.1:5173", site="same-origin") is None
    # Another site's page, however it asks.
    assert rule(method="POST", origin="https://evil.example", site="cross-site", mode="no-cors") == (403, "from_a_web_page")
    assert rule(method="POST", site="cross-site", mode="no-cors", dest="empty") == (403, "from_a_web_page")
    assert rule(origin="https://evil.example") == (403, "from_a_web_page")
    assert rule(method="POST", origin="null") == (403, "from_a_web_page")
    assert rule(method="POST", origin="http://localhost:3000", site="same-site") == (403, "from_a_web_page")
    # Another port of this machine is another origin too (same-site): not the service's page.
    assert rule(site="same-site", mode="cors", dest="empty") == (403, "from_a_web_page")


def test_a_link_from_elsewhere_passes_and_a_frame_or_a_form_does_not():
    assert rule(site="cross-site", mode="navigate", dest="document") is None
    assert rule(method="HEAD", site="same-site", mode="navigate", dest="document") is None
    assert rule(site="cross-site", mode="navigate", dest="iframe") == (403, "from_a_web_page")
    assert rule(site="same-site", mode="navigate", dest="frame") == (403, "from_a_web_page")
    assert rule(method="POST", site="cross-site", mode="navigate", dest="document") == (403, "from_a_web_page")
    assert rule(method="POST", origin="https://evil.example", site="cross-site", mode="navigate", dest="document") == (403, "from_a_web_page")


def test_the_setting_takes_names_and_addresses_alone(tmp_path):
    def names(value):
        return Settings(_env_file=None, data_dir=tmp_path, allowed_hosts=value).allowed_hosts

    assert names("") == ()
    assert names(" MyPC.lan , 192.168.1.5,,[fe80::1] ") == ("mypc.lan", "192.168.1.5", "fe80::1")
    assert names("*") == ("*",)
    for wrong in ("mypc.lan:8766", "http://mypc.lan", "my pc"):
        with pytest.raises(ValidationError):
            names(wrong)


def test_the_setting_is_read_from_the_environment(tmp_path, monkeypatch):
    from settlement_planner.service.config import PlannerSettings

    monkeypatch.setenv("PIPELINE_ALLOWED_HOSTS", "mypc.lan,mypc")
    monkeypatch.setenv("PIPELINE_PLANNER_ALLOWED_HOSTS", "planner.lan")
    assert Settings(_env_file=None, data_dir=tmp_path).allowed_hosts == ("mypc.lan", "mypc")
    assert PlannerSettings(_env_file=None, data_dir=tmp_path).allowed_hosts == ("planner.lan",)


# ------------------------------------------------------------------ the /v1 service


@pytest.fixture
async def v1(tmp_path):
    settings = Settings(
        _env_file=None,
        data_dir=tmp_path / "data",
        database_path=tmp_path / "data" / "jobs.sqlite3",
        api_keys=("a-test-key",),
    )
    app = create_v1(settings, LocalPlaceholderBackend(0.02))
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://127.0.0.1:8766") as http:
        async with app.router.lifespan_context(app):
            yield http


async def test_v1_answers_a_program_and_refuses_a_page_in_its_own_shape(v1):
    assert (await v1.get("/v1/health")).status_code == 200

    wrong = await v1.get("/v1/capabilities", headers={"Host": "evil.example:8766"})
    assert wrong.status_code == 421
    assert wrong.headers["content-type"] == "application/problem+json"
    body = wrong.json()
    assert body["code"] == "wrong_host" and body["status"] == 421 and "PIPELINE_ALLOWED_HOSTS" in body["detail"]
    assert wrong.headers["X-Request-ID"] == body["trace_id"]

    page = await v1.get("/v1/health", headers=PAGE)
    assert page.status_code == 403 and page.json()["code"] == "from_a_web_page"


async def test_v1_refuses_a_page_before_it_asks_for_a_key(v1):
    # The guard stands before authentication: a page learns nothing of the keys.
    assert (await v1.get("/v1/generations/x")).status_code == 401
    assert (await v1.get("/v1/generations/x", headers=PAGE)).status_code == 403
    assert (await v1.get("/v1/generations/x", headers={"Host": "evil.example"})).status_code == 421


async def test_v1_has_no_docs_page_and_keeps_its_document(v1):
    assert (await v1.get("/docs")).status_code == 404
    assert (await v1.get("/redoc")).status_code == 404
    assert (await v1.get("/openapi.json")).status_code == 200


# ------------------------------------------------------------------ the planner


SETTLEMENT = {"name": "Riverbend", "origin": [0, 0], "size": [96, 96], "source": "flat", "flat_height": 64}


@pytest.fixture
async def planner(tmp_path):
    from settlement_planner.service.app import create_app
    from settlement_planner.service.config import PlannerSettings

    app = create_app(PlannerSettings(_env_file=None, data_dir=tmp_path / "planner"), run_orchestrator=False)
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://127.0.0.1:8768") as http:
        async with app.router.lifespan_context(app):
            yield http


async def settlements(http) -> int:
    answer = await http.get("/api/settlements")
    assert answer.status_code == 200, answer.text
    body = answer.json()
    return len(body if isinstance(body, list) else body["settlements"])


async def test_the_planners_own_page_writes_and_another_sites_cannot(planner):
    own = {"Origin": "http://127.0.0.1:8768", "Sec-Fetch-Site": "same-origin", "Sec-Fetch-Mode": "cors", "Sec-Fetch-Dest": "empty"}
    assert (await planner.post("/api/settlements", json=SETTLEMENT, headers=own)).status_code == 201
    # The dev server's proxy: Host rewritten to the planner's, the browser's Origin kept.
    dev = {**own, "Origin": "http://localhost:5173"}
    assert (await planner.post("/api/settlements", json=SETTLEMENT, headers=dev)).status_code == 201
    # The control service's proxy: the Origin taken off, the fetch metadata left.
    passed_on = {key: value for key, value in own.items() if key != "Origin"}
    assert (await planner.post("/api/settlements", json=SETTLEMENT, headers=passed_on)).status_code == 201
    # A program: no header of a browser.
    assert (await planner.post("/api/settlements", json=SETTLEMENT)).status_code == 201
    assert await settlements(planner) == 4

    # Another site's page, even with a JSON type the planner reads.
    blind = await planner.post("/api/settlements", content=json.dumps(SETTLEMENT), headers={**PAGE, "Content-Type": "text/plain;charset=UTF-8"})
    assert blind.status_code == 403 and "another site's page" in blind.json()["detail"]
    assert (await planner.post("/api/settlements", json=SETTLEMENT, headers=PAGE)).status_code == 403
    # A rebinding page, whose requests are "same-origin" under its own name.
    rebound = {**own, "Host": "evil.example:8768", "Origin": "http://evil.example:8768"}
    answer = await planner.post("/api/settlements", json=SETTLEMENT, headers=rebound)
    assert answer.status_code == 421 and "PIPELINE_PLANNER_ALLOWED_HOSTS" in answer.json()["detail"]
    assert await settlements(planner) == 4


async def test_a_link_to_the_planner_passes_and_a_frame_or_another_pages_stream_does_not(planner):
    assert (await planner.get("/api/health", headers=LINK)).status_code == 200
    framed = {**LINK, "Sec-Fetch-Dest": "iframe"}
    assert (await planner.get("/api/health", headers=framed)).status_code == 403
    # The own page's stream is answered as ever: seen on a real server (the transport here
    # waits for a body's end, and an event stream has none).
    events = await planner.get("/api/events", params={"last_event_id": 0}, headers=PAGE)
    assert events.status_code == 403


async def test_the_planner_has_no_docs_page_and_keeps_its_document(planner):
    assert (await planner.get("/docs")).status_code == 404
    assert (await planner.get("/openapi.json")).status_code == 200


# ------------------------------------------------------------------ the log


async def test_a_refusal_is_logged_once_a_minute_with_the_count_of_the_rest(caplog):
    async def app(scope, receive, send):  # pragma: no cover - never reached
        raise AssertionError("a refused request reached the app")

    from starlette.responses import PlainTextResponse

    guard = BrowserGuard(app, allowed_hosts=(), setting=SETTING, answer=lambda refusal, _h: PlainTextResponse(refusal.detail, status_code=refusal.status), service="a test service")
    sent = []

    async def receive():
        return {"type": "http.request", "body": b"", "more_body": False}

    async def send(message):
        sent.append(message)

    scope = {"type": "http", "method": "GET", "path": "/v1/health", "headers": [(b"host", b"evil.example")], "server": ("127.0.0.1", 8766)}
    with caplog.at_level(logging.WARNING, logger="building_inference.api.browser_guard"):
        for _ in range(3):
            await guard(scope, receive, send)
    assert [m["status"] for m in sent if m["type"] == "http.response.start"] == [421, 421, 421]
    lines = [record.getMessage() for record in caplog.records]
    assert len(lines) == 1 and "a test service refused GET /v1/health with 421 wrong_host" in lines[0]

    guard._said_at -= 61
    with caplog.at_level(logging.WARNING, logger="building_inference.api.browser_guard"):
        await guard(scope, receive, send)
    assert "(2 more since the last line)" in caplog.records[-1].getMessage()


def test_the_module_imports_nothing_of_a_model():
    # pipeline/AGENTS.md: no model or provider at import time. The guard is plain Starlette.
    source = Path(__file__).resolve().parents[1] / "src" / "building_inference" / "api" / "browser_guard.py"
    text = source.read_text()
    assert "import httpx" not in text and "openai" not in text and "anthropic" not in text
