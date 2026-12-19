<script lang="ts">
  /* ServerReplay's recordings of a server (stage 6): what this supervisor
     started there and whether its stop waits, the files with their sizes and
     the disk's free space, and the page's own recording of a chunk area.

     ctl4's review, point 1: reading the panel takes no lock and sends nothing
     to the server. It loads when it opens for a server and on Refresh, never
     with the pool's looks. Whether the server records now is asked only by
     "Ask the server" (`replay status` under the server's lock, at most every
     10 s, never while a job holds the server). Nothing is downloaded or
     deleted from the page: the directory is named. */
  import Card from "../ui/Card.svelte";
  import Icon from "../ui/Icon.svelte";
  import { toast } from "../ui/toast.svelte";
  import { isUp, timeOf } from "./describe";
  import { supervisor } from "./supervisor.svelte";
  import type { ChunkAreaView, RecordingView, RecordingsView, ServerView } from "./types";

  let { server, readOnly, onclose }: { server: ServerView; readOnly: boolean; onclose: () => void } = $props();

  const DIMENSIONS: ChunkAreaView["dimension"][] = ["minecraft:overworld", "minecraft:the_nether", "minecraft:the_end"];
  let view = $state<RecordingsView | null>(null);
  let problem = $state<string | null>(null);
  let loading = $state(false);
  let busy = $state(false);
  /* The form is the owner's, never reseeded from an answer. */
  let cx = $state(0);
  let cz = $state(0);
  let radius = $state(4);
  let dimension = $state<ChunkAreaView["dimension"]>("minecraft:overworld");

  async function load(): Promise<void> {
    loading = true;
    const answer = await supervisor.recordings(server.n);
    loading = false;
    if (!answer.ok || !answer.value) {
      problem = answer.detail;
      return;
    }
    problem = null;
    view = answer.value;
  }

  /* Loaded when it opens for a server, and again when that server comes up or goes down (the live test:
     "1 being written" stayed after its stop), not at every look at the pool (the prop is a new object each
     time). The load is a GET of the files and what is tracked: it takes no lock and asks the server nothing. */
  let shownFor = 0;
  let shownUp = false;
  $effect.pre(() => {
    const up = isUp(server);
    if (server.n !== shownFor) {
      shownFor = server.n;
      shownUp = up;
      view = null;
      void load();
    } else if (up !== shownUp) {
      shownUp = up;
      void load();
    }
  });

  const tracked = $derived(server.recordings);
  const pageTracked = $derived(tracked.find((r) => r.name === "page") ?? null);
  const held = $derived(server.lock.state === "held");
  const usable = $derived(!!view?.usable && isUp(server));
  const valid = $derived(Number.isInteger(cx) && Number.isInteger(cz) && Number.isInteger(radius) && radius >= 1 && radius <= 8);

  async function ask(): Promise<void> {
    busy = true;
    const answer = await supervisor.askStatus(server.n);
    busy = false;
    if (!answer.ok) toast(`Server ${server.n}: not asked: ${answer.detail}`, "error");
    void load();
  }

  async function start(): Promise<void> {
    busy = true;
    const answer = await supervisor.startRecording(server.n, { cx, cz, radius, dimension });
    busy = false;
    if (answer.ok) toast(`Server ${server.n} records ${(2 * radius + 1) ** 2} chunks around ${cx}, ${cz}`, "ok");
    else toast(`Server ${server.n}: ${answer.detail}`, "error");
    void load();
  }

  async function stop(name: string): Promise<void> {
    busy = true;
    const answer = await supervisor.stopRecording(server.n, name);
    busy = false;
    if (answer.ok && answer.value) toast(answer.value.message, answer.value.stopped ? "ok" : "info");
    else toast(`Server ${server.n}: not stopped: ${answer.detail}`, "error");
    void load();
  }

  function size(bytes: number): string {
    if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(1)} GiB`;
    if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(1)} MiB`;
    if (bytes >= 1024) return `${Math.round(bytes / 1024)} KiB`;
    return `${bytes} B`;
  }

  const STATES: Record<RecordingView["state"], string> = {
    recording: "recording",
    // Also shown for the moment its start is on the way (the live test: about three seconds).
    unknown: "may be recording (no answer to its start yet)",
    stopping: "its stop is due",
    "stop-failed": "its stop was not confirmed",
  };

  const statusLine = $derived.by(() => {
    const s = view?.status;
    if (!s) return "not asked yet";
    const chunks = s.chunks === null ? "chunks: not understood" : s.chunks.length === 0 ? "no chunk area" : `chunk areas: ${s.chunks.join(", ")}`;
    const players = s.players === null ? "" : s.players ? "; players are recorded" : "; no player";
    const saving = s.saving > 0 ? `; ${s.saving} being saved` : "";
    return `${chunks}${players}${saving} (asked ${timeOf(s.at)})`;
  });
</script>

