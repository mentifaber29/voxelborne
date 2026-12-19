import { del, errorMessage, get, patch, post } from "./api";
import { ROAD_PRESETS, ROAD_STYLE_FIELDS } from "./roadStyle";
import { router } from "./router.svelte";
import { toast } from "../ui/toast.svelte";
import type {
  Arming,
  Build,
  BuildUpdatedEvent,
  BuildsResponse,
  Composition,
  CompositionsResponse,
  LayWallResponse,
  Plan,
  PlanResponse,
  PlanStub,
  Plot,
  PlotResponse,
  PlotSavedResponse,
  PlotStatus,
  PlotUpdatedEvent,
  RoadStyle,
  Settlement,
  SettlementResponse,
  SettlementsResponse,
  Terrain,
} from "./types";

export type ViewTab = "map" | "viewer" | "program";

export interface MapView {
  scale: number;
  panX: number;
  panY: number;
  /* Set once somebody zooms or pans. Until then the map is free to re-fit
     itself when its box changes size, which is what makes a window resize do
     something sensible instead of leaving the settlement as a speck in the
     corner. After it, the view is theirs and nothing moves it. */
  userAdjusted: boolean;
}

export interface Drag {
  key?: string;
  centre?: [number, number];
  moved?: boolean;
  valid?: boolean | null;
  pan?: boolean;
  x?: number;
  y?: number;
  panX?: number;
  panY?: number;
  checkSequence?: number;
}

export interface DrawRoad {
  /** Every point clicked so far, in order. The shape of the road. */
  points: [number, number][];
  hover: [number, number] | null;
  /** The route the server found through those points, once it has said. */
  cells: [number, number][] | null;
  valid?: boolean;
  /** Discards the answer to a check that a later click has already replaced. */
  sequence: number;
}

/* The planner's state, as runes.
 *
 * This is the same `state` object app.js keeps. What is gone is every call
 * that told the screen about a change: `$state` marks what the screen may
 * depend on, `$derived` marks what follows from it, and Svelte works out which
 * DOM nodes each of those reaches. app.js does that bookkeeping by hand --
 * renderPlots, paintPlotRow, renderPlanFacts, recountPlanStatuses, drawMap,
 * showPlotEditor -- and its comments explain why: an SSE stream nudges this
 * page several times a second, so a full re-render would blow away the field
 * someone is typing in. The targeted updates that avoids are what the compiler
 * emits from the markup, for every dependency rather than the remembered ones.
 */
class PlannerState {
  settlements = $state<Settlement[]>([]);
  settlementId = $state<string | null>(null);
  plans = $state<PlanStub[]>([]);
  plan = $state<Plan | null>(null);
  plots = $state<Plot[]>([]);
  builds = $state<Build[]>([]);
  selectedKey = $state<string | null>(null);
  terrain = $state<Terrain | null>(null);
  arming = $state<Arming | null>(null);
  armingError = $state("");
  view = $state<MapView>({ scale: 4, panX: 0, panY: 0, userAdjusted: false });
  drag = $state<Drag | null>(null);
  /* The points somebody is drawing, and what the server said about them. */
  drawRoad = $state<DrawRoad | null>(null);
  viewTab = $state<ViewTab>("map");
  viewerBuildId = $state<string | null>(null);
  streamStatus = $state<"connecting" | "live" | "reconnecting">("connecting");
  message = $state("");
  messageKind = $state<"" | "error" | "busy">("");
  /* null means "not fetched for this plan yet". Loaded when the tab is first
     opened, like three.js is: the map is the part you need, and a settlement
     planned by hand has no program to fetch at all. */
  compositions = $state<Composition[] | null>(null);
  zoneCounts = $state<Record<string, number>>({});

  /** Replaces the repeated `state.plots.find(...)` lookups in app.js. */
  selectedPlot = $derived(
    this.plots.find((plot) => plot.key === this.selectedKey) ?? null,
  );

  settlement = $derived(
    this.settlements.find((item) => item.id === this.settlementId) ?? null,
  );

  /* app.js recomputes this by hand in `recountPlanStatuses()` after every
     event, with a comment explaining that a stale summary beside live rows is
     what makes a panel untrustworthy. Derived, it cannot go stale. */
  statusCounts = $derived.by(() => {
    const counts: Partial<Record<PlotStatus, number>> = {};
    for (const plot of this.plots) {
      counts[plot.status] = (counts[plot.status] ?? 0) + 1;
    }
    return counts;
  });

