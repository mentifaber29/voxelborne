<script lang="ts">
  /* The Control page (docs/plans/dashboard-control.md, stages 3 to 6): where
     servers and agents are put together and started, through the supervisor
     on the PC. Stage 3 built its first part, Servers: the pool's places (16 since pool1),
     started, stopped and configured from here. Stage 4 built Launch (an agent
     or a team, from the description of every option of `npm run agent`) and
     Running (every run in the box, its log, stop and remove). Stage 5 added
     eval and arena runs to Launch, Presets (named runs, started step by step
     after Launch's question) and Activity (what was done from the page). The
     other parts come with their stages and are not shown before.

     The address keeps the part, and the server whose settings or log are open
     (`#/control/servers?server=9&panel=settings`), or the run whose log is open
     (`#/control/running?run=0a1b2c3d4e5f`), or the preset whose start is
     reviewed (`#/control/presets?preset=0a1b2c3d`, where the Overview's quick
     starts lead).

     ctl1b: the page acts on the supervisor only once this browser is paired.
     `#/control/pair/<code>` (the link the supervisor prints) puts its code into
     the pairing field and waits for the person's click: a page elsewhere can
     send the browser to such an address, and must not spend a code's tries.
     The code leaves the address at once. */
  import { router } from "../lib/router.svelte";
  import Badge from "../ui/Badge.svelte";
  import EmptyState from "../ui/EmptyState.svelte";
  import Icon from "../ui/Icon.svelte";
  import PageHeader from "../ui/PageHeader.svelte";
  import Tabs from "../ui/Tabs.svelte";
  import { ask } from "../ui/confirm.svelte";
  import { toast } from "../ui/toast.svelte";
  import ActivityList from "./ActivityList.svelte";
  import BoxCard from "./BoxCard.svelte";
  import ChecksPanel from "./ChecksPanel.svelte";
  import ServicesPanel from "./ServicesPanel.svelte";
  import LaunchForm from "./LaunchForm.svelte";
  import PresetsPanel from "./PresetsPanel.svelte";
  import RecordingsPanel from "./RecordingsPanel.svelte";
  import LogsPanel from "./LogsPanel.svelte";
  import PairPanel from "./PairPanel.svelte";
  import RunLogsPanel from "./RunLogsPanel.svelte";
  import RunningList from "./RunningList.svelte";
  import ServerCard from "./ServerCard.svelte";
  import SettingsPanel from "./SettingsPanel.svelte";
  import { isUp, remakeText } from "./describe";
  import { supervisor } from "./supervisor.svelte";
  import type { ServerView } from "./types";

  type Part = "servers" | "launch" | "running" | "presets" | "checks" | "services" | "activity";
  type Panel = "settings" | "logs" | "recordings";
  const PARTS: readonly Part[] = ["servers", "launch", "running", "presets", "checks", "services", "activity"];
  /* A preset's id as the supervisor gives it: 8 hex digits. */
  const PRESET_ID = /^[0-9a-f]{8}$/;
  /* A run's id as the supervisor gives it: its own 12 hex digits, or "c-" and a container's first 12. */
  const RUN_ID = /^(?:[0-9a-f]{12}|c-[0-9a-f]{12})$/;

  let part = $state<Part>("servers");
  let open = $state<{ n: number; panel: Panel } | null>(null);
  let openRun = $state<string | null>(null);
  let openPreset = $state<string | null>(null);
  let arrivalsSeen = -1;
  /* A code from the address, taken out of it at once; it fills the pairing field, nothing more. */
  let linkCode = $state<string | null>(null);

  /* The address as it was left or followed: read when it arrives, written when it changes here. */
  $effect.pre(() => {
    if (router.arrivals === arrivalsSeen) return;
    arrivalsSeen = router.arrivals;
    const rest = router.restOf("control");
    if (rest.path[0] === "pair" && rest.path[1]) linkCode = rest.path[1].slice(0, 32);
    part = PARTS.find((p) => p === rest.path[0]) ?? "servers";
    const n = Number(rest.query.server);
    const panel = rest.query.panel;
    // Any whole number from 1: a panel opens only for a server the pool lists (openServer), so the pool's size is the supervisor's alone (pool1).
    open = part === "servers" && Number.isInteger(n) && n >= 1 && (panel === "settings" || panel === "logs" || panel === "recordings") ? { n, panel } : null;
    const run = rest.query.run;
    openRun = part === "running" && typeof run === "string" && RUN_ID.test(run) ? run : null;
    const preset = rest.query.preset;
    openPreset = part === "presets" && typeof preset === "string" && PRESET_ID.test(preset) ? preset : null;
  });

  $effect(() => {
    const query: Record<string, string> =
      part === "servers" && open ? { server: String(open.n), panel: open.panel } : part === "running" && openRun ? { run: openRun } : part === "presets" && openPreset ? { preset: openPreset } : {};
    router.keep("control", { path: [part], query });
  });

  $effect(() => supervisor.watch());
  /* Stage 7: Running shows the box's card while the box is not up: its state is asked while Running is open. */
  $effect(() => (part === "running" ? supervisor.need("box") : undefined));
  /* Stage 7: a server card says when this supervisor's world API observes it. */
  $effect(() => (part === "servers" ? supervisor.need("programs") : undefined));
  const observing = $derived(supervisor.programs?.programs.find((p) => p.id === "world-api")?.observing ?? null);

  /* A paired browser has no use for a link's code: said, and dropped. */
  $effect(() => {
    if (linkCode && supervisor.paired && !supervisor.needsPairing) {
      linkCode = null;
      toast("This browser is paired already; the link's code was not used", "info");
    }
  });

  async function unpair(): Promise<void> {
    const yes = await ask({
      title: "Unpair this browser?",
      body: "Its key is dropped here and the supervisor forgets it. To act on the servers again, pair it with a new code.",
      confirm: "Unpair",
      danger: true,
    });
    if (!yes) return;
    const answer = await supervisor.unpair();
    toast(answer.ok ? "This browser is no longer paired" : `The key is dropped here; the supervisor said: ${answer.detail}`, answer.ok ? "ok" : "warn");
  }

  const pool = $derived(supervisor.pool);
  const readOnly = $derived(supervisor.readOnly);
  const up = $derived(pool?.servers.filter(isUp).length ?? 0);
  const openServer = $derived(open && pool ? (pool.servers.find((s) => s.n === open?.n) ?? null) : null);
  const runs = $derived(supervisor.runs);
  const running = $derived(runs?.runs.filter((r) => r.state === "running" || r.state === "starting" || r.state === "stopping").length ?? 0);
  const shownRun = $derived(openRun && runs ? (runs.runs.find((r) => r.id === openRun) ?? null) : null);

  function launched(id: string): void {
    part = "running";
    openRun = id;
  }

  function toggleRun(id: string): void {
    openRun = openRun === id ? null : id;
  }

  /* A run's end, said once when it comes in (the supervisor's own runs, and a stop that failed). */
  const runSeen = new Map<string, string>();
  let runsPrimed = false;
  $effect(() => {
    const list = runs?.runs;
    if (!list) return;
    for (const run of list) {
      const key = `${run.state}|${run.last?.at ?? ""}`;
      const before = runSeen.get(run.id);
      runSeen.set(run.id, key);
      if (!runsPrimed || before === key) continue;
      if (run.ours && run.state === "running" && before?.startsWith("starting")) toast(`Run ${run.id} is up: ${run.what}`, "ok");
      else if (run.ours && run.state === "ended" && before && !before.startsWith("ended")) toast(`Run ${run.id} ended (${run.ended})`, run.exitCode === 0 ? "ok" : "warn");
      else if (run.state === "failed" && before !== key) toast(`Run ${run.id} did not start: ${run.ended}`, "error");
      if (run.last && !run.last.ok && !(before ?? "").endsWith(run.last.at)) toast(`Run ${run.id}: ${run.last.action} failed. ${run.last.message}`, "error");
    }
    runsPrimed = true;
  });

  function toggle(n: number, panel: Panel): void {
    open = open?.n === n && open.panel === panel ? null : { n, panel };
  }

  async function start(server: ServerView): Promise<void> {
    const answer = await supervisor.act(server.n, "start");
    // What the card said before the click, said once more with it (ctl1d).
    const remade = !!server.container && !server.foreignWorld && server.remake?.differs === true;
    if (answer.ok) toast(remade ? `Server ${server.n} is starting; its container is made again, its world stays` : server.worldExists ? `Server ${server.n} is starting` : `Server ${server.n} is starting; a new world takes a few minutes`, "ok");
    else toast(`Server ${server.n} not started: ${answer.detail}`, "error");
  }

  /** "In use by <job>": a stop or a restart cuts its run off, so the question says so and the answer forces it. */
  function holderLine(server: ServerView): string {
    if (server.lock.state === "unreadable") return "Its lock file cannot be read, so whether a run uses it is not known. ";
    return server.lock.state === "held" ? `It is in use by ${server.lock.job ?? "a job"} (pid ${server.lock.pid}): that run loses its server. ` : "";
  }

  /* Stage 6: a new world from the seed, as the owner's coordinator makes one before a full run. The question
     names what goes (an older world.prev, for good) and what stays; a server a job holds is never reset. */
  async function resetWorld(server: ServerView): Promise<void> {
    if (server.lock.state === "held") {
      toast(`Server ${server.n} is in use by ${server.lock.job ?? "a job"}: its world is not reset while it is`, "warn");
      return;
    }
    const older = server.previousWorld
      ? `The world.prev there now (the world as it was on ${new Date(server.previousWorld.modifiedAt).toLocaleString()}) is deleted for good: that cannot be undone. `
      : "There is no world.prev yet, so nothing is deleted. ";
    const up = isUp(server) ? "It is stopped and its container removed; players on it are disconnected. " : "";
    const remade = server.remake?.differs || server.pending.length > 0 ? " Its container is made again from today's compose.yaml with the saved settings." : "";
    const yes = await ask({
      title: `Reset server ${server.n}'s world?`,
      body: `${up}Its world moves aside as world.prev, and the server starts again with a new world ${server.wanted.seed ? `from its seed (${server.wanted.seed})` : "of a random seed (it has none set)"}; that takes a few minutes. ${older}What stays: server.properties, its mods and their settings, ServerReplay's recordings, its logs.${remade}`,
      confirm: server.previousWorld ? "Reset, deleting the older world.prev" : "Reset the world",
      danger: true,
    });
    if (!yes) return;
    const answer = await supervisor.reset(server.n, server.previousWorld?.modifiedAt ?? null);
    if (answer.ok) toast(`Server ${server.n}: its world is being reset`, "ok");
    else toast(`Server ${server.n}: not reset: ${answer.detail}`, "error");
  }

  /** A held lock, or one that cannot be read: the action is sent with force once it is confirmed. */
  const needsForce = (server: ServerView): boolean => server.lock.state === "held" || server.lock.state === "unreadable";

  async function stop(server: ServerView): Promise<void> {
    const held = needsForce(server);
    const yes = await ask({
      title: `Stop server ${server.n}?`,
      body: `${holderLine(server)}Its container is removed; its world stays on the disk and is there at its next start.${server.recordings.length > 0 ? " The recording under way ends with it: ServerReplay saves it at the stop." : ""}`,
      confirm: held ? "Stop it anyway" : "Stop server",
      danger: true,
    });
    if (!yes) return;
    const answer = await supervisor.act(server.n, "stop", held);
    if (answer.ok) toast(`Server ${server.n} is stopping`, "ok");
    else toast(`Server ${server.n} not stopped: ${answer.detail}`, "error");
  }

  async function apply(server: ServerView): Promise<void> {
    const held = needsForce(server);
    const changes = remakeText(server) ?? "its settings";
    const yes = await ask({
      title: `Restart server ${server.n}?`,
      body: `${holderLine(server)}It applies ${changes}: its container is made again from today's compose.yaml with the saved settings; its world stays. Players on it are disconnected.`,
      confirm: held ? "Restart it anyway" : "Restart server",
      danger: true,
    });
    if (!yes) return;
    const answer = await supervisor.act(server.n, "apply", held);
    if (answer.ok) toast(`Server ${server.n} is restarting with its settings`, "ok");
    else toast(`Server ${server.n} not restarted: ${answer.detail}`, "error");
  }

  /* An action's end, said once when it comes in; the ends the first look finds were before this page. */
  const told = new Map<number, string>();
  let primed = false;
  $effect(() => {
    const servers = pool?.servers;
    if (!servers) return;
    for (const server of servers) {
      const last = server.last;
      if (!last || told.get(server.n) === last.at) continue;
      told.set(server.n, last.at);
      if (!primed) continue;
      toast(last.ok ? last.message.replace(/^server/, "Server") : `Server ${server.n}: ${last.action} failed. ${last.message}`, last.ok ? "ok" : "error");
    }
    primed = true;
  });
