<script lang="ts">
  /* One dashboard for both halves of the project: the agents (served by the
     agent process's control service, src/control/ in the agent's repository)
     and the build pipeline's planner (App.svelte, unchanged). The same build is
     served by either: the control service passes /api on to the planner, and
     the planner's own server has no /control, so a page it serves opens on the
     planner exactly as before.

     ui1: the views are named in a sidebar and by the address (`#/agents`,
     `#/usage`, `#/runs`, `#/build`; lib/router.svelte.ts), each view under one
     header of its own. Before, a row of tabs sat above every view's header.

     The planner view is mounted the first time it is opened and then kept, as
     its 3D tab is: mounting it is what boots its event stream, which has no
     business running against a planner that is not there.

     ui2: with the control service there, the page opens on the Overview; the
     settings have a page of their own. */
  import { untrack } from "svelte";
  import { agentsPath, agentsRoute, parseRoute } from "../../../src/control/route";
  import App from "./App.svelte";
  import AgentsApp from "./agents/AgentsApp.svelte";
  import BudgetBadge from "./agents/BudgetBadge.svelte";
  import UsageApp from "./agents/UsageApp.svelte";
  import RunsApp from "./agents/RunsApp.svelte";
  import { control, DETAIL_TABS, OVERVIEW, type DetailTab } from "./agents/control.svelte";
  import { listed } from "./agents/processes";
  import { router, type Page } from "./lib/router.svelte";
  import OverviewPage from "./pages/OverviewPage.svelte";
  import SettingsPage from "./pages/SettingsPage.svelte";
  import ControlPage from "./supervisor/ControlPage.svelte";
  import NoDashboard from "./supervisor/NoDashboard.svelte";
  import { supervisor } from "./supervisor/supervisor.svelte";
  import ConfirmHost from "./ui/ConfirmHost.svelte";
  import Icon, { type IconName } from "./ui/Icon.svelte";
  import PageHeader from "./ui/PageHeader.svelte";
  import Toaster from "./ui/Toaster.svelte";

  interface NavItem {
    page: Page;
    label: string;
    icon: IconName;
    /** Shown by the agent's control service only: the planner's own server has no /control. */
    needsControl: boolean;
  }

  /* "usage" (w9): one overview of what the model calls cost, agents and pipeline.
     "runs" (stats1): the eval runs' statistics, milestones and deaths over every run. */
  const NAV: Array<{ label: string; items: NavItem[] }> = [
    {
      label: "Operate",
      items: [
        { page: "overview", label: "Overview", icon: "home", needsControl: true },
        { page: "control", label: "Control", icon: "control", needsControl: true },
      ],
    },
    {
      label: "Observe",
      items: [
        { page: "agents", label: "Agents", icon: "agents", needsControl: false },
        { page: "runs", label: "Run statistics", icon: "chart", needsControl: true },
        { page: "usage", label: "Usage", icon: "gauge", needsControl: true },
      ],
    },
    { label: "Build", items: [{ page: "build", label: "Build pipeline", icon: "cube", needsControl: false }] },
    { label: "System", items: [{ page: "settings", label: "Settings", icon: "settings", needsControl: true }] },
  ];

  /* What the planner's own server can show: it has no /control, and these need none. */
  const WITHOUT_CONTROL: ReadonlySet<Page> = new Set(["agents", "build", "kit"]);

  const TITLES: Record<Page, string> = {
    overview: "Overview · Voxelborne",
    control: "Control · Voxelborne",
    settings: "Settings · Voxelborne",
    agents: "Agents · Voxelborne",
    usage: "Usage · Voxelborne",
    runs: "Runs · Voxelborne",
    build: "Build pipeline · Voxelborne",
    kit: "UI kit · Voxelborne",
  };

  const FOLDED = "shell.sidebar";
  /* How long the first look at the dashboard may take before the page counts it as not there. */
  const PROBE_LIMIT_MS = 8000;
  /* On the supervisor's page: how long the dashboard's first answer is waited for before the page opens on Control. */
  const DASHBOARD_GRACE_MS = 700;
  const NARROW = "(max-width: 1100px)";

  let plannerEverOpened = $state(false);
  /* null while the first look at /control is under way. */
  let controlHere = $state<boolean | null>(null);
  /* ctl1c: the page is the supervisor's own (its `hello`): Control is open, and with no dashboard
     behind it the agents' views say so instead of being greyed out. */
  let supervisorHere = $state(false);
  /* The agents' view and its part of the address follow each other from here on. */
  let linked = $state(false);
  let arrivalsSeen = 0;
  let folded = $state(readFolded());
  let narrow = $state(window.matchMedia(NARROW).matches);
  const collapsed = $derived(folded || narrow);

  function readFolded(): boolean {
    try {
      return localStorage.getItem(FOLDED) === "folded";
    } catch {
      return false;
    }
  }

  function toggleSidebar() {
    folded = !collapsed;
    try {
      localStorage.setItem(FOLDED, folded ? "folded" : "open");
    } catch {
      // a page without storage opens with the sidebar wide
    }
  }

  const isDetailTab = (tab: string): tab is DetailTab => (DETAIL_TABS as readonly string[]).includes(tab);

  /* `#/agents/<process>/<agent>/<tab>`: shows what the address names. Read once
     at the top: choosing the process empties the selection on the way. */
  async function openAgentsAddress(): Promise<void> {
    const { process, agent, tab } = agentsRoute(router.restOf("agents").path);
    const wanted = process ?? OVERVIEW;
    if (wanted !== control.target) {
      // ag1: the dashboard's own process (npm run control) is no choice of the Agents tab: an old address of it is the overview.
      const known = wanted === OVERVIEW || (control.peers?.processes.some((p) => p.entry.id === wanted && listed(p)) ?? false);
      await control.select(known ? wanted : OVERVIEW);
      const dashboard = !known && (control.peers?.processes.some((p) => p.entry.id === wanted) ?? false);
      if (!known) control.say(dashboard ? "The process this address names is the dashboard's own, with no agents; this is the overview." : "The process this address names has ended; this is the overview.");
    }
    if (agent && control.agents.some((a) => a.name === agent)) control.selected = agent;
    if (tab && isDetailTab(tab)) control.tab = tab;
  }

  $effect(() => {
    let gone = false;
    const media = window.matchMedia(NARROW);
    const onMedia = () => (narrow = media.matches);
    media.addEventListener("change", onMedia);
    /* An address that names the agents' view in full is followed to the
       letter. Any other (none, or one of before ui1) leaves the process
       the store remembered for this tab, as a reload always did. */
    const hash = window.location.hash;
    const named = hash.startsWith("#/") && parseRoute(hash)?.page === "agents";
    let started = false;
    const begin = (here: boolean, sup: boolean): void => {
      if (started || gone) return;
      started = true;
      router.start(here ? "overview" : sup ? "control" : "build", (page) => here || sup || WITHOUT_CONTROL.has(page));
    };
    /* ctl1c, third review: on the supervisor's page the router starts as soon as
       its `hello` answers, so Control opens whatever the dashboard behind it
       does; the probe has a limit of its own. */
    const probeLimit = setTimeout(() => {
      if (gone || controlHere !== null) return;
      controlHere = false;
      begin(false, supervisorHere);
    }, PROBE_LIMIT_MS);
    untrack(() => {
      void supervisor.hello().then((sup) => {
        if (gone) return;
        supervisorHere = sup;
        if (!sup) return;
        /* The supervisor answers first (it is this page's own server). A moment
           for the dashboard behind it, so that an address that names no page
           opens on the Overview when there is one, not on whichever answered
           first; then Control, whatever the dashboard does. */
        if (controlHere !== null) begin(controlHere, true);
        else setTimeout(() => begin(controlHere === true, true), DASHBOARD_GRACE_MS);
      });
      void control.probe().then(async (here) => {
        if (gone) return;
        clearTimeout(probeLimit);
        controlHere = here;
        begin(here, await supervisor.hello());
        if (!here || gone) return;
        if (named) await openAgentsAddress();
        if (gone) return;
        control.connect();
        arrivalsSeen = router.arrivals;
        linked = true;
      });
    });
    return () => {
      gone = true;
      clearTimeout(probeLimit);
      media.removeEventListener("change", onMedia);
      control.disconnect();
    };
  });

  /* An address that arrives later (a link, back, forward, typed in). */
  $effect(() => {
    const arrivals = router.arrivals;
    if (!linked || arrivals === arrivalsSeen) return;
    arrivalsSeen = arrivals;
    if (router.page === "agents") untrack(() => void openAgentsAddress());
  });

  /* What is on screen, written into the address: a reload or a copied link opens the same. */
  $effect(() => {
    if (!linked) return;
    const path = agentsPath(control.target === OVERVIEW ? null : control.target, control.selected, control.tab);
    untrack(() => router.keep("agents", { path }));
  });

  $effect(() => {
    const page = router.page;
    if (page === null) return;
    document.title = TITLES[page];
    if (page === "build") plannerEverOpened = true;
  });

  const scope = $derived(
    controlHere === false
      ? supervisorHere
        ? "no dashboard behind the supervisor"
        : "agent control not at this address"
      : controlHere === null
        ? "connecting"
        : control.target === OVERVIEW
          ? "all servers"
          : (control.process?.server ?? "control service without agents"),
  );
  const scopeColour = $derived(
    controlHere !== true ? "var(--faint)" : control.stream === "live" ? "var(--accent)" : control.stream === "absent" ? "var(--danger)" : "var(--warn)",
  );
  const processes = $derived(control.peers?.processes.length ?? 0);
  const own = $derived(control.peers?.processes.find((p) => p.self) ?? null);
  const elsewhere = $derived(control.ownGone ? control.elsewhere() : []);