  standing = $derived(this.builds.filter((build) => build.standing).length);

  editable = $derived(Boolean(this.plan?.editable));

  /* The enable rules from renderPlanFacts, as expressions rather than as a
     list of `.disabled =` assignments run at the right moment. */
  canSolve = $derived(this.editable);
  canRelease = $derived(this.editable && (this.plan?.plots.length ?? 0) > 0);
  canReopen = $derived(Boolean(this.plan?.reopenable));
  canDeletePlan = $derived(Boolean(this.plan?.deletable));
  canCompose = $derived(this.editable);
  canLayRoads = $derived(
    this.editable &&
      this.plots.filter((plot) => plot.kind === "building" && plot.placed).length >= 2,
  );
  /* swall1: the wall is laid for a settlement that was given one. The release
     lays a missing one too; the button is for seeing it on the map first. */
  canLayWall = $derived(this.editable && Boolean(this.settlement?.wall));
  /* One road between two points needs neither a network nor two buildings: a
     path from a door to a well is a road, and so is one across a field. */
  canDrawRoad = $derived(this.editable);
  canUndoPlan = $derived(this.standing > 0);

  private stream: EventSource | null = null;
  private cursor: number | null = null;
  private statusTimer: ReturnType<typeof setTimeout> | null = null;
  private checkTimer: ReturnType<typeof setTimeout> | null = null;

  /* ------------------------------------------------------------- messages */

  setStatus(message: string, kind: "" | "error" | "busy" = ""): void {
    this.message = message;
    this.messageKind = kind;
    if (this.statusTimer) clearTimeout(this.statusTimer);
    // "busy" outlives the timer, because the work it describes does. Laying
    // the roads of a real settlement takes a minute when one building cannot
    // be reached, and a line that faded after six seconds made a request that
    // was still running look exactly like one that had done nothing at all.
    if (message && kind !== "busy") {
      this.statusTimer = setTimeout(() => {
        this.message = "";
        this.messageKind = "";
      }, 6000);
    }
  }

  /** ui2: what an action came to: the status line as before, and a toast, which stays readable while the line fades. */
  done(message: string, kind: "" | "error" = ""): void {
    this.setStatus(message, kind);
    if (message) toast(message, kind === "error" ? "error" : "ok");
  }

  /** app.js `guard()`: run, and turn a refusal into a message people can act on. */
  async guard<T>(work: () => Promise<T>, busy = ""): Promise<T | null> {
    try {
      if (busy) this.setStatus(busy, "busy");
      const done = await work();
      // Callers say what happened next. The ones that do not would otherwise
      // leave their own "…" on screen for good, so an unclaimed busy line is
      // handed back to the ordinary six-second timer here.
      if (busy && this.message === busy) this.setStatus(busy);
      return done;
    } catch (error) {
      this.done(errorMessage(error), "error");
      return null;
    }
  }

  /* Deletions cannot go through guard(): a successful DELETE is 204 and
     returns null, which is exactly what guard() returns when it fails. */
  private async remove(path: string): Promise<boolean> {
    try {
      await del(path);
      return true;
    } catch (error) {
      this.done(errorMessage(error), "error");
      return false;
    }
  }

  /* ---------------------------------------------------------- the url hash */

  /* ui1: the selection is the build page's part of the address
     (`#/build?settlement=…&plan=…`, lib/router.svelte.ts), no longer the whole
     hash. A plan can be selected while another view is open -- an event that
     deletes the settlement on screen selects the next one -- and writing the
     hash then replaced that view's name, so a reload opened the planner. The
     router keeps it for this page and writes it only while this page is open. */
  private selectionFromHash(): { settlementId: string | null; planId: string | null } {
    const { query } = router.restOf("build");
    return { settlementId: query.settlement ?? null, planId: query.plan ?? null };
  }

  private rememberSelection(): void {
    if (!this.settlementId || !this.plan) return;
    router.keep("build", { query: { settlement: this.settlementId, plan: this.plan.id } });
  }

  /* ----------------------------------------------------------- settlements */

  async loadSettlements(preferred: { settlementId?: string | null; planId?: string | null } = {}): Promise<void> {
    const { settlements } = await get<SettlementsResponse>("/settlements");
    this.settlements = settlements;
    if (!this.settlementId && settlements.length) {
      const settlement =
        settlements.find((item) => item.id === preferred.settlementId) ?? settlements[0];
      await this.selectSettlement(settlement.id, preferred.planId ?? null);
    }
  }

