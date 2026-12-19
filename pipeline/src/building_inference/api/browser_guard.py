"""What a web page in the user's browser may ask of the pipeline's services (round sec2).

Both services listen on 127.0.0.1, and the browser on the same PC reaches that
address too. A page of any site can send them requests, and a page whose name
its owner points at 127.0.0.1 (DNS rebinding) can read the answers and write
as if it were the service's own page. Both services spend money on the user's
model key (a generation is a model call, a settlement dozens of them), so both
answer

- only under a name of their own: a loopback name or address, the address the
  connection came in on (a client in the LAN that names the machine by its
  address) or a name of ``PIPELINE_ALLOWED_HOSTS`` (the planner's
  ``PIPELINE_PLANNER_ALLOWED_HOSTS``; ``*`` turns the check off). Anything else
  is 421: a rebinding page's requests carry the page's own name. The port is
  not compared: the name gives a rebinding page away, and a tunnel may hand the
  service another port than the one it listens on.
- no request of another site's page: an ``Origin`` other than the service's own
  (or the dashboard's dev server, which passes ``/api`` on to the planner) and a
  ``Sec-Fetch-Site`` other than ``same-origin`` or ``none`` are refused with 403.
  Only a plain top-level navigation passes from elsewhere (a link followed: GET,
  ``navigate``, a ``document``), which cannot read what it gets and changes
  nothing; a frame does not, so no other site can lay the planner's page under
  its own.

Programs send neither ``Origin`` nor ``Sec-Fetch-Site`` (the agent's fetch, the
planner's httpx, the mod's HttpClient, curl) and are answered as before. The
same rule in TypeScript is the world API's (``worldApiRefusal`` in
``src/build/worldApi.ts``, sec1); the dashboard's control service and the
supervisor keep theirs (``src/control/server.ts``, ``src/supervisor/http.ts``).
"""
from __future__ import annotations

import ipaddress
import logging
import time
from collections.abc import Callable, Iterable
from dataclasses import dataclass

from starlette.datastructures import Headers
from starlette.responses import Response
from starlette.types import ASGIApp, Receive, Scope, Send

LOGGER = logging.getLogger(__name__)

#: The dashboard's dev server (``npm run dev`` in ``pipeline/ui``) passes ``/api``
#: on to the planner with the browser's ``Origin``; the control service takes the
#: same two (``DEV_ORIGINS`` in ``src/control/server.ts``).
DEV_ORIGINS = frozenset({"http://127.0.0.1:5173", "http://localhost:5173"})

#: A refusal is written to the log at most once a minute, with the count of the rest.
SAID_EVERY_SECONDS = 60.0

#: Header text in a refusal's words is cut to this length.
SHOWN = 120


@dataclass(frozen=True)
class Refusal:
    status: int
    code: str
    title: str
    detail: str


def allowed_host_names(value: object) -> object:
    """``PIPELINE_ALLOWED_HOSTS`` and the planner's: comma separated names, no scheme, no port."""
    if not isinstance(value, str):
        return value
    names: list[str] = []
    for part in value.split(","):
        name = part.strip().lower().rstrip(".")
        if not name:
            continue
        if name == "*":
            names.append(name)
            continue
        bare = name[1:-1] if name.startswith("[") and name.endswith("]") else name
        if "/" in bare or " " in bare or (":" in bare and not _is_address(bare)):
            raise ValueError(f"{part.strip()!r} is not a host name: give the name or address alone, no scheme and no port")
        names.append(bare)
    return tuple(names)