<Card title="Server {server.n}: recordings" note="ServerReplay: a chunk area, recorded into replays that Replay Mod opens">
  {#snippet actions()}
    <button type="button" disabled={loading} onclick={() => void load()}><Icon name="refresh" size={16} /> Refresh</button>
    <button type="button" class="ghost" onclick={onclose}>Close</button>
  {/snippet}

  {#if problem}
    <p class="problem">{problem}</p>
  {:else if view}
    {#if !view.installed && server.container}
      <p class="notice"><Icon name="info" size={16} /> This server runs without ServerReplay. Configure it as Fabric with ServerReplay and restart it to record.</p>
    {/if}
    <dl class="facts">
      <dt>Started here</dt>
      <dd>
        {#each tracked as r (r.name)}
          <div class="rec">
            <span>
              {r.run ? `run ${r.run}` : "the page's area"}: {(2 * r.area.radius + 1) ** 2} chunks around {r.area.cx}, {r.area.cz} in {r.area.dimension.replace("minecraft:", "")}, since {timeOf(r.since)}; {STATES[r.state]}{r.waiting ? ` (${r.waiting})` : ""}
            </span>
            {#if usable}
              <button type="button" class="ghost danger small" disabled={readOnly || busy || held} onclick={() => void stop(r.name)}><Icon name="stop" size={14} /> Stop and save</button>
            {/if}
          </div>
        {:else}
          none
        {/each}
      </dd>
      <dt>The server says</dt>
      <dd class="status">
        <span>{statusLine}</span>
        {#if usable}
          <button type="button" class="ghost small" disabled={busy || held} title={held ? "The server is in use by a job: nothing is sent to it" : "replay status, under the server's lock (at most every 10 s)"} onclick={() => void ask()}>Ask the server</button>
        {/if}
      </dd>
      <dt>Directory</dt>
      <dd class="path" title={view.dir}>{view.dir}</dd>
      <dt>Disk</dt>
      <dd>{view.totalBytes === null ? "?" : size(view.totalBytes)} of recordings{view.freeBytes === null ? "" : `; ${size(view.freeBytes)} free`}</dd>
    </dl>

    {#if (view.installed || !server.container) && !isUp(server)}
      <p class="quiet">The server is not up: a recording starts once it is (a recording under way was saved when it stopped).</p>
    {:else if usable}
      {#if !pageTracked}
        <form class="area" onsubmit={(e) => (e.preventDefault(), void start())}>
          <label>Chunk x <input type="number" step="1" bind:value={cx} /></label>
          <label>Chunk z <input type="number" step="1" bind:value={cz} /></label>
          <label>Radius <input type="number" min="1" max="8" step="1" bind:value={radius} /></label>
          <label>Dimension
            <select bind:value={dimension}>
              {#each DIMENSIONS as d (d)}<option value={d}>{d.replace("minecraft:", "")}</option>{/each}
            </select>
          </label>
          <button type="submit" class="primary" disabled={readOnly || busy || held || !valid}><Icon name="play" size={16} /> Record</button>
          <button type="button" class="ghost danger" disabled={readOnly || busy || held} title="A recording of the page's that this supervisor does not know of (started before it): stopped and saved, or said not to be there" onclick={() => void stop("page")}>Stop the page's recording</button>
        </form>
      {/if}
      <p class="quiet">
        Chunk coordinates: a block's x and z divided by 16. {(2 * radius + 1) ** 2} chunks, all loaded when it starts. It records until it is stopped or the server stops (saved then); its file grows until then. None is started under 5 GiB free.
        {#if held}The server is in use by {server.lock.job ?? "a job"}: nothing is sent to it until it is free; a run records with "Record this run" on Launch.{/if}
      </p>
    {/if}

    {#if view.problem}
      <p class="notice"><Icon name="info" size={16} /> {view.problem}</p>
    {/if}
    {#if view.files.length === 0}
      {#if !view.problem}<p class="quiet">No recording in it yet{view.partial > 0 ? ` (${view.partial} being written)` : ""}.</p>{/if}
    {:else}
      <table class="files">
        <thead><tr><th>Recorder</th><th>File</th><th class="num">Size</th><th>Written</th></tr></thead>
        <tbody>
          {#each view.files as f (`${f.kind}/${f.name}/${f.file}`)}
            <tr><td>{f.kind === "players" ? "player " : ""}{f.name}</td><td class="mono">{f.file}</td><td class="num">{size(f.bytes)}</td><td>{timeOf(f.modifiedAt)}</td></tr>
          {/each}
        </tbody>
      </table>
      {#if view.more > 0 || view.partial > 0}
        <p class="quiet">{view.more > 0 ? `${view.more} older not listed. ` : ""}{view.partial > 0 ? `${view.partial} being written.` : ""}</p>
      {/if}
    {/if}
  {:else}
    <p class="quiet">…</p>
  {/if}
</Card>

<style>
  .facts { display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: var(--space-1) var(--space-4); margin: 0; font-size: var(--text-sm); }
  dt { color: var(--muted); }
  dd { margin: 0; min-width: 0; overflow-wrap: anywhere; }
  .rec, .status { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2); }
  .path, .mono { font-family: var(--font-mono); font-size: var(--text-xs); }
  .area { display: flex; flex-wrap: wrap; align-items: flex-end; gap: var(--space-3); }
  .area label { display: flex; flex-direction: column; gap: var(--space-1); color: var(--muted); font-size: var(--text-sm); }
  .area input { width: 7em; }
  .small { min-height: var(--control-h-sm); font-size: var(--text-sm); }
  .files { width: 100%; border-collapse: collapse; font-size: var(--text-sm); }
  .files th { text-align: left; color: var(--muted); font-weight: 600; padding: var(--space-1) var(--space-2); border-bottom: 1px solid var(--line); }
  .files td { padding: var(--space-1) var(--space-2); border-bottom: 1px solid var(--line); }
  .num { text-align: right; }
  .quiet { margin: 0; color: var(--muted); font-size: var(--text-sm); }
  .notice { display: flex; align-items: flex-start; gap: var(--space-2); margin: 0; color: var(--muted); font-size: var(--text-sm); }
  .problem { margin: 0; color: var(--danger); }
  button { display: inline-flex; align-items: center; gap: var(--space-2); }
</style>
