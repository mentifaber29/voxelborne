<script lang="ts">
  /* One place of the pool (stage 3): its state, how it runs, who holds it,
     and what can be done with it. Start, stop, logs, configure; a stop or a
     restart is asked first, and one on a server a job holds says whose run it
     cuts off. Before a start it says when compose makes the container again
     and what that changes (the first live test: nothing said so). */
  import Badge from "../ui/Badge.svelte";
  import Card from "../ui/Card.svelte";
  import Icon from "../ui/Icon.svelte";
  import { DOING, PHASES, changeNotice, isUp, modName, seedKept, seedText, shown, timeOf, typeText } from "./describe";
  import type { ServerView } from "./types";

  let { server, readOnly, selected, onstart, onstop, onapply, onlogs, onconfigure, onreset, onrecordings, observed = false }: {
    server: ServerView;
    /** Stage 7: this supervisor's world API observes it (an observer bot is on it). */
    observed?: boolean;
    readOnly: boolean;
    /** The card whose settings or log are open below. */
    selected: boolean;
    onstart: () => void;
    onstop: () => void;
    onapply: () => void;
    onlogs: () => void;
    onconfigure: () => void;
    /** Stage 6: a new world from the seed (asked first by the page). */
    onreset: () => void;
    onrecordings: () => void;
  } = $props();

  const phase = $derived(PHASES[server.phase]);
  const now = $derived(shown(server));
  const change = $derived(changeNotice(server));
  const up = $derived(isUp(server));
  const held = $derived(server.lock.state === "held");
</script>