</script>

<div class="shell" class:is-collapsed={collapsed}>
  <aside class="sidebar">
    <a class="brand" href={router.href(controlHere === false ? (supervisorHere ? "control" : "build") : "overview")} title="Voxelborne">
      <span class="brand-mark" aria-hidden="true"><i></i><i></i><i></i><i></i></span>
      <span class="brand-text">
        <strong>Voxelborne</strong>
        <span>{controlHere === false && !supervisorHere ? "Planner" : "Agent dashboard"}</span>
      </span>
    </a>

    <nav class="nav" aria-label="Dashboard views">
      {#each NAV as group (group.label)}
        <p class="nav-group"><span>{group.label}</span></p>
        {#each group.items as item (item.page)}
          {#if item.needsControl && controlHere !== true && !supervisorHere}
            <span class="nav-item is-off" aria-disabled="true" title="{item.label}: agent control not at this address">
              <Icon name={item.icon} size={20} />
              <span class="nav-label">{item.label}</span>
            </span>
          {:else}
            <a
              class="nav-item"
              class:is-active={router.page === item.page}
              href={router.href(item.page)}
              aria-current={router.page === item.page ? "page" : undefined}
              title={item.label}
            >
              <Icon name={item.icon} size={20} />
              <span class="nav-label">{item.label}</span>
              {#if item.page === "agents" && controlHere && processes > 0}
                <span class="nav-count" title="{processes} process{processes === 1 ? '' : 'es'} with a dashboard">{processes}</span>
              {/if}
            </a>
          {/if}
        {/each}
      {/each}
    </nav>

    <div class="sidebar-foot">
      <p class="scope" title={controlHere === true ? `${scope} · stream: ${control.stream}` : scope}>
        <i class="scope-dot" style:background={scopeColour}></i>
        <span class="nav-label">{scope}</span>
      </p>
      <button
        class="ghost fold"
        type="button"
        onclick={toggleSidebar}
        disabled={narrow}
        aria-expanded={!collapsed}
        aria-label={collapsed ? "Widen the sidebar" : "Fold the sidebar"}
        title={narrow ? "The window is too narrow for the wide sidebar" : collapsed ? "Widen the sidebar" : "Fold the sidebar"}
      >
        <Icon name="sidebar" />
      </button>
    </div>
  </aside>

  <div class="shell-main">
    <!-- Every view reads through this page's own service: once it has ended, none of them changes any more. -->
    {#if controlHere && control.ownGone && supervisorHere}
      <!-- The supervisor's page: no link, least of all to the box's address, which a container can serve. -->
      <div class="own-gone" role="alert">
        The dashboard behind the supervisor stopped answering, so the agents' views show what they last had. Control works without it.
      </div>
    {:else if controlHere && control.ownGone}
      <div class="own-gone" role="alert">
        This page's process{own ? ` (${own.entry.label})` : ""} has ended, so nothing here changes any more.
        {#if elsewhere.length > 0}
          The same dashboard, with every process:
          {#each elsewhere as other, i (other.url)}{i > 0 ? " · " : " "}<a href={other.url}>{other.label}</a>{/each}.
        {:else}
          <code>npm run control</code> serves it at <a href="http://127.0.0.1:8770/#agents">http://127.0.0.1:8770/</a>.
        {/if}
      </div>
    {/if}
    {#if router.page !== null}
      <div class="view-host" class:is-hidden={router.page !== "agents"}>
        {#if supervisorHere && controlHere === false}
          <NoDashboard title="Agents" />
        {:else}
          <AgentsApp available={controlHere === true} />
        {/if}
      </div>
      {#if controlHere}
        <div class="view-host" class:is-hidden={router.page !== "usage"}>
          <PageHeader title="Usage" note="What the model calls cost: agents, pipeline and eval runs">
            <BudgetBadge />
          </PageHeader>
          <UsageApp visible={router.page === "usage"} />
        </div>
        <div class="view-host" class:is-hidden={router.page !== "runs"}>
          <PageHeader title="Run statistics" note="Milestones and deaths over every eval run" />
          <RunsApp visible={router.page === "runs"} />
        </div>
        <!-- The pages of docs/plans/dashboard-control.md: each is its own file and is there while it is open. -->
        {#if router.page === "overview"}
          <div class="view-host"><OverviewPage /></div>
        {:else if router.page === "control"}
          <div class="view-host"><ControlPage /></div>
        {:else if router.page === "settings"}
          <div class="view-host"><SettingsPage /></div>
        {/if}
      {:else if supervisorHere}
        <!-- Control is the supervisor's own: there whatever the dashboard behind it does (still asked, or none). -->
        {#if router.page === "control"}
          <div class="view-host"><ControlPage /></div>
        {:else if controlHere === false && (router.page === "overview" || router.page === "usage" || router.page === "runs" || router.page === "settings")}
          <div class="view-host"><NoDashboard title={TITLES[router.page].split(" · ")[0]} /></div>
        {/if}
      {/if}
      {#if plannerEverOpened}
        <div class="view-host" class:is-hidden={router.page !== "build"}>
          <App />
        </div>
      {/if}
      {#if router.page === "kit"}
        {#await import("./ui/Kit.svelte") then kit}
          {@const Kit = kit.default}
          <div class="view-host"><Kit /></div>
        {/await}
      {/if}
    {/if}
  </div>
</div>

<ConfirmHost />
<Toaster />

<style>
  .shell {
    flex: 1 1 auto;
    min-height: 0;
    display: grid;
    grid-template-columns: var(--sidebar-w) minmax(0, 1fr);
  }
  .shell.is-collapsed { grid-template-columns: var(--sidebar-w-collapsed) minmax(0, 1fr); }

  .sidebar {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    min-height: 0;
    padding: var(--space-3);
    background: var(--panel);
    border-right: 1px solid var(--line);
    overflow: hidden;
  }

  .brand {
    display: flex;
    align-items: center;
    gap: 12px;
    min-width: 0;
    padding: 6px 8px 12px;
    color: var(--text);
    text-decoration: none;
    border-radius: var(--radius-md);
  }
  /* Four blocks, two of them set: the page's mark, drawn rather than loaded. */
  .brand-mark {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 3px;
    width: 30px;
    height: 30px;
    flex: 0 0 30px;
    padding: 5px;
    border-radius: var(--radius-md);
    background: var(--accent-soft);
    border: 1px solid var(--accent-line);
  }
  .brand-mark i { border-radius: 2px; background: var(--accent); }
  .brand-mark i:nth-child(2), .brand-mark i:nth-child(3) { background: var(--accent-line); }
  .brand-text { display: flex; flex-direction: column; min-width: 0; line-height: 1.25; }
  .brand-text strong { font-size: var(--text-md); font-weight: 600; }
  .brand-text span { font-size: var(--text-xs); color: var(--muted); white-space: nowrap; }

  .nav { display: flex; flex-direction: column; gap: 2px; flex: 1 1 auto; min-height: 0; overflow-y: auto; overflow-x: hidden; }
  .nav-group {
    margin: 14px 10px 6px;
    font-size: var(--text-xs);
    font-weight: 600;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--faint);
    white-space: nowrap;
  }
  .nav-group:first-child { margin-top: 4px; }
  .nav-item {
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 40px;
    padding: 0 10px;
    border: 1px solid transparent;
    border-radius: var(--radius-md);
    color: var(--muted);
    text-decoration: none;
    white-space: nowrap;
  }
  a.nav-item:hover { background: var(--panel-2); color: var(--text); }
  .nav-item.is-active { background: var(--accent-soft); border-color: var(--accent-line); color: var(--text); font-weight: 600; }
  .nav-item.is-active :global(.icon) { color: var(--accent); }
  .nav-item.is-off { opacity: 0.4; cursor: default; }
  .nav-label { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
  .nav-count {
    margin-left: auto;
    min-width: 22px;
    padding: 0 7px;
    border-radius: var(--radius-pill);
    background: var(--panel-3);
    color: var(--text);
    font-size: var(--text-xs);
    font-weight: 600;
    line-height: 20px;
    text-align: center;
  }

  .sidebar-foot {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    padding-top: var(--space-3);
    border-top: 1px solid var(--line);
  }
  .scope {
    display: flex;
    align-items: center;
    gap: 10px;
    flex: 1 1 auto;
    min-width: 0;
    margin: 0;
    padding-left: 8px;
    color: var(--muted);
    font-size: var(--text-xs);
    white-space: nowrap;
  }
  .scope-dot { width: 8px; height: 8px; flex: 0 0 8px; border-radius: 50%; }
  .fold { display: grid; place-items: center; width: 34px; padding: 0; border-color: transparent; color: var(--muted); }

  /* Folded: the icons alone, each still named by its title. */
  .is-collapsed .brand { justify-content: center; padding-inline: 0; }
  .is-collapsed .brand-text,
  .is-collapsed .nav-label,
  .is-collapsed .nav-count { display: none; }
  .is-collapsed .nav-group { margin: 8px 6px; height: 1px; background: var(--line); }
  .is-collapsed .nav-group:first-child { display: none; }
  .is-collapsed .nav-group span { display: none; }
  .is-collapsed .nav-item { justify-content: center; padding: 0; }
  .is-collapsed .sidebar-foot { flex-direction: column; }
  .is-collapsed .scope { flex: 0 0 auto; padding: 4px 0; justify-content: center; }

  .shell-main { display: flex; flex-direction: column; min-width: 0; min-height: 0; }
  .own-gone { flex: 0 0 auto; padding: var(--space-3) var(--space-5); background: var(--danger-soft); border-bottom: 1px solid var(--danger-line); color: var(--text); font-size: var(--text-sm); }
  .own-gone a { color: var(--accent); }
  .own-gone code { background: var(--panel-2); padding: 1px 5px; border-radius: 4px; }
  /* Each app keeps the column layout the page gives it: a topbar, then a main
     that takes the rest. */
  .view-host {
    display: flex;
    flex-direction: column;
    flex: 1 1 auto;
    min-height: 0;
  }
</style>
