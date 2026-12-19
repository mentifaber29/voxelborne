<script lang="ts">
  /* Presets (stage 5): named runs kept by the supervisor, saved from Launch.
     Each is checked again whenever it is read; one that no longer passes says
     why and starts nothing. Start opens its review first: what each step
     would do now (the server's settings, only for a server that is not up;
     the server's start; the run's start, as Launch's), the run's review and
     what it is to the budget; then the same question as Launch. The starts
     under way show their steps and can be cancelled between steps. Rename and
     delete, asked first. The address keeps the open preset:
     `#/control/presets?preset=0a1b2c3d`. */
  import { ago } from "../agents/format";
  import { control } from "../agents/control.svelte";
  import Badge from "../ui/Badge.svelte";
  import Card from "../ui/Card.svelte";
  import EmptyState from "../ui/EmptyState.svelte";
  import Icon from "../ui/Icon.svelte";
  import { ask } from "../ui/confirm.svelte";
  import { toast } from "../ui/toast.svelte";
  import type { Tone } from "../ui/tone";
  import { seedText, typeText } from "./describe";
  import { launchQuestion } from "./runText";
  import { supervisor } from "./supervisor.svelte";
  import type { PresetPlanView, PresetStepView, PresetView } from "./types";

  let { readOnly, selected, onselect, onrun }: {
    readOnly: boolean;
    /** The preset whose review is open. */
    selected: string | null;
    onselect: (id: string | null) => void;
    /** A run a preset started: open it on Running. */
    onrun: (id: string) => void;
  } = $props();

  const view = $derived(supervisor.presets);
  const list = $derived(view?.presets ?? []);
  const starts = $derived(view?.starts ?? []);
  const open = $derived(selected ? (list.find((p) => p.id === selected) ?? null) : null);

  let plan = $state.raw<PresetPlanView | null>(null);
  let planProblem = $state<string | null>(null);
  let planning = $state(false);
  let starting = $state(false);

  async function loadPlan(id: string): Promise<void> {
    planning = true;
    const answer = await supervisor.presetPlan(id);
    planning = false;
    if (selected !== id) return;
    plan = answer.ok ? answer.value : null;
    planProblem = answer.ok ? null : answer.detail;
  }

  $effect(() => {
    plan = null;
    planProblem = null;
    if (selected) void loadPlan(selected);
  });

  /* The form's description (the providers, the eval's sets), for the question. */
  $effect(() => {
    void supervisor.options();
  });

  const STEP_NAMES: Record<PresetStepView["step"], string> = { check: "Check", settings: "Server's settings", server: "Server", run: "Run" };
  const STEP_TONES: Record<PresetStepView["state"], Tone> = { will: "info", skip: "neutral", blocked: "bad", waiting: "neutral", running: "info", done: "ok", skipped: "neutral", failed: "bad", cancelled: "warn" };

  const when = (iso: string | null): string => (iso ? ago(Date.parse(iso), control.tick || Date.now()) : "—");

  /*
   * The question is asked on the plan as it is right before it (read again), and the start carries that
   * plan's digest: the supervisor starts nothing when its own plan then differs (ctl3's review, point 1).
   * A plan that changed since it was shown is shown again instead of asked about.
   */
  async function start(): Promise<void> {
    const options = supervisor.runOptions;
    if (!plan || !options) return;
    const shownDigest = plan.digest;
    starting = true;
    const fresh = await supervisor.presetPlan(plan.preset.id);
    starting = false;
    if (!fresh.ok || !fresh.value) {
      toast(`Not started: ${fresh.detail}`, "error");
      return;
    }
    plan = fresh.value;
    const now = fresh.value;
    if (now.digest !== shownDigest) {
      toast("What the start would do changed since it was shown: look at it again before starting", "warn");
      return;
    }
    if (!now.preview || now.blocked || !now.preset.run) return;
    // The steps before the run, as the plan says them now; then Launch's question.
    const steps = now.steps.filter((s) => s.step !== "check" && s.step !== "run" && s.state === "will").map((s) => `${s.line[0].toUpperCase()}${s.line.slice(1)}.`);
    const question = launchQuestion(now.preset.run, now.preview, options, steps);
    const yes = await ask({ ...question, title: `Start the preset ${now.preset.name}? ${question.title}` });
    if (!yes) return;
    starting = true;
    const answer = await supervisor.startPreset(now.preset.id, now.digest);
    starting = false;
    if (answer.ok && answer.value) toast(answer.value.message.replace(/^preset/, "Preset"), "ok");
    else toast(`Not started: ${answer.detail}`, "error");
    void loadPlan(now.preset.id);
  }

  async function cancel(id: string, name: string): Promise<void> {
    const yes = await ask({ title: `Cancel the start of ${name}?`, body: "No further step is taken. A step under way runs to its end, and what a step started stays (a server that was started stays up).", confirm: "Cancel the start", danger: true });
    if (!yes) return;
    const answer = await supervisor.cancelPresetStart(id);
    toast(answer.ok && answer.value ? answer.value.message.replace(/^preset/, "Preset") : `Not cancelled: ${answer.detail}`, answer.ok ? "ok" : "error");
  }

  let renaming = $state<string | null>(null);
  let newName = $state("");

  async function rename(p: PresetView): Promise<void> {
    const answer = await supervisor.renamePreset(p.id, newName.trim());
    if (answer.ok && answer.value) {
      toast(answer.value.message.replace(/^preset/, "Preset"), "ok");
      renaming = null;
    } else toast(`Not renamed: ${answer.detail}`, "error");
  }

  async function remove(p: PresetView): Promise<void> {
    const yes = await ask({ title: `Delete the preset ${p.name ?? p.id}?`, body: "It is taken out of the supervisor's file. Nothing that runs is touched.", confirm: "Delete preset", danger: true });
    if (!yes) return;
    const answer = await supervisor.deletePreset(p.id);
    if (answer.ok) {
      toast(`Preset ${p.name ?? p.id} deleted`, "ok");
      if (selected === p.id) onselect(null);
    } else toast(`Not deleted: ${answer.detail}`, "error");
  }
