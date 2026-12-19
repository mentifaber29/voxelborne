<script lang="ts">
  import ComposeDialog from "./components/ComposeDialog.svelte";
  import HistoryPanel from "./components/HistoryPanel.svelte";
  import InfoTip from "./components/InfoTip.svelte";
  import MapStage from "./components/MapStage.svelte";
  import PlanPanel from "./components/PlanPanel.svelte";
  import PlotDialog from "./components/PlotDialog.svelte";
  import PlotEditor from "./components/PlotEditor.svelte";
  import PlotsPanel from "./components/PlotsPanel.svelte";
  import ProgramStage from "./components/ProgramStage.svelte";
  import RevisionPanel from "./components/RevisionPanel.svelte";
  import SettlementDialog from "./components/SettlementDialog.svelte";
  import SettlementPanel from "./components/SettlementPanel.svelte";
  import ViewerStage from "./components/ViewerStage.svelte";
  import { untrack } from "svelte";
  import { planner, type ViewTab } from "./lib/planner.svelte";
  import type { Build } from "./lib/types";
  import Icon from "./ui/Icon.svelte";

  let settlementDialog = $state<HTMLDialogElement>();
  let composeDialog = $state<HTMLDialogElement>();
  let plotDialog = $state<HTMLDialogElement>();

  /* The 3D tab is mounted the first time it is opened and then kept, which is
     what makes three.js load on demand without throwing the scene away every
     time somebody looks at the map. The map itself stays mounted and is only
     hidden: its canvas measures zero while hidden, which the ResizeObserver in
     MapStage is written to survive. */
  let viewerEverOpened = $state(false);

  /* ui2: each side column folds away for the map, and stays so in this
     browser. Folded, its panels are hidden, not unmounted: a half-typed prompt
     in the plot editor is still there when the column comes back. */
  const FOLD_KEY = "build.folded";
  type Side = "left" | "right";
  let folded = $state<Record<Side, boolean>>(readFolded());

  function readFolded(): Record<Side, boolean> {
    try {
      const saved = JSON.parse(localStorage.getItem(FOLD_KEY) ?? "{}") as Partial<Record<Side, boolean>>;
      return { left: saved.left === true, right: saved.right === true };
    } catch {
      return { left: false, right: false };
    }
  }

  function fold(side: Side) {
    folded = { ...folded, [side]: !folded[side] };
    try {
      localStorage.setItem(FOLD_KEY, JSON.stringify(folded));
    } catch {
      // a page without storage opens with both columns
    }
  }

  const columns = $derived(
    [folded.left ? null : "var(--col-build-left)", "minmax(0, 1fr)", folded.right ? null : "var(--col-build-right)"]
      .filter((c) => c !== null)
      .join(" "),
  );

  $effect(() => {
    // `untrack`, so this stays a mount hook. Without it the effect re-runs if
    // anything boot() touches synchronously is ever made reactive, and booting
    // twice means two event streams and a second settlement load.
    untrack(() => void planner.boot());
    // The arming window expires on its own, so the badge has to age with it
    // rather than showing a number that stopped being true a minute ago.
    const timer = setInterval(() => void planner.refreshArming(), 10_000);
    return () => {
      clearInterval(timer);
      planner.disconnect();
    };
  });

  function setTab(tab: ViewTab) {
    if (tab === "viewer") viewerEverOpened = true;
    planner.setViewTab(tab);
  }

  function openBuild(build: Build) {
    if (!build.hasResult) {
      planner.done(`${build.stage}: nothing generated to look at yet`);
      return;
    }
    viewerEverOpened = true;
    planner.setViewTab("viewer");
    planner.viewerBuildId = build.id;
  }

  const hints: Record<ViewTab, string> = {
    map: "drag a plot to move it · scroll to zoom",
    viewer: "click a plot to see its building, or a job in the History for an earlier build",
    program: "what the planning model was asked, and what it answered",
  };

  // The two blocked cases have different people who can fix them, so the
  // tooltip says which one this is rather than just "not armed".
  const arming = $derived.by(() => {
    if (planner.armingError) {
      return { text: "world: unreachable", cls: "badge-bad", title: planner.armingError };
    }
    const state = planner.arming;
    if (!state) return { text: "world: unknown", cls: "badge-unknown", title: "" };
    return state.armed
      ? {
          text: `world: armed ${state.secondsRemaining}s`,
          cls: "badge-ok",
          title: state.blockedReason || "placement is allowed",
        }
      : {
          text: "world: disarmed",
          cls: "badge-warn",
          title: state.blockedReason || "placement is allowed",
        };
  });
