<script lang="ts">
  /* One program of the checkout the supervisor starts (stage 7): what it does,
     its port and whether something listens there, its latest start from this
     page (who, when, its state, its exit) and counts made from what it printed
     (never its words: those are in the output, opened by a click). Start is the
     parent's (its arguments and its question); Stop asks first and says what
     ends and what stays. */
  import type { Snippet } from "svelte";
  import Badge from "../ui/Badge.svelte";
  import Card from "../ui/Card.svelte";
  import Icon from "../ui/Icon.svelte";
  import { ask } from "../ui/confirm.svelte";
  import { toast } from "../ui/toast.svelte";
  import OutputPanel from "./OutputPanel.svelte";
  import { supervisor } from "./supervisor.svelte";
  import type { ProgramView } from "./types";

  let { program, readOnly = false, onstart, startLabel = "Start", options }: {
    program: ProgramView;
    readOnly?: boolean;
    onstart: () => Promise<void>;
    startLabel?: string;
    /** Its arguments' fields, each of a closed set. */
    options?: Snippet;
  } = $props();

  let showOutput = $state(false);
  let starting = $state(false);
  const run = $derived(program.run);
  const runs = $derived(run !== null && run.state !== "ended");

  function stateBadge(): { tone: "ok" | "warn" | "bad" | "info" | "neutral"; text: string } {
    if (!run) return { tone: "neutral", text: "not started here" };
    if (run.state === "running") return { tone: "ok", text: "running" };
    if (run.state === "stopping") return { tone: "info", text: "stopping" };
    if (run.failed) return { tone: "bad", text: "did not start" };
    if (run.stopped) return { tone: "neutral", text: "stopped" };
    return run.exit === 0 ? { tone: "ok", text: "ended, exit 0" } : { tone: "bad", text: `ended, ${run.exit !== null ? `exit ${run.exit}` : (run.signal ?? "killed")}` };
  }

  async function start(): Promise<void> {
    starting = true;
    try {
      await onstart();
    } finally {
      starting = false;
    }
  }

  async function stop(): Promise<void> {
    if (!run) return;
    const check = program.group === "check";
    const what = check
      ? "The test tool and the tests' own processes are ended (on Windows at once, with their children). The servers' locks are the tool's to give back: one ended this way leaves its lock file, which reads as free once its process is gone. A test cut off may leave its server's difficulty or blocks as it set them."
      : program.group === "service"
        ? `It ends with its child processes${program.port ? `; port ${program.port.port} is free again` : ""}${run.holds ? `, and the supervisor gives back server ${run.holds}'s lock` : ""}. Its data and logs stay.`
        : "It ends with its child processes; what it wrote so far stays.";
    const yes = await ask({ title: `Stop ${program.title.toLowerCase()}?`, body: `${what} Started by ${run.by} at ${new Date(run.at).toLocaleString()}: ${run.command}`, confirm: "Stop it", danger: true });
    if (!yes) return;
    const answer = await supervisor.stopProgram(program.id);
    toast(answer.ok ? (answer.value?.message ?? "Stopping") : `Not stopped: ${answer.detail}`, answer.ok ? "ok" : "error");
  }

  const badge = $derived(stateBadge());
</script>

<Card title={program.title} note={program.command}>
  {#snippet actions()}
    {#if program.port}<Badge tone={program.port.answers ? "ok" : "neutral"} title="Whether something listens on 127.0.0.1:{program.port.port} now">port {program.port.port} {program.port.answers ? "answers" : "free"}</Badge>{/if}
    <Badge tone={badge.tone} dot>{badge.text}</Badge>
  {/snippet}
  <p class="about">{program.about}</p>
  {#if options && !runs}<div class="options">{@render options()}</div>{/if}
  {#if run}
    <dl class="facts">
      <dt>Started</dt><dd>by {run.by}, {new Date(run.at).toLocaleString()}{run.pid ? `, pid ${run.pid}` : ""}</dd>
      <dt>Command</dt><dd><code>{run.command}</code></dd>
      {#if run.holds}<dt>Holds</dt><dd>server {run.holds}'s lock, while it runs</dd>{/if}
      {#if run.progress}
        <dt>Progress</dt>
        <dd>
          {program.id === "test-shards" ? `${run.progress.files} file${run.progress.files === 1 ? "" : "s"} done; ` : ""}{run.progress.passed} passed, {run.progress.failed} failed{run.progress.broken > 0 ? `; ${run.progress.broken} without a result or timed out` : ""}{run.progress.summary ? " (the tool's summary)" : ""}
          {#if run.progress.logDir}<br />logs in <code>runs/{run.progress.logDir}</code>{/if}
        </dd>
      {/if}
      {#if run.stopProblem}<dt>Stop</dt><dd class="bad">{run.stopProblem}: Stop can be asked again</dd>{/if}
      {#if run.endedAt}<dt>Ended</dt><dd>{new Date(run.endedAt).toLocaleString()}{run.failed ? `: ${run.failed}` : ""}</dd>{/if}
      <dt>Output</dt><dd><code>{run.file}</code></dd>
    </dl>
  {/if}
  {#if program.blocked && !runs}<p class="blocked"><Icon name="info" size={16} /> {program.blocked}</p>{/if}
  <div class="buttons">
    {#if runs}
      <button type="button" disabled={readOnly || run?.state === "stopping"} onclick={() => void stop()}><Icon name="stop" size={16} /> Stop</button>
    {:else}
      <button type="button" class="primary" disabled={readOnly || starting || program.blocked !== null} onclick={() => void start()}><Icon name="play" size={16} /> {startLabel}</button>
    {/if}
    {#if run}<button type="button" class="ghost" onclick={() => (showOutput = !showOutput)}>{showOutput ? "Hide output" : "Output"}</button>{/if}
  </div>
</Card>
{#if showOutput && run}
  <OutputPanel title="{program.title}: output" load={(n) => supervisor.programOutput(program.id, n)} live={runs} onclose={() => (showOutput = false)} />
{/if}

<style>
  .about { margin: 0; color: var(--muted); font-size: var(--text-sm); line-height: 1.5; }
  .options { display: flex; flex-wrap: wrap; gap: var(--space-3); align-items: flex-end; }
  .facts { display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: var(--space-1) var(--space-4); margin: 0; font-size: var(--text-sm); }
  .facts dt { color: var(--muted); }
  .facts dd { margin: 0; overflow-wrap: anywhere; }
  .bad { color: var(--danger); }
  .blocked { display: flex; align-items: flex-start; gap: var(--space-2); margin: 0; font-size: var(--text-sm); color: var(--warn); overflow-wrap: anywhere; }
  .buttons { display: flex; flex-wrap: wrap; gap: var(--space-2); }
  code { font-size: var(--text-xs); }
  button { display: inline-flex; align-items: center; gap: var(--space-2); }
</style>