</script>

{#if supervisor.presetsProblem && !view}
  <EmptyState icon="alert" title="The presets could not be read">
    <p>{supervisor.presetsProblem}</p>
  </EmptyState>
{:else if !view}
  <p class="quiet">Asking the supervisor…</p>
{:else}
  {#each view.problems as p (p)}
    <p class="notice warn"><Icon name="alert" size={16} /> {p}</p>
  {/each}

  {#if starts.length > 0}
    <h2 class="heading">Starts</h2>
    <section class="grid" aria-label="Starts of presets">
      {#each starts as s (s.id)}
        <Card title={s.name} note={`asked by ${s.by}, ${when(s.at)}`}>
          {#snippet actions()}
            <Badge tone={s.state === "done" ? "ok" : s.state === "running" ? "info" : s.state === "failed" ? "bad" : "warn"} dot>{s.state}</Badge>
          {/snippet}
          <ol class="steps">
            {#each s.steps as step (step.step)}
              <li><Badge tone={STEP_TONES[step.state]}>{step.state}</Badge> <strong>{STEP_NAMES[step.step]}</strong>: {step.line}</li>
            {/each}
          </ol>
          <div class="buttons">
            {#if s.runId}<button type="button" class="ghost with-icon" onclick={() => s.runId && onrun(s.runId)}><Icon name="list" size={16} /> Run {s.runId}</button>{/if}
            {#if s.cancellable && s.state === "running"}<button type="button" class="danger with-icon" disabled={readOnly} onclick={() => void cancel(s.id, s.name)}><Icon name="close" size={16} /> Cancel</button>{/if}
          </div>
        </Card>
      {/each}
    </section>
  {/if}

  {#if open}
    <Card title={`Start ${open.name ?? open.id}`} note="What it would do now, step by step; nothing starts before the question">
      {#snippet actions()}
        <button type="button" class="ghost" onclick={() => onselect(null)}>Close</button>
        <button type="button" class="primary with-icon" disabled={readOnly || !plan || !!plan.blocked || planning || starting} title={plan?.blocked ?? undefined} onclick={() => void start()}><Icon name="play" size={16} /> Start</button>
      {/snippet}
      {#if planProblem}
        <p class="notice bad"><Icon name="alert" size={16} /> {planProblem}</p>
      {:else if !plan}
        <p class="quiet">Asking the supervisor what it would do…</p>
      {:else}
        {#if plan.blocked}<p class="notice bad" role="alert"><Icon name="alert" size={16} /> It starts nothing now: {plan.blocked}</p>{/if}
        <ol class="steps">
          {#each plan.steps as step (step.step)}
            <li><Badge tone={STEP_TONES[step.state]}>{step.state === "will" ? "will" : step.state === "skip" ? "not needed" : "blocked"}</Badge> <strong>{STEP_NAMES[step.step]}</strong>: {step.line}</li>
          {/each}
        </ol>
        {#if plan.preview}
          <dl class="summary">
            <dt>Starts</dt>
            <dd>{plan.preview.what} on server {plan.preset.run?.server}</dd>
            <dt>Sub-agents</dt>
            <dd>{plan.preview.agentsLine}</dd>
            {#if plan.preview.money}
              <dt>Budget</dt>
              <dd class="warn">{plan.preview.money}</dd>
            {/if}
            <dt>Before it</dt>
            <dd><ol class="steps">{#each plan.preview.before as line (line)}<li>{line}</li>{/each}</ol></dd>
          </dl>
          <p class="label">Variables ({plan.preview.env.length})</p>
          <ul class="words">{#each plan.preview.env as v (v.name)}<li><code>{v.name}={v.value}</code></li>{/each}</ul>
          <p class="label">Arguments, after <code>{plan.preview.entry.join(" ")}</code></p>
          <ul class="words">{#each plan.preview.args as a, i (i)}<li><code>{a}</code></li>{/each}</ul>
        {/if}
      {/if}
    </Card>
  {/if}

  {#if list.length === 0}
    <EmptyState icon="list" title="No preset yet">
      <p>Put a run together on Launch and keep it with "Save preset": an agent, a team, an eval or an arena run, with its server's settings if wanted.</p>
    </EmptyState>
  {:else}
    <section class="grid" aria-label="Presets">
      {#each list as p (p.id)}
        <div class="preset" class:is-selected={selected === p.id}>
          <Card title={p.name ?? `entry ${p.id}`} note={p.run ? `server ${p.run.server}` : "starts nothing"}>
            {#snippet actions()}
              {#if p.broken}<Badge tone="bad">broken</Badge>{:else if p.problem}<Badge tone="bad">does not pass</Badge>{:else}<Badge tone="ok">passes</Badge>{/if}
            {/snippet}
            {#if p.what}<p class="what">{p.what}</p>{/if}
            {#if p.problem}<p class="notice bad"><Icon name="alert" size={16} /> {p.problem}</p>{/if}
            <dl class="details">
              <dt>Server's settings</dt>
              <dd>{p.server ? `${typeText(p.server)}, seed ${seedText(p.server.seed)}, ${p.server.difficulty}` : "as they are"}</dd>
              {#if p.savedAt}
                <dt>Saved</dt>
                <dd>{when(p.savedAt)}{p.by ? ` by ${p.by}` : ""}</dd>
              {/if}
            </dl>
            {#if renaming === p.id}
              <div class="rename">
                <input type="text" maxlength="40" spellcheck="false" aria-label="New name" bind:value={newName} />
                <button type="button" class="primary" disabled={readOnly} onclick={() => void rename(p)}>Rename</button>
                <button type="button" class="ghost" onclick={() => (renaming = null)}>Cancel</button>
              </div>
            {/if}
            <div class="buttons">
              {#if !p.broken}
                <button type="button" class="with-icon" disabled={readOnly || !!p.problem} onclick={() => onselect(p.id)}><Icon name="play" size={16} /> Start…</button>
                <button type="button" class="ghost" disabled={readOnly} onclick={() => ((renaming = p.id), (newName = p.name ?? ""))}>Rename</button>
              {/if}
              <button type="button" class="ghost with-icon" disabled={readOnly} onclick={() => void remove(p)}><Icon name="trash" size={16} /> Delete</button>
            </div>
          </Card>
        </div>
      {/each}
    </section>
  {/if}
  <p class="quiet">
    {list.length} of at most {view.max} presets, kept in <code>{view.file}</code>. A preset is checked again whenever it is read and when it starts; it holds nothing of .env.
  </p>
{/if}

<style>
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(var(--col-right), 1fr)); gap: var(--space-4); }
  .preset { display: flex; min-width: 0; }
  .preset > :global(.card) { flex: 1 1 auto; }
  .preset.is-selected > :global(.card) { border-color: var(--accent-line); }
  .heading { margin: 0; font-size: var(--text-md); color: var(--muted); }
  .what { margin: 0; font-size: var(--text-sm); overflow-wrap: anywhere; }
  .details, .summary { display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: var(--space-1) var(--space-4); margin: 0; font-size: var(--text-sm); }
  dt { color: var(--muted); }
  dd { margin: 0; min-width: 0; overflow-wrap: anywhere; }
  dd.warn { color: var(--warn); }
  .steps { margin: 0; padding-left: var(--space-5); display: flex; flex-direction: column; gap: var(--space-2); font-size: var(--text-sm); }
  .words { margin: 0; padding: 0; list-style: none; display: flex; flex-wrap: wrap; gap: var(--space-1) var(--space-3); }
  .label { margin: var(--space-2) 0 0; color: var(--muted); font-size: var(--text-xs); font-weight: 600; }
  .quiet { margin: 0; color: var(--muted); font-size: var(--text-sm); }
  .notice { display: flex; align-items: flex-start; gap: var(--space-2); margin: 0; font-size: var(--text-sm); }
  .notice.warn { color: var(--warn); }
  .notice.bad { color: var(--danger); }
  .buttons { display: flex; flex-wrap: wrap; gap: var(--space-2); margin-top: auto; }
  .rename { display: flex; flex-wrap: wrap; gap: var(--space-2); }
  .rename input { flex: 1 1 auto; width: auto; }
  .with-icon { display: inline-flex; align-items: center; gap: var(--space-2); }
  code { font-size: var(--text-xs); }
</style>