def browser_refusal(
    *,
    method: str,
    host: str | None,
    origin: str | None,
    fetch_site: str | None,
    fetch_mode: str | None,
    fetch_dest: str | None,
    own_address: str | None,
    allowed_hosts: Iterable[str],
    setting: str,
) -> Refusal | None:
    """None when the request may be answered, else why not (pure: the tests and the middleware share it)."""
    allowed = {name.lower() for name in allowed_hosts}
    name = _host_name(host)
    if "*" not in allowed and (name is None or not _own_name(name, own_address, allowed)):
        shown = (host or "no Host")[:SHOWN]
        return Refusal(
            421,
            "wrong_host",
            "Not this service's name",
            f"this service answers to 127.0.0.1, localhost and its own addresses only, not to {shown!r}; "
            f"a name of your own for it goes into {setting}",
        )
    if origin is not None and not _own_origin(origin, host or ""):
        return Refusal(
            403,
            "from_a_web_page",
            "Not from another site's page",
            f"this service takes no request from another site's page (Origin {origin[:SHOWN]!r})",
        )
    if fetch_site is not None and fetch_site.lower() not in ("same-origin", "none"):
        navigation = (
            method.upper() in ("GET", "HEAD")
            and (fetch_mode or "").lower() == "navigate"
            and (fetch_dest or "").lower() == "document"
        )
        if not navigation:
            return Refusal(
                403,
                "from_a_web_page",
                "Not from another site's page",
                f"this service takes no request from another site's page (Sec-Fetch-Site {fetch_site[:SHOWN]!r})",
            )
    return None


class BrowserGuard:
    """The rule as ASGI middleware, in front of every route (pure ASGI: an event stream passes untouched)."""

    def __init__(
        self,
        app: ASGIApp,
        *,
        allowed_hosts: Iterable[str],
        setting: str,
        answer: Callable[[Refusal, Headers], Response],
        service: str,
    ) -> None:
        self.app = app
        self.allowed_hosts = tuple(allowed_hosts)
        self.setting = setting
        self.answer = answer
        self.service = service
        self._said_at: float | None = None
        self._unsaid = 0

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        headers = Headers(scope=scope)
        server = scope.get("server")
        refused = browser_refusal(
            method=scope.get("method", "GET"),
            host=headers.get("host"),
            origin=headers.get("origin"),
            fetch_site=headers.get("sec-fetch-site"),
            fetch_mode=headers.get("sec-fetch-mode"),
            fetch_dest=headers.get("sec-fetch-dest"),
            own_address=str(server[0]) if server else None,
            allowed_hosts=self.allowed_hosts,
            setting=self.setting,
        )
        if refused is None:
            await self.app(scope, receive, send)
            return
        self._say(refused, scope)
        await self.answer(refused, headers)(scope, receive, send)

    def _say(self, refused: Refusal, scope: Scope) -> None:
        now = time.monotonic()
        if self._said_at is not None and now - self._said_at < SAID_EVERY_SECONDS:
            self._unsaid += 1
            return
        before = f" ({self._unsaid} more since the last line)" if self._unsaid else ""
        self._said_at, self._unsaid = now, 0
        LOGGER.warning(
            "%s refused %s %s with %d %s: %s%s",
            self.service,
            scope.get("method", "?"),
            str(scope.get("path", "?"))[:SHOWN],
            refused.status,
            refused.code,
            refused.detail,
            before,
        )


def _host_name(host: str | None) -> str | None:
    if not host:
        return None
    text = host.strip().lower()
    if text.startswith("["):
        end = text.find("]")
        return text[1:end] if end > 1 else None
    if text.count(":") == 1:
        text = text.split(":", 1)[0]
    return text.rstrip(".") or None


def _own_name(name: str, own_address: str | None, allowed: set[str]) -> bool:
    if name == "localhost" or name in allowed:
        return True
    # The address the connection came in on: an IP under uvicorn (a rebinding page's name is
    # never one), the URL's own name under an in-process transport (the tests' "planner").
    if own_address and name == own_address.strip("[]").lower():
        return True
    address = _address(name)
    if address is None:
        return False
    if address.is_loopback:
        return True
    own = _address(own_address) if own_address else None
    return own is not None and own == address


def _own_origin(origin: str, host: str) -> bool:
    text = origin.strip().lower()
    if text in DEV_ORIGINS:
        return True
    own = host.strip().lower()
    return bool(own) and text in (f"http://{own}", f"https://{own}")


def _address(text: str | None) -> ipaddress.IPv4Address | ipaddress.IPv6Address | None:
    if not text:
        return None
    try:
        address = ipaddress.ip_address(text.strip("[]").split("%", 1)[0])
    except ValueError:
        return None
    if isinstance(address, ipaddress.IPv6Address) and address.ipv4_mapped is not None:
        return address.ipv4_mapped
    return address


def _is_address(text: str) -> bool:
    return _address(text) is not None
