<script lang="ts">
  /* Activity (stage 5): what was done from the page, kept by the supervisor in
     its directory, newest first: when, which paired browser, what, on what, and
     how it ended; and what came of a start after it was taken (the gate, the
     build, the difficulty, the container, the run's end). Only values the
     supervisor made or checked are in it, never a message, a goal or anything
     of .env. A refusal repeated is one line with its count, and a browser's
     refusals past the rate are one line. A page of lines at a time; "Older"
     reads further back. The newest page is read again every 5 s while open. */
  import Badge from "../ui/Badge.svelte";
  import Card from "../ui/Card.svelte";
  import EmptyState from "../ui/EmptyState.svelte";
  import Icon from "../ui/Icon.svelte";
  import type { Tone } from "../ui/tone";
  import { supervisor } from "./supervisor.svelte";
  import type { ActivityAction, ActivityLine, ActivityView } from "./types";

  let view = $state.raw<ActivityView | null>(null);
  let problem = $state<string | null>(null);
  let skip = $state(0);

  async function refresh(): Promise<void> {
    const answer = await supervisor.activity(skip);
    if (answer.ok && answer.value) {
      view = answer.value;
      problem = null;
    } else problem = answer.detail;
  }

  $effect(() => {
    void skip;
    void refresh();
    // Only the newest page changes by itself; an older one is read when it is asked for.
    if (skip > 0) return;
    const timer = setInterval(() => void refresh(), 5000);
    return () => clearInterval(timer);
  });

  const ACTIONS: Record<ActivityAction, string> = {
    "server-start": "started a server",
    "server-stop": "stopped a server",
    "server-apply": "remade a server",
    "server-settings": "saved a server's settings",
    "server-reset": "reset a server's world",
    "server-reset-end": "a world's reset ended",
    "recording-status": "asked a server's recordings",
    "recording-start": "started a recording",
    "recording-stop": "stopped a recording",
    "run-recording": "a run's recording started",
    "run-recording-end": "a run's recording stopped",
    "run-start": "started a run",
    "run-cancel": "cancelled a run's start",
    "run-stop": "stopped a run",
    "run-remove": "removed a run",
    "lock-clear": "cleared a lock",
    "run-gate": "a run's CPU gate",
    "run-build": "a run's image build",
    "run-services": "a run's build services (/v1 and the planner) looked at and started",
    "run-difficulty": "a run's difficulty set over RCON",
    "run-server": "a run's own server made (a new world)",
    "run-server-end": "a run's own server removed",
    "run-container": "a run's container started",
    "run-ended": "a run ended",
    "preset-save": "saved a preset",
    "preset-rename": "renamed a preset",
    "preset-delete": "deleted a preset",
    "preset-start": "started a preset",
    "preset-cancel": "cancelled a preset's start",
    "preset-ended": "a preset's start ended",
    "browser-pair": "paired a browser",
    "browser-unpair": "unpaired itself",
    "browser-forget": "forgot paired browsers",
    "refused-requests": "refused requests, past the rate",
    "box-start": "started the box",
    "box-stop": "stopped the box",
    "box-ended": "the box's start or stop ended",
    "program-start": "started a program",
    "program-stop": "stopped a program",
    "program-ended": "a program ended",
  };
  const OUTCOMES: Record<ActivityLine["outcome"], Tone> = { ok: "ok", refused: "warn", failed: "bad", cancelled: "neutral" };

  function target(line: ActivityLine): string {
    const parts: string[] = [];
    if (line.preset) parts.push(`preset ${line.preset}${line.previous ? ` (was ${line.previous})` : ""}${line.replaced ? ", replaced" : ""}`);
    if (line.presetId) parts.push(`preset id ${line.presetId}`);
    if (line.kind) parts.push(line.kind === "agent" ? "an agent's run" : `an ${line.kind} run`);
    if (line.run) parts.push(`run ${line.run}`);
    if (line.program) parts.push(`program ${line.program}`);
    if (line.server !== null) parts.push(`server ${line.server}`);
    if (line.action === "server-reset-end" && line.replaced) parts.push("the older world.prev deleted");
    if (line.browser) parts.push(line.browser === "all" ? "every browser" : line.browser);
    return parts.join(", ") || "—";
  }

  const time = (iso: string): string => new Date(iso).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit" });
</script>

{#if problem && !view}
  <EmptyState icon="alert" title="The activity could not be read">
    <p>{problem}</p>
  </EmptyState>
{:else if !view}
  <p class="quiet">Asking the supervisor…</p>
{:else}
  {#if view.problem}<p class="notice warn"><Icon name="alert" size={16} /> {view.problem}</p>{/if}
  {#if view.total === 0}
    <EmptyState icon="list" title="Nothing done from the page yet">
      <p>Every start, stop, removal, saved setting, preset and pairing asked for here is kept, the refused ones too, and what came of a start after it was taken.</p>
    </EmptyState>
  {:else}
    <Card
      title="Activity"
      note={`Newest first: lines ${view.skip + 1} to ${view.skip + view.lines.length} of ${view.total}; the supervisor keeps the last ${view.max.toLocaleString("en-GB")}, a page shows ${view.page}`}
    >
      {#snippet actions()}
        <button type="button" class="ghost" disabled={view?.skip === 0} onclick={() => (skip = Math.max(0, skip - (view?.page ?? 0)))}>Newer</button>
        <button type="button" class="ghost" disabled={!view || view.skip + view.lines.length >= view.total} onclick={() => (skip = skip + (view?.page ?? 0))}>Older</button>
      {/snippet}
      <table class="lines">
        <thead>
          <tr><th scope="col">When</th><th scope="col">Who</th><th scope="col">What</th><th scope="col">On what</th><th scope="col">How it ended</th></tr>
        </thead>
        <tbody>
          {#each view.lines as line, i (i)}
            <tr>
              <td class="mono">{time(line.at)}</td>
              <td>{line.by}</td>
              <td>{ACTIONS[line.action]}{line.forced ? " (forced)" : ""}{line.via ? ` as a step of ${line.via}` : ""}{line.count > 1 ? ` × ${line.count.toLocaleString("en-GB")}` : ""}</td>
              <td>{target(line)}</td>
              <td><Badge tone={OUTCOMES[line.outcome]}>{line.outcome} {line.status}{line.exit !== null ? `, exit ${line.exit}` : ""}</Badge></td>
            </tr>
          {/each}
        </tbody>
      </table>
    </Card>
  {/if}
{/if}

<style>
  .lines { width: 100%; border-collapse: collapse; font-size: var(--text-sm); }
  th { text-align: left; color: var(--muted); font-weight: 600; font-size: var(--text-xs); padding: var(--space-1) var(--space-3) var(--space-2) 0; border-bottom: 1px solid var(--line); }
  td { padding: var(--space-2) var(--space-3) var(--space-2) 0; border-bottom: 1px solid var(--line); vertical-align: top; overflow-wrap: anywhere; }
  .mono { font-family: var(--font-mono); font-size: var(--text-xs); white-space: nowrap; }
  .quiet { margin: 0; color: var(--muted); font-size: var(--text-sm); }
  .notice { display: flex; align-items: flex-start; gap: var(--space-2); margin: 0; font-size: var(--text-sm); }
  .notice.warn { color: var(--warn); }
</style>
