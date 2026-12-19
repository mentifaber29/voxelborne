<script lang="ts">
  /* The box (stage 7): the containers the agents' runs and the dashboard run
     in, started and stopped by the supervisor as `npm run box:up` and
     `npm run box:down` do. Shown on the Overview, and on Running while the box
     is not up. Start asks nothing (it stops nothing; a first build takes
     minutes). Stop asks first and names every run that ends with it and every
     lock a process of the box holds; the supervisor refuses it when the box
     holds other runs by the time of the click. The log opens on a click. */
  import Badge from "../ui/Badge.svelte";
  import Card from "../ui/Card.svelte";
  import Icon from "../ui/Icon.svelte";
  import { ask } from "../ui/confirm.svelte";
  import { toast } from "../ui/toast.svelte";
  import OutputPanel from "./OutputPanel.svelte";
  import { supervisor } from "./supervisor.svelte";
  import type { BoxView } from "./types";

  let { readOnly = false }: { readOnly?: boolean } = $props();

  const box = $derived(supervisor.box);
  let showLog = $state(false);
  /* A click is not sent twice while its answer is on its way (ctl5's review, point 8). */
  let sending = $state(false);
  $effect(() => supervisor.need("box"));
  /* While a start or a stop runs, its state is asked every 5 s (the Overview reads the pool only every 30 s). */
  $effect(() => {
    if (!box?.busy) return;
    const timer = setInterval(() => void supervisor.side("box"), 5000);
    return () => clearInterval(timer);
  });

  const STATE = { up: { label: "up", tone: "ok" }, partly: { label: "partly up", tone: "warn" }, down: { label: "down", tone: "neutral" } } as const;

  function containerText(b: BoxView): string {
    if (b.containers.length === 0) return "no container";
    return b.containers.map((c) => `${c.service} ${c.running ? (c.health ?? "running") : c.status}`).join(", ");
  }

  async function start(): Promise<void> {
    if (sending) return;
    sending = true;
    const answer = await supervisor.startBox().finally(() => (sending = false));
    toast(answer.ok ? (answer.value?.message ?? "The box is starting") : `The box was not started: ${answer.detail}`, answer.ok ? "ok" : "error");
  }

  async function stop(b: BoxView): Promise<void> {
    const force = b.runs.length > 0 || b.locks.length > 0;
    const runs = b.runs.map((r) => `${r.id}: ${r.what}${r.server ? ` (server ${r.server})` : ""}${r.ours ? "" : ", not started from this page"}`);
    const locks = b.locks.map((l) => `server ${l.server}: ${l.job}`);
    const body = [
      force ? `These end with it (their agents get Ctrl-C first, then the box's network goes): ${[...runs, ...locks.map((l) => `the job holding ${l}`)].join("; ")}.` : "No run is in the box.",
      `Its dashboard at ${b.dashboardUrl} goes with it: the Agents, Usage and Run statistics pages have no data until the box is started again.`,
      "What stays: the image, the memory, the traces under runs/, the ledger, the servers.",
    ].join(" ");
    const yes = await ask({ title: force ? "Stop the box and what runs in it?" : "Stop the box?", body, confirm: force ? `Stop the box and ${b.runs.length} run${b.runs.length === 1 ? "" : "s"}` : "Stop the box", danger: true });
    if (!yes || sending) return;
    sending = true;
    const answer = await supervisor.stopBox(force, b.runs.map((r) => r.id), b.locks.map((l) => l.server)).finally(() => (sending = false));
    toast(answer.ok ? (answer.value?.message ?? "The box is stopping") : `The box was not stopped: ${answer.detail}`, answer.ok ? "ok" : "error");
  }

  /* The end of a start or a stop, said once when it comes in. */
  let told: string | null = null;
  let primed = false;
  $effect(() => {
    const last = box?.last;
    if (!last) {
      primed = true;
      return;
    }
    if (told === last.at) return;
    const first = !primed;
    told = last.at;
    primed = true;
    if (!first) toast(last.message.replace(/^the/, "The"), last.ok ? "ok" : "error");
  });
</script>