  async selectSettlement(settlementId: string, preferredPlanId: string | null = null): Promise<void> {
    this.settlementId = settlementId;
    this.selectedKey = null;
    this.terrain = null;
    this.view = { ...this.view, userAdjusted: false };
    const { settlement } = await get<SettlementResponse>(`/settlements/${settlementId}`);
    this.plans = settlement.plans;
    const current = this.plans.find((plan) => plan.id === preferredPlanId) ?? this.plans[0];
    if (current) {
      await this.selectPlan(current.id);
    } else {
      // A settlement with no revisions at all -- the last one was deleted.
      this.plan = null;
      this.plots = [];
      this.builds = [];
      this.compositions = null;
    }
    await this.loadTerrain();
  }

  async loadTerrain(): Promise<void> {
    if (!this.settlementId) return;
    // One character per block is far more than a few hundred pixels of canvas
    // can show, so the server strides it. Asking for full resolution should be
    // a decision, not the default.
    const settlement = this.settlements.find((item) => item.id === this.settlementId);
    const span = settlement ? Math.max(settlement.size[0], settlement.size[1]) : 256;
    const step = Math.max(1, Math.ceil(span / 384));
    this.terrain = await get<Terrain>(`/settlements/${this.settlementId}/terrain?step=${step}`);
  }

  async createSettlement(body: Record<string, unknown>): Promise<void> {
    const created = await this.guard(
      () => post<SettlementResponse>("/settlements", body),
      "surveying…",
    );
    if (!created) return;
    await this.loadSettlements();
    await this.selectSettlement(created.settlement.id);
    this.done("settlement created");
  }

  async deleteSettlement(): Promise<void> {
    const settlement = this.settlement;
    if (!settlement) return;
    if (!(await this.remove(`/settlements/${settlement.id}`))) return;
    this.settlementId = null;
    this.plan = null;
    this.plans = [];
    this.plots = [];
    this.builds = [];
    this.terrain = null;
    await this.loadSettlements();
    this.done(`${settlement.name} deleted`);
  }

  /* ----------------------------------------------------------------- plans */

  async selectPlan(planId: string): Promise<void> {
    const { plan } = await get<PlanResponse>(`/plans/${planId}`);
    this.plan = plan;
    this.plots = plan.plots;
    this.selectedKey = null;
    // A different plan has a different program, so the cached one is dropped
    // rather than shown against the wrong plots.
    this.compositions = null;
    await this.loadBuilds();
    if (this.viewTab === "program") await this.loadProgram();
    this.rememberSelection();
  }

  async refreshPlan(): Promise<void> {
    if (!this.plan) return;
    const { plan } = await get<PlanResponse>(`/plans/${this.plan.id}`);
    this.plan = plan;
    this.plots = plan.plots;
  }

  async newRevision(): Promise<void> {
    if (!this.settlementId) return;
    const created = await this.guard(
      () => post<PlanResponse>(`/settlements/${this.settlementId}/plans`, {
        from_plan_id: this.plan?.id ?? null,
      }),
      "cutting a revision",
    );
    if (!created) return;
    await this.selectSettlement(this.settlementId, created.plan.id);
    this.done(`revision r${created.plan.revision} created`);
  }

  async deletePlan(): Promise<void> {
    const plan = this.plan;
    if (!plan || !this.settlementId) return;
    if (!(await this.remove(`/plans/${plan.id}`))) return;
    this.plan = null;
    await this.selectSettlement(this.settlementId);
    this.done(`revision r${plan.revision} deleted`);
  }

  async reopenPlan(): Promise<void> {
    if (!this.plan || !this.settlementId) return;
    const reopened = await this.guard(
      () => post<PlanResponse & { dequeued: string[] }>(`/plans/${this.plan!.id}/reopen`),
      "reopening…",
    );
    if (!reopened) return;
    const dequeued = reopened.dequeued.length;
    await this.selectSettlement(this.settlementId, reopened.plan.id);
    this.done(
      dequeued
        ? `reopened for editing; ${dequeued} taken back out of the queue`
        : "reopened for editing",
    );
  }

  async solvePlan(): Promise<void> {
    if (!this.plan) return;
    const solved = await this.guard(
      () => post<PlanResponse>(`/plans/${this.plan!.id}/solve`),
      "solving…",
    );
    if (!solved) return;
    this.plan = solved.plan;
    this.plots = solved.plan.plots;
    this.done(`solved, ${solved.plan.unplaced.length} unplaced`);
  }

