<script lang="ts">
  /* Running (stage 4): every run container of the box, the supervisor's own
     and others' (a run the coordinator started with `npm run box -- ...`),
     with its state, server, bots and age; a link that opens it in Agents when
     the dashboard lists its process; its log; Stop, asked first (another's run
     names whose it is and needs "anyway"); Remove for one that ended.
     Stage 5: an eval or an arena run says what it is (its scenario, its
     agent, run i of n from its log), and a start under way what it waits for
     (the CPU gate, the build, the difficulty). */
  import { formatRoute } from "../../../../src/control/route";
  import { control } from "../agents/control.svelte";
  import { ago } from "../agents/format";
  import Badge from "../ui/Badge.svelte";
  import Card from "../ui/Card.svelte";
  import EmptyState from "../ui/EmptyState.svelte";
  import Icon from "../ui/Icon.svelte";
  import { ask } from "../ui/confirm.svelte";
  import { toast } from "../ui/toast.svelte";
  import type { Tone } from "../ui/tone";
  import { supervisor } from "./supervisor.svelte";
  import { duration } from "./runText";
  import type { RunState, RunView, RunsView } from "./types";

  let { runs, problem, readOnly, open, onlogs }: {
    runs: RunsView | null;
    problem: string | null;
    readOnly: boolean;
    /** The run whose log is open below. */
    open: string | null;
    onlogs: (id: string) => void;
  } = $props();

  const STATES: Record<RunState, { label: string; tone: Tone }> = {
    starting: { label: "starting", tone: "info" },
    running: { label: "running", tone: "ok" },
    stopping: { label: "stopping", tone: "warn" },
    ended: { label: "ended", tone: "neutral" },
    failed: { label: "never started", tone: "bad" },
  };

  const live = $derived(runs?.runs.filter((r) => r.state !== "ended" && r.state !== "failed") ?? []);
  const done = $derived(runs?.runs.filter((r) => r.state === "ended" || r.state === "failed") ?? []);

  const when = (iso: string | null): string => (iso ? ago(Date.parse(iso), control.tick || Date.now()) : "—");

  /* The process the dashboard lists for a run: on its server, of an agent or an eval, started after the run. */
  function processOf(run: RunView): string | null {
    if (run.server === null || run.state !== "running") return null;
    const since = Date.parse(run.startedAt ?? run.createdAt ?? "") - 60_000;
    const candidates = (control.peers?.processes ?? []).filter(
      (p) => p.entry.server?.pool === run.server && p.entry.kind !== "control" && (!Number.isFinite(since) || p.entry.startedAt >= since),
    );
    const named = candidates.find((p) => run.bots.length > 0 && run.bots.every((b) => p.entry.label.includes(b)));
    const chosen = named ?? (candidates.length === 1 ? candidates[0] : null);
    return chosen ? formatRoute({ page: "agents", path: [chosen.entry.id] }) : null;
  }

  async function stop(run: RunView): Promise<void> {
    const yes = await ask(
      run.ours
        ? {
            title: `Stop run ${run.id}?`,
            // fw3: a run in a world of its own holds no pool server's lock; its server goes with it.
            body: run.ownWorld
              ? `${run.what}. The eval gets Ctrl-C and ends within 30 s; then the supervisor removes the server it made for the run${run.ownWorld.seed ? ", and keeps its world beside the run's trace" : ""}.`
              : `${run.what}. Its agents get Ctrl-C: each ends its task (it stays in the queue and goes on at the next start) and the server's lock is freed, within 30 s.`,
            confirm: "Stop run",
            danger: true,
          }
        : {
            title: "Stop a run that is not this page's?",
            body: `This run was started outside the supervisor, most likely by npm run box (an eval run of the coordinator, perhaps): ${run.what}. Stopping it ends someone else's work; its agents get Ctrl-C.`,
            confirm: "Stop it anyway",
            danger: true,
          },
    );
    if (!yes) return;
    const answer = await supervisor.runAction(run.id, "stop", !run.ours);
    if (answer.ok && answer.value) toast(answer.value.message.replace(/^run/, "Run"), "ok");
    else toast(`Run ${run.id} not stopped: ${answer.detail}`, "error");
  }

  /* "run 2 of 3" while it runs, "2 of 3 runs ended" after. */
  function progressText(run: RunView): string | null {
    const p = run.progress;
    if (!p) return run.eval ? `${run.eval.runs} run${run.eval.runs === 1 ? "" : "s"}` : null;
    if (run.state === "running" || run.state === "stopping") return `run ${Math.min(p.done + 1, p.of)} of ${p.of}${p.done > 0 ? ` (${p.done} ended)` : ""}`;
    return `${p.done} of ${p.of} run${p.of === 1 ? "" : "s"} ended`;
  }

  async function cancel(run: RunView): Promise<void> {
    const yes = await ask({
      title: `Cancel the start of run ${run.id}?`,
      body: `${run.what}. No container is made for it; a wait for the CPU gate ends at once, an image build under way runs to its end.`,
      confirm: "Cancel the start",
      danger: true,
    });
    if (!yes) return;
    const answer = await supervisor.cancelRun(run.id);
    if (answer.ok && answer.value) toast(answer.value.message.replace(/^run/, "Run"), "ok");
    else toast(`Run ${run.id}'s start not cancelled: ${answer.detail}`, "error");
  }

  /* A lock a process of the box left behind: asked first, and the supervisor checks it again at the moment it acts. */
  async function clearLock(lock: { server: number; job: string; since: string | null; startClears: boolean }): Promise<void> {
    const yes = await ask({
      title: `Clear server ${lock.server}'s lock?`,
      body:
        `It is held by a process of the box (${lock.job}${lock.since ? `, since ${new Date(lock.since).toLocaleString()}` : ""}), but no run container of the box is, or may be, on server ${lock.server}: ` +
        "most likely a run that was killed after its grace period or by memory. Only that lock file is removed, and only if it still says the same when the supervisor looks again.",
      confirm: "Clear the lock",
      danger: true,
    });
    if (!yes) return;
    const answer = await supervisor.clearBoxLock(lock.server);
    if (answer.ok && answer.value) toast(answer.value.message.replace(/^server/, "Server"), "ok");
    else toast(`Not cleared: ${answer.detail}`, "error");
  }

  async function remove(run: RunView): Promise<void> {
    const yes = await ask(
      run.ours
        ? { title: `Remove run ${run.id}?`, body: "Its container goes, and its log with it. The traces it wrote under runs/ and the agents' memory stay.", confirm: "Remove run", danger: true }
        : { title: "Remove a run that is not this page's?", body: `This ended run was started outside the supervisor: ${run.what}. Its container and its log go.`, confirm: "Remove it anyway", danger: true },
    );
    if (!yes) return;
    const answer = await supervisor.runAction(run.id, "remove", !run.ours);
    if (answer.ok && answer.value) toast(answer.value.message.replace(/^run/, "Run"), "ok");
    else toast(`Run ${run.id} not removed: ${answer.detail}`, "error");
  }