</script>

<header class="topbar">
  <h1>Settlement planner</h1>
  <div class="topbar-status">
    <span class="badge {arming.cls}" title={arming.title}>{arming.text}</span>
    <span class="badge {planner.streamStatus === 'live' ? 'badge-ok' : 'badge-warn'}">
      stream: {planner.streamStatus}
    </span>
    <span
      class="status-line"
      class:is-busy={planner.messageKind === "busy"}
      style:color={planner.messageKind === "error" ? "var(--danger)" : ""}
    >
      {planner.message}
    </span>
  </div>
</header>

<main class="layout build-layout" style:grid-template-columns={columns}>
  <aside class="column column-left" class:is-hidden={folded.left} aria-label="Settlements, revisions and the plan">
    <SettlementPanel onnew={() => settlementDialog?.showModal()} />
    <RevisionPanel />
    <PlanPanel />
  </aside>

  <section class="column column-centre">
    <div class="tabs">
      <button
        class="ghost fold-button"
        type="button"
        onclick={() => fold("left")}
        aria-expanded={!folded.left}
        aria-label={folded.left ? "Show the settlements and the plan" : "Fold the settlements and the plan away"}
        title={folded.left ? "Show the settlements and the plan" : "Fold the settlements and the plan away"}
      ><Icon name={folded.left ? "panel-right" : "panel-left"} /></button>
      {#each [["map", "Map"], ["viewer", "3D preview"], ["program", "Program"]] as [view, label] (view)}
        <button
          class="tab"
          class:is-active={planner.viewTab === view}
          type="button"
          onclick={() => setTab(view as ViewTab)}
        >{label}</button>
      {/each}
      <InfoTip label="Current view information" left>{hints[planner.viewTab]}</InfoTip>
      <button
        class="ghost fold-button fold-right"
        type="button"
        onclick={() => fold("right")}
        aria-expanded={!folded.right}
        aria-label={folded.right ? "Show the plots, the editor and the history" : "Fold the plots, the editor and the history away"}
        title={folded.right ? "Show the plots, the editor and the history" : "Fold the plots, the editor and the history away"}
      ><Icon name={folded.right ? "panel-left" : "panel-right"} /></button>
    </div>

    <div class:is-hidden={planner.viewTab !== "map"} class="stage-host">
      <MapStage />
    </div>
    {#if viewerEverOpened}
      <div class:is-hidden={planner.viewTab !== "viewer"} class="stage-host">
        <ViewerStage />
      </div>
    {/if}
    {#if planner.viewTab === "program"}
      <ProgramStage />
    {/if}
  </section>

  <aside class="column column-right" class:is-hidden={folded.right} aria-label="Plots, the plot editor and the history">
    <PlotsPanel
      onadd={() => plotDialog?.showModal()}
      oncompose={() => composeDialog?.showModal()}
    />
    <PlotEditor />
    <HistoryPanel onopen={openBuild} />
  </aside>
</main>

<SettlementDialog bind:dialog={settlementDialog} />
<ComposeDialog bind:dialog={composeDialog} />
<PlotDialog bind:dialog={plotDialog} />

<style>
  /* The three centre views share one box. `.stage` already fills its parent in
     styles.css; this wrapper is only what gets hidden, so the map keeps its
     canvas and its observer while another tab is on screen. */
  .stage-host {
    display: flex;
    flex: 1 1 auto;
    min-height: 0;
  }
  .stage-host.is-hidden {
    display: none;
  }
  /* A folded column is display:none, so it takes no cell of the grid and the
     map takes its place (the columns are counted in `columns`). */
  .build-layout { gap: var(--space-4); padding: var(--space-4); }
  .fold-button { display: grid; place-items: center; width: var(--control-h); padding: 0; color: var(--muted); }
  .fold-button:hover:not(:disabled) { color: var(--text); }
  .fold-right { margin-left: auto; }

</style>