  async releasePlan(): Promise<void> {
    if (!this.plan || !this.settlementId) return;
    const released = await this.guard(
      () => post<PlanResponse>(`/plans/${this.plan!.id}/release`),
      "releasing…",
    );
    if (!released) return;
    await this.selectSettlement(this.settlementId);
    this.done("released; the worker will start building");
  }

  async undoPlan(): Promise<void> {
    if (!this.plan) return;
    const result = await this.guard(
      () => post<{ undone: string[]; stoppedAt?: string; reason?: string }>(
        `/plans/${this.plan!.id}/undo`,
      ),
      "undoing everything",
    );
    if (!result) return;
    this.done(
      result.stoppedAt
        ? `undid ${result.undone.length}, stopped at ${result.stoppedAt}: ${result.reason}`
        : `undid ${result.undone.length} buildings`,
      result.stoppedAt ? "error" : "",
    );
    await this.refreshPlan();
    await this.loadBuilds();
  }

  async saveBudget(raw: string): Promise<void> {
    if (!this.plan) return;
    const trimmed = raw.trim();
    const updated = await this.guard(
      () => patch<PlanResponse>(`/plans/${this.plan!.id}`, {
        token_budget: trimmed === "" ? null : Number(trimmed),
      }),
      "saving budget",
    );
    if (!updated) return;
    this.plan = updated.plan;
    this.done("budget saved");
  }

  /* Which blocks this plan's buildings may be made of. Saved at once and not
     frozen on release: it holds for the next composition and for every
     building drafted from now on (a Retry), not for what is already drafted. */
  async saveMaterials(level: "any" | "survival"): Promise<boolean> {
    if (!this.plan) return false;
    const updated = await this.guard(
      () => patch<PlanResponse>(`/plans/${this.plan!.id}`, { materials: level }),
      "saving materials",
    );
    if (!updated) return false;
    this.plan = updated.plan;
    this.plots = updated.plan.plots;
    this.done(
      level === "any"
        ? "rare blocks allowed from the next draft on"
        : "survival blocks only from the next draft on",
    );
    return true;
  }

  async saveSeamCap(raw: number): Promise<void> {
    if (!this.plan) return;
    if (!Number.isInteger(raw) || raw < 0 || raw > 16) {
      this.done("seam cap must be a whole number from 0 to 16", "error");
      return;
    }
    const updated = await this.guard(
      () => patch<PlanResponse>(`/plans/${this.plan!.id}`, { blend_margin: raw }),
      "saving seam cap",
    );
    if (!updated) return;
    this.plan = updated.plan;
    this.plots = updated.plan.plots;
    this.done("seam cap saved");
  }

  async saveRoadStyle(style: RoadStyle): Promise<void> {
    if (!this.plan) return;
    const body: Record<string, string | number> = {};
    for (const field of ROAD_STYLE_FIELDS) {
      const raw = String((style as unknown as Record<string, unknown>)[field.key] ?? "").trim();
      if (field.number) {
        const value = Number(raw);
        if (!Number.isInteger(value) || value < 0) {
          this.done(`${field.key} must be a whole number`, "error");
          return;
        }
        body[field.api] = value;
      } else {
        body[field.api] = raw;
      }
    }
    // Every material goes through the composer's own block rule on the server,
    // so a typo comes back as a message rather than as a settlement paved in
    // `minecraft:gravle`.
    const updated = await this.guard(
      () => patch<PlanResponse>(`/plans/${this.plan!.id}`, { road_style: body }),
      "saving road style",
    );
    if (!updated) return;
    this.plan = updated.plan;
    this.plots = updated.plan.plots;
    this.done("road style saved · lay the roads again to apply it");
  }

  applyRoadPreset(name: string, style: RoadStyle): RoadStyle {
    const preset = ROAD_PRESETS[name];
    // "Custom" is the label for a style that matches nothing, not a preset:
    // choosing it should leave the fields exactly as they are.
    if (!preset) return style;
    return { ...style, ...preset } as RoadStyle;
  }

  /* ----------------------------------------------------------------- plots */

  select(key: string | null): void {
    this.selectedKey = key;
    this.showSelectedBuild();
  }

  /* The 3D view follows the plot that is chosen: its newest build that has a
     result, or nothing when it has none yet -- never the building looked at
     before, which under another plot's name would be a wrong picture. A job
     picked in the History overrides this until the next plot is chosen. */
  showSelectedBuild(): void {
    const plot = this.selectedPlot;
    if (!plot) return;
    // `builds` is newest first.
    const build = this.builds.find((item) => item.plotId === plot.id && item.hasResult);
    this.viewerBuildId = build ? build.id : null;
  }