</script>

<PageHeader title="Control" note="Servers and agents, put together and started from here">
  {#if readOnly}<Badge tone="warn" title="CONTROL_READONLY=on">read-only</Badge>{/if}
  {#if supervisor.unreachable}
    <Badge tone="bad" dot>no supervisor</Badge>
  {:else if pool}
    <Badge tone="info" title="This browser holds a key the supervisor knows">paired</Badge>
    <button type="button" class="ghost small" onclick={() => void unpair()}>Unpair</button>
    <Badge tone="ok" dot title="Docker has {(pool.docker.memoryBytes / 1024 ** 3).toFixed(1)} GiB, room for {pool.docker.fits} servers">{up} of {pool.servers.length} up</Badge>
  {/if}
  <button type="button" class="ghost" aria-label="Refresh" onclick={() => void supervisor.refresh()}><Icon name="refresh" size={16} /></button>
</PageHeader>

<main class="page">
  <Tabs
    label="Parts of the Control page"
    items={[
      { id: "servers", label: "Servers", count: pool ? up : undefined },
      { id: "launch", label: "Launch" },
      { id: "running", label: "Running", count: runs ? running : undefined },
      { id: "presets", label: "Presets", count: supervisor.presets ? supervisor.presets.presets.length : undefined },
      { id: "checks", label: "Checks" },
      { id: "services", label: "Services" },
      { id: "activity", label: "Activity" },
    ]}
    bind:value={part}
  />

  {#if supervisor.here === false}
    <!-- ctl1c: a control service's page. The Control page is the supervisor's own; nothing goes to it from here. -->
    <EmptyState icon="control" title="Control lives at the supervisor">
      <p>
        Servers are started, stopped and configured on the supervisor's own page on this PC, which only a browser paired there
        can act on. {#if !supervisor.elsewhere}Start it in the repository with <code>npm run supervisor</code>.{/if}
      </p>
      {#snippet actions()}
        {#if supervisor.elsewhere}
          <a class="button primary with-icon" href={supervisor.elsewhere}><Icon name="external" size={16} /> Open {supervisor.elsewhere.replace(/\/#\/control$/, "/")}</a>
        {/if}
      {/snippet}
    </EmptyState>
  {:else if supervisor.unreachable && !pool}
    <EmptyState icon="server" title="The supervisor does not answer">
      <p>Servers are started and stopped by the supervisor, a process on this PC. Start it in the repository with <code>npm run supervisor</code>, then try again.</p>
      <p class="detail">{supervisor.unreachable}</p>
      {#snippet actions()}
        <button type="button" class="primary with-icon" onclick={() => void supervisor.refresh()}><Icon name="refresh" size={16} /> Try again</button>
      {/snippet}
    </EmptyState>
  {:else if supervisor.needsPairing && !pool}
    <PairPanel {readOnly} offered={linkCode} />
  {:else if supervisor.loading && !pool}
    <p class="quiet">Asking the supervisor…</p>
  {:else if pool}
    {#if supervisor.unreachable}
      <p class="notice bad"><Icon name="alert" size={16} /> The supervisor stopped answering; this is the pool as it was at {new Date(pool.at).toLocaleTimeString()}. {supervisor.unreachable}</p>
    {/if}
    {#if part === "launch"}
      <LaunchForm {pool} {runs} {readOnly} onlaunched={launched} />
    {:else if part === "running"}
      <!-- Stage 7: a run needs the box; while it is not up (or being started or stopped) its card is here. -->
      {#if supervisor.box && (supervisor.box.state !== "up" || supervisor.box.busy)}<BoxCard {readOnly} />{/if}
      {#if openRun && shownRun}
        <RunLogsPanel id={openRun} title={shownRun.ours ? `Run ${shownRun.id}` : "Another's run"} running={shownRun.state === "running" || shownRun.state === "stopping"} onclose={() => (openRun = null)} />
      {/if}
      <RunningList {runs} problem={supervisor.runsProblem} {readOnly} open={openRun} onlogs={toggleRun} />
    {:else if part === "presets"}
      <PresetsPanel {readOnly} selected={openPreset} onselect={(id) => (openPreset = id)} onrun={launched} />
    {:else if part === "checks"}
      <ChecksPanel {readOnly} />
    {:else if part === "services"}
      <ServicesPanel {readOnly} />
    {:else if part === "activity"}
      <ActivityList />
    {:else}
    {#each pool.problems as problem (problem)}
      <p class="notice warn"><Icon name="alert" size={16} /> {problem}</p>
    {/each}

    {#if open && openServer}
      {#if open.panel === "settings"}
        <SettingsPanel server={openServer} {pool} {readOnly} onapply={() => void apply(openServer)} onclose={() => (open = null)} />
      {:else if open.panel === "recordings"}
        <RecordingsPanel server={openServer} {readOnly} onclose={() => (open = null)} />
      {:else}
        <LogsPanel n={open.n} onclose={() => (open = null)} />
      {/if}
    {/if}

    <section class="grid" aria-label="The pool's servers">
      {#each pool.servers as server (server.n)}
        <ServerCard
          {server}
          {readOnly}
          selected={open?.n === server.n}
          onstart={() => void start(server)}
          onstop={() => void stop(server)}
          onapply={() => void apply(server)}
          onlogs={() => toggle(server.n, "logs")}
          onconfigure={() => toggle(server.n, "settings")}
          onreset={() => void resetWorld(server)}
          onrecordings={() => toggle(server.n, "recordings")}
          observed={observing === server.n}
        />
      {/each}
    </section>

    <p class="quiet">
      Docker has {(pool.docker.memoryBytes / 1024 ** 3).toFixed(1)} GiB, room for {pool.docker.fits} servers at {(pool.docker.serverBytes / 1024 ** 3).toFixed(1)} GiB each. Settings are kept in
      <code>{pool.settingsFile}</code>; a server without its own has today's (.env and compose.yaml).
    </p>
    {/if}
  {/if}
</main>

<style>
  .page { flex: 1 1 auto; min-height: 0; overflow-y: auto; padding: var(--space-5); display: flex; flex-direction: column; gap: var(--space-5); }
  /* The page scrolls as a whole: nothing in it is squeezed to make room. */
  .page > :global(*) { flex-shrink: 0; }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(var(--col-right), 1fr)); gap: var(--space-4); }
  .quiet { margin: 0; color: var(--muted); font-size: var(--text-sm); }
  .detail { margin-top: var(--space-2) !important; color: var(--faint); font-size: var(--text-sm); }
  .notice { display: flex; align-items: flex-start; gap: var(--space-2); margin: 0; font-size: var(--text-sm); min-width: 0; overflow-wrap: anywhere; }
  .notice.warn { color: var(--warn); }
  .notice.bad { color: var(--danger); }
  code { font-size: var(--text-xs); }
  .with-icon { display: inline-flex; align-items: center; gap: var(--space-2); }
  /* A link that reads as the page's primary button (app.css styles buttons, not links). */
  a.button {
    min-height: var(--control-h);
    padding: 0 var(--space-4);
    border: 1px solid var(--primary-line);
    border-radius: var(--radius-md);
    background: var(--primary-bg);
    color: var(--text);
    text-decoration: none;
  }
  a.button:hover { background: var(--primary-bg-hover); }
</style>