{#if box}
  <Card title="The box" note="The containers the agents' runs and the dashboard run in (compose.agent.yaml)">
    {#snippet actions()}
      {#if box.busy}<Badge tone="info" dot>{box.busy}</Badge>{:else}<Badge tone={STATE[box.state].tone} dot>{STATE[box.state].label}</Badge>{/if}
      {#if box.state !== "up" && box.known && box.ownCheckout !== false}
        <button type="button" class="primary small" disabled={readOnly || sending || box.busy !== null || !box.envFile} onclick={() => void start()}><Icon name="play" size={16} /> Start</button>
      {/if}
      {#if box.containers.length > 0 && box.known && box.ownCheckout !== false}
        <button type="button" class="small" disabled={readOnly || sending || box.busy !== null} onclick={() => void stop(box)}><Icon name="stop" size={16} /> Stop</button>
      {/if}
      <button type="button" class="ghost small" onclick={() => (showLog = !showLog)}>{showLog ? "Hide log" : "Log"}</button>
    {/snippet}
    <dl class="facts">
      <dt>Containers</dt><dd>{containerText(box)}</dd>
      {#if box.image.running}<dt>Runs</dt><dd><code>{box.image.running}</code>{box.startedFrom ? `, started from ${box.startedFrom}` : ""}</dd>{/if}
      {#if box.state !== "up" || box.image.running !== box.image.name}<dt>This checkout's image</dt><dd><code>{box.image.name}</code> {box.image.present === true ? "built" : box.image.present === false ? "not built yet: a start from here builds it (minutes)" : ""}</dd>{/if}
      <dt>Runs in it</dt><dd>{box.runs.length === 0 ? "none" : box.runs.map((r) => `${r.id}${r.server ? ` on server ${r.server}` : ""}`).join(", ")}</dd>
      {#if box.locks.length > 0}<dt>Locks it holds</dt><dd>{box.locks.map((l) => `server ${l.server} (${l.job})`).join(", ")}</dd>{/if}
      <dt>Dashboard</dt><dd><code>{box.dashboardUrl}</code></dd>
      {#if box.last}<dt>Last</dt><dd class:bad={!box.last.ok}>{box.last.message} ({box.last.by}, {new Date(box.last.at).toLocaleTimeString()})</dd>{/if}
    </dl>
    {#if box.problem}<p class="notice"><Icon name="alert" size={16} /> {box.problem}{box.known ? "" : ": no Start or Stop is offered until Docker answers (a box that runs could be made again)"}</p>{/if}
    {#if box.state !== "up" && box.known && !box.envFile}<p class="notice"><Icon name="alert" size={16} /> This checkout has no .env: npm run box:up refuses so, and so does Start here.</p>{/if}
    {#if box.ownCheckout === false && box.startedFrom}<p class="notice"><Icon name="info" size={16} /> This box was started from another checkout ({box.startedFrom}): it is started and stopped there (npm run box:up and npm run box:down in that checkout, or its own supervisor), not from here.</p>{/if}
    <p class="quiet">Start and Stop do what <code>{box.commands.up}</code> and <code>{box.commands.down}</code> do on this PC: a box that runs is left as it is and only its dashboard brought up.</p>
  </Card>
  {#if showLog}
    <OutputPanel title="The box: log" load={(n) => supervisor.boxLogs(n)} live={box.state !== "down"} onclose={() => (showLog = false)} />
  {/if}
{:else if supervisor.boxProblem}
  <p class="notice"><Icon name="alert" size={16} /> The box's state could not be read: {supervisor.boxProblem}</p>
{/if}

<style>
  .facts { display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: var(--space-1) var(--space-4); margin: 0; font-size: var(--text-sm); }
  .facts dt { color: var(--muted); }
  .facts dd { margin: 0; overflow-wrap: anywhere; }
  .bad { color: var(--danger); }
  .notice { display: flex; align-items: flex-start; gap: var(--space-2); margin: 0; font-size: var(--text-sm); color: var(--warn); }
  .quiet { margin: 0; color: var(--muted); font-size: var(--text-xs); }
  code { font-size: var(--text-xs); }
  button { display: inline-flex; align-items: center; gap: var(--space-2); }
</style>