  private replacePlot(plot: Plot): void {
    const index = this.plots.findIndex((item) => item.key === plot.key);
    if (index >= 0) this.plots[index] = plot;
  }

  async addPlot(body: Record<string, unknown>): Promise<void> {
    if (!this.plan) return;
    const created = await this.guard(
      () => post<PlotResponse>(`/plans/${this.plan!.id}/plots`, body),
      "placing…",
    );
    if (!created) return;
    await this.refreshPlan();
    this.select(created.plot.key);
    const placedText = created.plot.placed ? `${created.plot.key} placed` : created.plot.rejection;
    this.setStatus(placedText);
    if (placedText) toast(placedText, created.plot.placed ? "ok" : "warn");
  }

  async savePlot(body: Record<string, unknown>): Promise<void> {
    const key = this.selectedKey;
    if (!key || !this.plan) return;
    const updated = await this.guard(
      () => patch<PlotSavedResponse>(
        `/plans/${this.plan!.id}/plots/${encodeURIComponent(key)}`,
        body,
      ),
      `saving ${key}`,
    );
    if (!updated) return;
    this.replacePlot(updated.plot);
    // Says whether the geometry moved, because changing a prompt must not and
    // changing a size must.
    this.done(updated.resolved ? `${key} saved and re-placed` : `${key} saved`);
    await this.refreshPlan();
  }

  async deletePlot(): Promise<void> {
    const key = this.selectedKey;
    if (!key || !this.plan) return;
    const path = `/plans/${this.plan.id}/plots/${encodeURIComponent(key)}`;
    if (!(await this.remove(path))) return;
    this.selectedKey = null;
    await this.refreshPlan();
    this.done(`${key} removed`);
  }

  async plotAction(action: "redo" | "resolve" | "retry" | "cancel" | "undo", busy: string): Promise<void> {
    const key = this.selectedKey;
    if (!key || !this.plan) return;
    const result = await this.guard(
      () => post<{ restoredBlocks?: number }>(
        `/plans/${this.plan!.id}/plots/${encodeURIComponent(key)}/${action}`,
      ),
      `${busy} ${key}`,
    );
    if (!result) return;
    this.done(
      action === "undo"
        ? `restored ${result.restoredBlocks} blocks`
        : action === "redo"
          ? `${key} placed again, no tokens spent`
          : `${key}: ${action} ok`,
    );
    await this.refreshPlan();
    await this.loadBuilds();
  }

  /* Redo re-places a stored schematic. Without one there is nothing to put
     back and the honest button is Retry, which regenerates and costs tokens. */
  hasStoredResult(plot: Plot): boolean {
    return this.builds.some((build) => build.plotId === plot.id && build.hasResult);
  }

  async compose(body: Record<string, unknown>): Promise<void> {
    if (!this.plan) return;
    const composed = await this.guard(
      () => post<PlanResponse & {
        composition: Composition;
        unplaced: string[];
        notes: string[];
      }>(`/plans/${this.plan!.id}/compose`, body),
      "planning the settlement…",
    );
    if (!composed) return;
    this.plan = composed.plan;
    this.plots = composed.plan.plots;
    this.selectedKey = null;
    // There is a new program to read, so the Program tab must not keep showing
    // the one before it.
    this.compositions = null;
    if (this.viewTab === "program") await this.loadProgram();
    // Notes are not failures -- a harbour in a region with no water, a relation
    // that could not be applied. They are the difference between a surprising
    // map and an explained one, so they get said rather than swallowed.
    const spent = composed.composition.tokens.total;
    const unplaced = composed.unplaced.length;
    const parts = [`${composed.plan.plots.length} buildings, ${spent} tokens`];
    if (unplaced) parts.push(`${unplaced} unplaced`);
    if (composed.notes.length) parts.push(composed.notes[0]);
    this.done(parts.join(" · "), unplaced ? "error" : "");
  }