</script>

{#snippet item(run: RunView)}
  {@const state = STATES[run.state]}
  {@const agents = processOf(run)}
  <div class="run" class:is-selected={open === run.id}>
    <Card title={run.ours ? `Run ${run.id}` : run.otherSupervisor ? "Another supervisor's run" : "Another's run"} note={run.ownWorld ? `a new world${run.ownWorld.testServer !== null ? `, test server ${run.ownWorld.testServer}` : ""}${run.ownWorld.seed ? `, seed ${run.ownWorld.seed}` : ""}` : run.server !== null ? `server ${run.server}` : "server not known"}>
      {#snippet actions()}
        {#if run.kind === "team"}<Badge tone="info">team</Badge>{/if}
        {#if run.eval}<Badge tone="info">{run.eval.arena ? "arena" : "eval"}</Badge>{/if}
        {#if !run.ours}<Badge tone="warn" title="Started outside the supervisor: stopped or removed only after a question">not this page's</Badge>{/if}
        <Badge tone={state.tone} dot>{state.label}</Badge>
      {/snippet}
      <p class="what" title={run.what}>{run.what}</p>
      {#each (runs?.recordings ?? []).filter((r) => r.run === run.id) as rec (rec.name)}
        <!-- ctl4's review, point 3g: a run's recording, and why its stop waits. -->
        <p class="what">ServerReplay: {rec.state === "recording" ? "recording" : rec.state === "unknown" ? "may be recording" : rec.state === "stopping" ? "still recording, its stop is due" : "its stop was not confirmed"} since {new Date(rec.since).toLocaleTimeString("en-GB", { hour12: false })}{rec.waiting ? `: ${rec.waiting}` : ""}</p>
      {/each}
      <dl class="details">
        {#if run.eval}
          <dt>{run.eval.arena ? "Arena" : "Scenario"}</dt>
          <dd>{run.eval.arena ? `${run.eval.arena} (${run.eval.scenario})` : run.eval.scenario}, agent {run.eval.agent}</dd>
          <dt>Runs</dt>
          <dd>{progressText(run)}</dd>
          {#if run.eval.maxSeconds !== null}
            <dt>Limits</dt>
            <dd>{duration(run.eval.maxSeconds)}{run.eval.maxCalls !== null ? `, ${run.eval.maxCalls.toLocaleString("en-GB")} calls` : ""} per run; not stopped by the budget's limit</dd>
          {/if}
        {/if}
        {#if run.phase}
          <dt>Now</dt>
          <dd>{run.phase}</dd>
        {/if}
        {#if run.bots.length > 0}
          <dt>Bots</dt>
          <dd>{run.bots.join(", ")}</dd>
        {/if}
        <dt>{run.state === "ended" ? "Ran" : "Since"}</dt>
        <dd>
          {#if run.startedAt}started {when(run.startedAt)}{:else}asked {when(run.createdAt)}{/if}{#if run.endedAt}, ended {when(run.endedAt)}{/if}
        </dd>
        {#if run.ended}
          <dt>{run.state === "failed" ? "Why" : "Ended"}</dt>
          <dd class:bad={run.state === "failed" || (run.exitCode !== null && run.exitCode !== 0)}>{run.ended}</dd>
        {/if}
        <dt>Asked by</dt>
        <dd>{run.ours ? (run.by ?? "this supervisor") : run.otherSupervisor ? `another supervisor (${run.otherSupervisor}${run.by ? `, ${run.by}` : ""})` : "outside the supervisor (npm run box, or docker)"}</dd>
        {#if run.container}
          <dt>Container</dt>
          <dd class="mono">{run.container}</dd>
        {/if}
        {#if run.command}
          <dt>Command</dt>
          <dd class="mono">{run.command}</dd>
        {/if}
      </dl>
      {#if run.last && !run.last.ok}
        <p class="notice bad"><Icon name="alert" size={16} /> {run.last.action} failed: {run.last.message}</p>
      {/if}
      <div class="buttons">
        {#if agents}
          <a class="button with-icon" href={agents}><Icon name="agents" size={16} /> Open in Agents</a>
        {/if}
        <button type="button" class="ghost" disabled={!run.container && run.state !== "failed"} onclick={() => onlogs(run.id)}><Icon name="list" size={16} /> Logs</button>
        {#if run.cancellable}
          <button type="button" class="danger" disabled={readOnly} onclick={() => void cancel(run)}><Icon name="close" size={16} /> Cancel start</button>
        {:else if run.state === "running"}
          <button type="button" class="danger" disabled={readOnly} onclick={() => void stop(run)}><Icon name="stop" size={16} /> Stop</button>
        {:else if run.state === "ended" || run.state === "failed"}
          <button type="button" class="ghost" disabled={readOnly} onclick={() => void remove(run)}><Icon name="trash" size={16} /> Remove</button>
        {/if}
      </div>
    </Card>
  </div>
{/snippet}

{#if problem && !runs}
  <EmptyState icon="alert" title="The runs could not be read">
    <p>{problem}</p>
  </EmptyState>
{:else if !runs}
  <p class="quiet">Asking the supervisor…</p>
{:else}
  {#if problem}<p class="notice bad"><Icon name="alert" size={16} /> {problem}</p>{/if}
  {#if !runs.box.up}<p class="notice warn"><Icon name="alert" size={16} /> {runs.box.problem}</p>{/if}
  {#each runs.boxLocks as lock (lock.server)}
    <div class="notice warn lock">
      <Icon name="alert" size={16} />
      <span>Server {lock.server}'s lock is held by a process of the box ({lock.job}), but no run container of the box is, or may be, on it: {lock.startClears ? "a run that was killed left it. The next start on that server clears it; the server's own actions (stop, reset, a check) count it as in use until then." : "every start there is refused until it is cleared."}</span>
      <button type="button" class="small" disabled={readOnly} onclick={() => void clearLock(lock)}>Clear the lock</button>
    </div>
  {/each}
  {#if runs.runs.length === 0}
    <EmptyState icon="agents" title="No run in the box">
      <p>A run started on Launch shows here, and so does one started with <code>npm run box -- npm run agent -- ...</code> or <code>npm run box -- eval ...</code>.</p>
    </EmptyState>
  {:else}
    {#if live.length > 0}
      <section class="grid" aria-label="Runs that run">
        {#each live as run (run.id)}{@render item(run)}{/each}
      </section>
    {/if}
    {#if done.length > 0}
      <h2 class="heading">Ended</h2>
      <section class="grid" aria-label="Runs that ended">
        {#each done as run (run.id)}{@render item(run)}{/each}
      </section>
    {/if}
    <p class="quiet">
      The supervisor keeps the newest {runs.keepEnded} of its ended runs (their log and exit code); older ones are removed at its next launch. A run that is not this
      page's removes itself when it ends.
    </p>
  {/if}
{/if}

<style>
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(var(--col-right), 1fr)); gap: var(--space-4); }
  .run { display: flex; min-width: 0; }
  .run > :global(.card) { flex: 1 1 auto; }
  .run.is-selected > :global(.card) { border-color: var(--accent-line); }
  .heading { margin: 0; font-size: var(--text-md); color: var(--muted); }
  .what { margin: 0; font-size: var(--text-sm); overflow-wrap: anywhere; display: -webkit-box; -webkit-line-clamp: 3; line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
  .details { display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: var(--space-1) var(--space-4); margin: 0; font-size: var(--text-sm); }
  dt { color: var(--muted); }
  dd { margin: 0; min-width: 0; overflow-wrap: anywhere; }
  .mono { font-family: var(--font-mono); font-size: var(--text-xs); }
  .bad { color: var(--danger); }
  .quiet { margin: 0; color: var(--muted); font-size: var(--text-sm); }
  .notice { display: flex; align-items: flex-start; gap: var(--space-2); margin: 0; font-size: var(--text-sm); }
  .notice.warn { color: var(--warn); }
  .notice.lock { align-items: center; }
  .notice.lock span { flex: 1 1 auto; }
  .notice.bad { color: var(--danger); }
  .buttons { display: flex; flex-wrap: wrap; gap: var(--space-2); margin-top: auto; }
  .buttons button { display: inline-flex; align-items: center; gap: var(--space-2); }
  .with-icon { display: inline-flex; align-items: center; gap: var(--space-2); }
  code { font-size: var(--text-xs); }
  a.button {
    min-height: var(--control-h);
    padding: 0 var(--space-4);
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-md);
    background: var(--button-bg);
    color: var(--text);
    text-decoration: none;
  }
  a.button:hover { background: var(--button-bg-hover); border-color: var(--button-line-hover); }
</style>