<div class="server" class:is-selected={selected}>
  <Card title="Server {server.n}" note="game {server.gamePort} · RCON {server.rconPort}">
    {#snippet actions()}
      {#if server.busy}
        <Badge tone="info" dot>{DOING[server.busy.action]}</Badge>
      {:else}
        <Badge tone={phase.tone} dot title={server.status ?? undefined}>{phase.label}</Badge>
      {/if}
    {/snippet}

    <dl class="facts">
      <dt>Type</dt>
      <dd>{typeText(now)}{#if !server.running}{" "}<span class="quiet">(at its start)</span>{/if}</dd>
      {#if now.mods && now.mods.length > 0}
        <dt>Mods</dt>
        <dd class="mods">{now.mods.map(modName).join(", ")}</dd>
      {/if}
      <dt>Difficulty</dt>
      <dd>{now.difficulty}</dd>
      <dt>Seed</dt>
      <dd class="mono">{seedText(now.seed)}</dd>
      <dt>Lock</dt>
      <dd>
        {#if held}
          <span class="held">{server.lock.job ?? "a job"}</span>
          <span class="quiet">pid {server.lock.pid}{server.lock.since ? `, since ${timeOf(server.lock.since)}` : ""}</span>
        {:else if server.lock.state === "unreadable"}
          <span class="held">unreadable</span> <span class="quiet">({server.lock.reason}): a stop needs force</span>
        {:else if server.lock.state === "dead"}
          free <span class="quiet">(a dead lock: {server.lock.reason})</span>
        {:else}
          free
        {/if}
      </dd>
      {#if server.memory || server.cpu}
        <dt>Memory</dt>
        <dd>{server.memory?.text ?? "?"}</dd>
        <dt>CPU</dt>
        <dd>{server.cpu ?? "?"}{#if server.cpuLimit}<span class="quiet"> of {server.cpuLimit}</span>{/if}</dd>
      {/if}
      <dt>World</dt>
      <dd class="path" title={server.dataDir}>
        {server.worldExists ? server.dataDir : "none yet: made at the first start, from the seed or of a random one"}
      </dd>
      {#if server.previousWorld}
        <dt>Before</dt>
        <dd>world.prev <span class="quiet" title="When that world was last written; a reset deletes it">(as of {timeOf(server.previousWorld.modifiedAt)})</span></dd>
      {/if}
      {#if server.recordings.length > 0}
        <dt>Recording</dt>
        <dd>{server.recordings.map((r) => `${r.run ? `run ${r.run}` : "the page's area"}${r.state === "recording" ? "" : r.state === "unknown" ? " (may be recording)" : r.state === "stopping" ? " (still recording, its stop is due)" : " (its stop was not confirmed)"}${r.waiting ? `: ${r.waiting}` : ""}`).join("; ")}</dd>
      {/if}
    </dl>

    {#if observed}
      <p class="notice"><Icon name="info" size={16} /> An observer of the world API (PlannerEye) is on it, in one of its 8 player places: the page starts no eval or arena run here while it runs; a run the coordinator starts by itself cannot know of it.</p>
    {/if}
    {#if server.outOfMemorySince}
      <p class="notice bad"><Icon name="alert" size={16} /> Out of memory since {server.outOfMemorySince} (log time): no bot gets in until it is restarted.</p>
    {/if}
    {#if server.foreignWorld}
      <p class="notice"><Icon name="info" size={16} /> Its world is another checkout's: a start leaves it as it is, a restart keeps it there.</p>
    {/if}
    {#if change}
      <p class="notice" class:warn={change.tone === "warn"}><Icon name={change.tone === "warn" ? "refresh" : "info"} size={16} /> {change.text}</p>
    {/if}
    {#if seedKept(server)}
      <p class="notice"><Icon name="info" size={16} /> The new seed is for a new world; this one keeps its own.</p>
    {/if}
    {#if server.last && !server.last.ok && !server.busy}
      <p class="notice bad"><Icon name="alert" size={16} /> {server.last.action} failed at {timeOf(server.last.at)}: {server.last.message}</p>
    {/if}

    <div class="buttons">
      {#if up}
        <button type="button" class="danger" disabled={readOnly || !!server.busy} onclick={onstop}><Icon name="stop" size={16} /> Stop</button>
      {:else}
        <button type="button" class="primary" disabled={readOnly || !!server.busy} onclick={onstart}><Icon name="play" size={16} /> Start</button>
      {/if}
      {#if change?.restart}
        <button type="button" disabled={readOnly || !!server.busy} onclick={onapply}><Icon name="refresh" size={16} /> Restart</button>
      {/if}
      <button type="button" class="ghost" disabled={!server.container} onclick={onlogs}><Icon name="list" size={16} /> Logs</button>
      <button type="button" class="ghost" onclick={onconfigure}><Icon name="settings" size={16} /> Configure</button>
      {#if server.running?.replay || server.recordings.length > 0}
        <button type="button" class="ghost" onclick={onrecordings}><Icon name="play" size={16} /> Recordings</button>
      {/if}
      {#if server.worldExists && !server.foreignWorld}
        <button type="button" class="ghost danger" disabled={readOnly || !!server.busy || held} title={held ? "In use by a job: a reset waits until it is free" : "A new world, from the seed or of a random one; this one is kept as world.prev"} onclick={onreset}><Icon name="refresh" size={16} /> Reset world…</button>
      {/if}
    </div>
  </Card>
</div>

<style>
  .server { display: flex; min-width: 0; }
  .server > :global(.card) { flex: 1 1 auto; }
  .server.is-selected > :global(.card) { border-color: var(--accent-line); }
  .facts {
    display: grid;
    grid-template-columns: max-content minmax(0, 1fr);
    gap: var(--space-1) var(--space-4);
    margin: 0;
    font-size: var(--text-sm);
  }
  dt { color: var(--muted); }
  dd { margin: 0; min-width: 0; overflow-wrap: anywhere; }
  .mono, .path { font-family: var(--font-mono); font-size: var(--text-xs); }
  .path { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .mods { color: var(--muted); }
  .quiet { color: var(--faint); }
  .held { color: var(--warn); }
  .notice {
    display: flex;
    align-items: flex-start;
    gap: var(--space-2);
    margin: 0;
    color: var(--muted);
    font-size: var(--text-sm);
    /* A long value (a seed, a path, a list of mods) breaks inside the card. */
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .notice.warn { color: var(--warn); }
  .notice.bad { color: var(--danger); }
  .notice :global(svg) { margin-top: calc(var(--space-1) / 2); }
  .buttons { display: flex; flex-wrap: wrap; gap: var(--space-2); margin-top: auto; }
  .buttons button { display: inline-flex; align-items: center; gap: var(--space-2); }
</style>