  /** The settlement's wall as plots: its pieces and a street through each gate. */
  async layWall(): Promise<void> {
    if (!this.plan) return;
    const laid = await this.guard(
      () => post<LayWallResponse>(`/plans/${this.plan!.id}/wall`),
      "laying the wall…",
    );
    if (!laid) return;
    this.plan = laid.plan;
    this.plots = laid.plan.plots;
    const wall = laid.wall;
    const parts = [
      `wall of ${wall.pieces} pieces, ${wall.cells} blocks long`,
      wall.gates.length ? `gates: ${wall.gates.map((gate) => String(gate.side)).join(", ")}` : "no gate",
      ...wall.notes,
    ];
    this.done(parts.join(" · "), wall.notes.length ? "error" : "");
  }

  async layRoads(): Promise<void> {
    if (!this.plan) return;
    const laid = await this.guard(
      () => post<PlanResponse & {
        roads: number;
        bridges: number;
        spans: { drafted: boolean; bridgeable?: boolean }[];
        unpavedWater: number;
        blockedBridges?: string[];
        unroutable: { from: string; to: string }[];
      }>(`/plans/${this.plan!.id}/roads`),
      "routing paths…",
    );
    if (!laid) return;
    this.plan = laid.plan;
    this.plots = laid.plan.plots;
    // Spans and unroutable edges are not failures: a river needs a bridge and a
    // building nothing can reach needs moving. Both are things to be told about
    // rather than to discover as a gap in the finished town.
    const parts = [`${laid.roads} road segments`];
    // Bridges cost tokens: they are buildings, designed by the draft stage.
    if (laid.bridges) parts.push(`${laid.bridges} bridges to generate`);
    // A decked crossing is not a gap: the paver boards it over as part of the
    // road, for no tokens. Two reasons it happens, and the second one is worth
    // saying out loud -- a crossing that earned a bridge and had nowhere to put
    // its box got a boardwalk instead, and moving a building is what turns it
    // back into the bridge it should have been.
    const decked = laid.spans.filter((span) => span.drafted === false);
    const crowded = decked.filter((span) => span.bridgeable === false).length;
    if (decked.length) {
      parts.push(
        crowded
          ? `${decked.length} crossings decked by the road (${crowded} with no room for a bridge)`
          : `${decked.length} crossings decked by the road`,
      );
    }
    if (laid.unpavedWater) parts.push(`${laid.unpavedWater} columns left to the water`);
    const blocked = laid.blockedBridges ?? [];
    // This one really is a gap: no box could be cut around the crossing that
    // misses every building, so nothing was planned for it.
    if (blocked.length) parts.push(`no room for a bridge at: ${blocked.join(", ")}`);
    if (laid.unroutable.length) {
      parts.push(`unreachable: ${laid.unroutable.map((e) => `${e.from}~${e.to}`).join(", ")}`);
    }
    this.done(parts.join(" · "), laid.unroutable.length || blocked.length ? "error" : "");
  }

  /* ---------------------------------------------------------- moving plots */

  /** app.js `scheduleMoveCheck`: debounced, and every stale answer discarded. */
  scheduleMoveCheck(): void {
    const drag = this.drag;
    if (!drag || !this.plan) return;
    if (this.checkTimer) clearTimeout(this.checkTimer);
    drag.valid = null;
    const sequence = (drag.checkSequence ?? 0) + 1;
    drag.checkSequence = sequence;
    this.checkTimer = setTimeout(async () => {
      let checked: { valid: boolean; message?: string; plot?: Plot };
      try {
        checked = await post(
          `/plans/${this.plan!.id}/plots/${encodeURIComponent(drag.key!)}/move/check`,
          { centre: drag.centre },
        );
      } catch (error) {
        checked = { valid: false, message: errorMessage(error) || "placement check failed" };
      }
      if (this.drag !== drag || drag.checkSequence !== sequence) return;
      drag.valid = checked.valid;
      const seam = checked.plot?.effectiveBlendMargin;
      this.setStatus(
        checked.valid
          ? `${drag.key}: buildable${seam == null ? "" : ` · seam ${seam}`}`
          : `${drag.key}: ${checked.message}`,
        checked.valid ? "" : "error",
      );
    }, 120);
  }

  async commitMove(drag: Drag): Promise<void> {
    if (!this.plan || !drag.key) return;
    // A drag is a decision: the server places it exactly there or refuses and
    // names what it hit. Nothing slides quietly to a nearby free spot.
    const updated = await this.guard(
      () => post<PlotResponse>(
        `/plans/${this.plan!.id}/plots/${encodeURIComponent(drag.key!)}/move`,
        { centre: drag.centre },
      ),
      `moving ${drag.key}`,
    );
    if (updated) {
      this.replacePlot(updated.plot);
      this.done(`${drag.key} moved`);
    }
    await this.refreshPlan();
  }

