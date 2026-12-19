/* The page's address (ui1): which page is open, and what each page keeps in it.
 *
 * `#/<page>` names the page; a page may keep more behind its name (the agents'
 * view the process, the agent and the tab; the planner its settlement and its
 * plan), so that a reload or a link opens exactly what was on screen. The
 * reading and the writing of an address are the agent repository's
 * src/control/route.ts, which a test there holds to the addresses of before.
 *
 * Each page's part of the address is remembered while another page is open:
 * the menu's links carry it, so going back to a page opens it as it was left.
 * Before ui1 the planner wrote its selection over the whole hash, whichever
 * view was open, and a reload then opened another view than the one shown.
 */
import { formatRoute, parseRoute, sameRoute, type Page, type RouteRest } from "../../../../src/control/route";

export type { Page } from "../../../../src/control/route";

const NOTHING: RouteRest = { path: [], query: {} };

class Router {
  /** The open page; null until `start`. */
  page = $state<Page | null>(null);
  /** Counts the addresses read from the address bar (a link, back, forward, typed): what a page reacts to. */
  arrivals = $state(0);
  private rests = $state.raw<Partial<Record<Page, RouteRest>>>({});
  private allowed: (page: Page) => boolean = () => true;
  private listening = false;

  /** What the address carries after this page's name, also while another page is open. */
  restOf(page: Page): RouteRest {
    return this.rests[page] ?? NOTHING;
  }

  /** The address of a page as it was left. */
  href(page: Page): string {
    return formatRoute({ page, ...this.restOf(page) });
  }

  /**
   * Reads the address and follows it from now on. `fallback` is the page for an address that names
   * none; `allowed` says which pages this server can show at all (the planner's own has no agents).
   */
  start(fallback: Page, allowed: (page: Page) => boolean = () => true): void {
    this.allowed = allowed;
    this.read(fallback);
    if (this.listening) return;
    this.listening = true;
    window.addEventListener("hashchange", () => this.read(this.page ?? fallback));
  }

  private read(fallback: Page): void {
    const route = parseRoute(window.location.hash);
    if (route && this.allowed(route.page)) {
      this.rests = { ...this.rests, [route.page]: { path: route.path, query: route.query } };
      this.page = route.page;
      this.arrivals += 1;
    } else if (this.page === null) {
      this.page = fallback;
    }
    // An address of before ui1, or one that names nothing: written as this page writes it.
    const address = this.href(this.page ?? fallback);
    if (window.location.hash !== address) history.replaceState(null, "", address);
  }

  /** Opens a page as it was left. */
  go(page: Page): void {
    if (this.page === page || !this.allowed(page)) return;
    history.pushState(null, "", this.href(page));
    this.page = page;
  }

  /** What a page wants in the address from now on; written at once while that page is open. */
  keep(page: Page, rest: Partial<RouteRest>): void {
    const next: RouteRest = { path: rest.path ?? [], query: rest.query ?? {} };
    if (sameRoute({ page, ...next }, { page, ...this.restOf(page) })) return;
    this.rests = { ...this.rests, [page]: next };
    if (this.page === page) history.replaceState(null, "", this.href(page));
  }
}

export const router = new Router();