  /* --------------------------------------------------------- drawing roads */

  toggleDrawRoad(): void {
    this.drawRoad = this.drawRoad
      ? null
      : { points: [], hover: null, cells: null, sequence: 0 };
    this.setStatus(
      this.drawRoad
        ? "click each point the road runs through · double-click or Enter to finish · Esc to cancel"
        : "",
    );
  }

  /* Drawing a road is a polyline, not two clicks.
     Two points still mean "you pick the line", which is what it always meant.
     Every point after that is a corner somebody wants the road to actually go
     through, so it is sent as its own leg and the router only has to get from
     one to the next. Ends still snap to a doorway within reach; the points in
     between are left exactly where they were put, or the shape would not be
     the drawn one. */
  async onDrawRoadClick(point: [number, number]): Promise<void> {
    const draw = this.drawRoad;
    if (!draw || !this.plan) return;
    draw.points = [...draw.points, [Math.floor(point[0]), Math.floor(point[1])]];
    draw.hover = null;
    if (draw.points.length < 2) {
      this.setStatus("click the next point · double-click or Enter to finish");
      return;
    }
    await this.checkDrawnRoad();
  }

  /** What the server would build along the points so far, drawn as it goes. */
  private async checkDrawnRoad(): Promise<void> {
    const draw = this.drawRoad;
    if (!draw || !this.plan || draw.points.length < 2) return;
    const sequence = draw.sequence + 1;
    draw.sequence = sequence;
    let checked: { valid: boolean; message: string; cells: [number, number][] };
    try {
      checked = await post(`/plans/${this.plan.id}/roads/draw/check`, {
        points: draw.points,
      });
    } catch (error) {
      checked = { valid: false, message: errorMessage(error), cells: [] };
    }
    // A click while this was in flight has already asked a newer question.
    if (this.drawRoad !== draw || draw.sequence !== sequence) return;
    draw.valid = checked.valid;
    draw.cells = checked.valid ? checked.cells : null;
    this.setStatus(
      checked.valid
        ? `${draw.points.length} points · ${checked.message} · double-click or Enter to finish`
        : checked.message,
      checked.valid ? "" : "error",
    );
  }

  /** Commit what has been drawn. The check already said it can be built. */
  async finishDrawnRoad(): Promise<void> {
    const draw = this.drawRoad;
    if (!draw || !this.plan) return;
    if (draw.points.length < 2) {
      this.done("a road needs at least two points", "error");
      return;
    }
    const added = await this.guard(
      () => post<PlanResponse & { added: string[] }>(`/plans/${this.plan!.id}/roads/draw`, {
        points: draw.points,
      }),
      "drawing the road",
    );
    if (!added) return;
    this.plan = added.plan;
    this.plots = added.plan.plots;
    this.drawRoad = null;
    this.done(`added ${added.added.join(", ")}`);
  }

  /** Take the last point back, so a misclick is not the end of the drawing. */
  undoDrawnPoint(): void {
    const draw = this.drawRoad;
    if (!draw || !draw.points.length) return;
    draw.points = draw.points.slice(0, -1);
    draw.cells = null;
    draw.valid = undefined;
    if (draw.points.length >= 2) void this.checkDrawnRoad();
    else this.setStatus("click the next point · double-click or Enter to finish");
  }

  /* ---------------------------------------------------------------- builds */

  async loadBuilds(): Promise<void> {
    if (!this.plan) return;
    const { builds } = await get<BuildsResponse>(`/plans/${this.plan.id}/builds`);
    this.builds = builds;
    // A build that just finished is what its chosen plot now looks like.
    if (this.viewerBuildId === null) this.showSelectedBuild();
  }

  /* --------------------------------------------------------------- program */

  async loadProgram(): Promise<void> {
    if (!this.plan || this.compositions !== null) return;
    const payload = await this.guard(
      () => get<CompositionsResponse>(`/plans/${this.plan!.id}/compositions`),
    );
    if (!payload) return;
    this.compositions = payload.compositions;
    this.zoneCounts = payload.zoneCounts ?? {};
  }

  setViewTab(tab: ViewTab): void {
    this.viewTab = tab;
    if (tab === "program") void this.loadProgram();
  }

  /* --------------------------------------------------------------- arming */

  async refreshArming(): Promise<void> {
    try {
      this.arming = await get<Arming>("/world/arming");
      this.armingError = "";
    } catch (error) {
      this.arming = null;
      this.armingError = errorMessage(error);
    }
  }

  /* ------------------------------------------------------------------- sse */

  private async reloadEverything(): Promise<void> {
    await this.loadSettlements();
    if (this.plan) await this.refreshPlan();
    await this.loadBuilds();
  }

  connect(): void {
    const url = this.cursor === null ? "/api/events" : `/api/events?last_event_id=${this.cursor}`;
    const source = new EventSource(url);
    this.stream = source;

    source.addEventListener("open", () => (this.streamStatus = "live"));
    source.addEventListener("error", () => (this.streamStatus = "reconnecting"));

    const track = (event: MessageEvent) => {
      if (event.lastEventId) this.cursor = Number(event.lastEventId);
    };

    // The stream is a nudge; the REST endpoints stay the truth. A resync means
    // the server can no longer prove what we missed, so the honest response is
    // to reload rather than to keep believing we are current.
    source.addEventListener("resync", (event) => {
      track(event as MessageEvent);
      this.setStatus("reloading after a gap in the event stream");
      void this.reloadEverything();
    });

    source.addEventListener("plot.updated", (event) => {
      const message = event as MessageEvent<string>;
      track(message);
      const data: PlotUpdatedEvent = JSON.parse(message.data);
      if (data.planId !== this.plan?.id) return;
      const plot = this.plots.find((item) => item.id === data.plotId);
      if (!plot) return;

      // The whole point, in two lines. app.js follows the same two assignments
      // with paintPlotRow, showPlotEditor, recountPlanStatuses and drawMap,
      // because nothing else would notice. Here the row repaints, the editor
      // title follows, the counts re-derive and the map redraws -- and the list
      // is still not rebuilt, so a half-typed prompt survives.
      plot.status = data.status;
      plot.statusDetail = data.detail || "";
    });

    source.addEventListener("build.updated", (event) => {
      const message = event as MessageEvent<string>;
      track(message);
      const data: BuildUpdatedEvent = JSON.parse(message.data);
      if (data.planId !== this.plan?.id) return;
      const build = this.builds.find((item) => item.id === data.buildId);
      if (build) {
        build.stage = data.stage;
        build.detail = data.detail || "";
      } else {
        void this.loadBuilds();
      }
    });

    source.addEventListener("settlement.deleted", (event) => {
      const message = event as MessageEvent<string>;
      track(message);
      // Dropped somewhere else -- another tab, or another operator. Forget it
      // if it is the one on screen and let loadSettlements pick what is left.
      if (JSON.parse(message.data).settlementId === this.settlementId) {
        this.settlementId = null;
        this.plan = null;
      }
      void this.loadSettlements();
    });

    source.addEventListener("plan.deleted", (event) => {
      const message = event as MessageEvent<string>;
      track(message);
      const data = JSON.parse(message.data);
      if (data.settlementId !== this.settlementId) return;
      if (data.planId === this.plan?.id) this.plan = null;
      // selectSettlement re-reads the revisions and falls back to what is left,
      // including to none at all.
      void this.selectSettlement(this.settlementId!);
    });

    for (const type of [
      "plan.updated",
      "plan.released",
      "plan.reopened",
      "plan.finished",
      "plan.undone",
    ]) {
      source.addEventListener(type, (event) => {
        const message = event as MessageEvent<string>;
        track(message);
        if (JSON.parse(message.data).planId !== this.plan?.id) return;
        void this.refreshPlan();
        void this.loadBuilds();
      });
    }

    source.addEventListener("plan.budget_exhausted", (event) => {
      const message = event as MessageEvent<string>;
      track(message);
      const data = JSON.parse(message.data);
      this.setStatus(
        `token budget reached (${data.spent}/${data.budget}); ${data.waiting} is waiting`,
        "error",
      );
    });

    source.addEventListener("plot.blocked", (event) => {
      const message = event as MessageEvent<string>;
      track(message);
      const data = JSON.parse(message.data);
      this.setStatus(`${data.key}: ${data.reason}`, "error");
      void this.refreshArming();
    });

    source.addEventListener("settlement.created", (event) => {
      track(event as MessageEvent);
      void this.loadSettlements();
    });
  }

  disconnect(): void {
    this.stream?.close();
    this.stream = null;
  }

  /* ------------------------------------------------------------------ boot */

  async boot(): Promise<void> {
    await this.guard(() => this.loadSettlements(this.selectionFromHash()));
    this.connect();
    await this.refreshArming();
  }
}

export const planner = new PlannerState();
