<script lang="ts">
  /* The settings file's form (w7 to w9; ui2 moved it out of the agents' 330 px
     side column onto the Settings page, in sections with room): the agents'
     defaults, the budget, the prices and the build presets. It belongs to one
     process's memory root: the process chosen on the page, or this dashboard's
     own service when none is (SettingsPage.svelte says whose). Keyed by that
     process, so a form half filled for one is never saved to another. */
  import InfoTip from "../components/InfoTip.svelte";
  import Card from "../ui/Card.svelte";
  import Field from "../ui/Field.svelte";
  import Icon from "../ui/Icon.svelte";
  import { ask } from "../ui/confirm.svelte";
  import { control } from "./control.svelte";
  import { formatDollars, formatTokens } from "./format";
  import type { ControlSettings, EffectiveSetting } from "./types";

  /* The form is seeded from the file once, and again only after a save or when
     asked: a settings event (another tab saved) must not wipe what is being
     typed here. */
  let draft = $state<ControlSettings | null>(null);
  /* A number field bound in Svelte gives a number, or null when it is empty:
     empty is "no limit". */
  let maxTokens = $state<number | null>(null);
  let maxDollars = $state<number | null>(null);
  let saving = $state(false);
  let seededFrom = $state("");

  function seed(s: ControlSettings) {
    draft = structuredClone(s);
    maxTokens = s.budget.maxTokens;
    maxDollars = s.budget.maxDollars;
    seededFrom = JSON.stringify(s);
  }

  $effect(() => {
    const saved = control.settings?.saved;
    if (saved && draft === null) seed(saved);
  });

  const readOnly = $derived(control.settings?.readOnly ?? true);
  const fileChanged = $derived(!!control.settings && JSON.stringify(control.settings.saved) !== seededFrom);
  const bounds = $derived(control.settings?.bounds);
  const effective = $derived(new Map((control.settings?.effective ?? []).map((e) => [e.key, e])));
  const running = $derived(control.settings?.effective !== null && control.settings?.effective !== undefined);

  function current(key: EffectiveSetting["key"]): string {
    const e = effective.get(key);
    if (!e) return "";
    const where = e.from === "flag" ? "a flag" : e.from === "env" ? `env ${e.variable}` : e.from === "file" ? "this file" : "the default";
    return `this run: ${e.value} (${where})`;
  }
  const overridden = (key: EffectiveSetting["key"]) => {
    const from = effective.get(key)?.from;
    return from === "env" || from === "flag";
  };

  const limit = (v: number | null | undefined): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

  async function save() {
    if (!draft) return;
    saving = true;
    const next: ControlSettings = { ...$state.snapshot(draft), budget: { maxTokens: limit(maxTokens), maxDollars: limit(maxDollars) } };
    const saved = await control.saveSettings(next);
    if (saved) seed(saved.settings.saved);
    saving = false;
  }

  function addPrice() {
    if (!draft) return;
    let name = "model";
    for (let i = 2; draft.prices[name]; i++) name = `model-${i}`;
    draft.prices[name] = { input: 0, cachedInput: 0, output: 0 };
  }

  function renamePrice(from: string, to: string) {
    if (!draft || from === to || !to.trim()) return;
    const entries = Object.entries(draft.prices).map(([k, v]) => [k === from ? to.trim() : k, v] as const);
    draft.prices = Object.fromEntries(entries);
  }

  function removePrice(name: string) {
    if (!draft) return;
    const { [name]: _gone, ...rest } = draft.prices;
    draft.prices = rest;
  }

  function addPreset() {
    draft?.buildPresets.push({ name: `preset ${draft.buildPresets.length + 1}`, prompt: "", labels: [], palette: [], size: { x: 9, y: 8, z: 9 } });
  }

  const list = (text: string) => text.split(",").map((s) => s.trim()).filter(Boolean);

  async function resetBudget() {
    const yes = await ask({
      title: "Count the budget from now?",
      body: "What was spent so far is forgotten, for every agent process and the pipeline. The limits stay as they are.",
      confirm: "Reset the count",
      danger: true,
    });
    if (yes) void control.resetBudget();
  }
</script>

{#if !draft || !bounds}
  <Card label="Settings">
    <p class="settings-quiet">Loading the settings…</p>
  </Card>
{:else}
  <div class="settings-grid">
    <div class="span-all">
      <Card title="Agent defaults" note="Read by the next npm run agent of this checkout; a variable of the environment (.env) or a flag still wins, and says so under the field.">
        {#snippet info()}
          <InfoTip label="About the settings">
            Saved to the settings file beside the memory. The budget and the prices hold at once, in every
            agent process; the rest is read by the next <code>npm run agent</code>. A value set in the
            environment (.env) or by a flag still wins over the file, and says so here.
          </InfoTip>
        {/snippet}
        <fieldset class="plain" disabled={readOnly}>
          {#if !running}
            <p class="settings-quiet">No agent runs in this process, so no field says what a running one uses.</p>
          {/if}
          <div class="check-row">
            <label class="check">
              <input type="checkbox" bind:checked={draft.agents.multiagent} />
              <span>Multi-agent mode: tasks may start sub-agents</span>
            </label>
            {#if current("multiagent")}<span class="setting-state" class:is-over={overridden("multiagent")}>{current("multiagent")}</span>{/if}
          </div>
          <div class="fields fields-3">
            <Field label="Max agents ({bounds.maxAgents.min}–{bounds.maxAgents.max})" note={current("maxAgents")} warn={overridden("maxAgents")}>
              <input type="number" min={bounds.maxAgents.min} max={bounds.maxAgents.max} bind:value={draft.agents.maxAgents} />
            </Field>
            <Field label="Max depth ({bounds.maxDepth.min}–{bounds.maxDepth.max})" note={current("maxDepth")} warn={overridden("maxDepth")}>
              <input type="number" min={bounds.maxDepth.min} max={bounds.maxDepth.max} bind:value={draft.agents.maxDepth} />
            </Field>
            <Field label="Spawns per task ({bounds.maxSpawnsPerTask.min}–{bounds.maxSpawnsPerTask.max})" note={current("maxSpawnsPerTask")} warn={overridden("maxSpawnsPerTask")}>
              <input type="number" min={bounds.maxSpawnsPerTask.min} max={bounds.maxSpawnsPerTask.max} bind:value={draft.agents.maxSpawnsPerTask} />
            </Field>
          </div>
          <div class="fields fields-3">
            <Field label="Perception" note={current("perception")} warn={overridden("perception")}>
              <input list="perception-profiles" bind:value={draft.agents.perception} />
            </Field>
            <Field label="Building" note={current("buildPlace")} warn={overridden("buildPlace")}>
              <select bind:value={draft.agents.buildPlace}>
                <option value="vanilla">as a player: walks, climbs, clicks</option>
                <option value="remote">from afar: every cell in the radius, exact state</option>
              </select>
            </Field>
            <Field label="Radius from afar ({bounds.buildPlaceRadius.min}–{bounds.buildPlaceRadius.max})" note={current("buildPlaceRadius")} warn={overridden("buildPlaceRadius")}>
              <input type="number" min={bounds.buildPlaceRadius.min} max={bounds.buildPlaceRadius.max} bind:value={draft.agents.buildPlaceRadius} disabled={draft.agents.buildPlace !== "remote"} />
            </Field>
          </div>
          <datalist id="perception-profiles">
            <option value="open"></option>
            <option value="vanilla"></option>
            <option value="vanilla:images=on"></option>
            <option value="open:radius=48,walls=off"></option>
          </datalist>
          <div class="fields fields-3">
            <Field label="Building materials" note={current("buildSupply")} warn={overridden("buildSupply")}>
              <select bind:value={draft.agents.buildSupply}>
                <option value="chests">from the chests near; what none holds is said</option>
                <option value="given">tests: what no chest holds is given</option>
              </select>
            </Field>
            <Field label="Sub-agents join" note={current("join")} warn={overridden("join")}>
              <select bind:value={draft.agents.join}>
                <option value="spawn">at the world spawn, as new players</option>
                <option value="parent">beside their parent (eval runs)</option>
              </select>
            </Field>
          </div>
        </fieldset>
      </Card>
    </div>

    <Card title="Budget" note="One limit over the agents and the pipeline; changes hold at once.">
      {#snippet info()}
        <InfoTip label="About the budget">
          A hard limit over every model call of the agents, counted since the last reset over every
          agent process; tokens are input (cached included) plus output. A task that meets it ends
          as a limit and keeps its plan. Changes hold at once. Eval runs are counted in the Usage tab, never here: the limit never
          stops one.
        </InfoTip>
      {/snippet}
      {#snippet actions()}
        <button type="button" class="danger" disabled={readOnly} onclick={resetBudget}>Reset the count</button>
      {/snippet}
      <fieldset class="plain" disabled={readOnly}>
        <div class="fields fields-2">
          <Field label="Tokens" note="Empty: no limit">
            <input type="number" min="1" step="1" bind:value={maxTokens} placeholder="none" />
          </Field>
          <Field label="Dollars" note="Empty: no limit">
            <input type="number" min="0.01" step="0.01" bind:value={maxDollars} placeholder="none" />
          </Field>
        </div>
      </fieldset>
      {#if control.budget}
        {@const b = control.budget}
        <dl class="facts budget-facts">
          <dt>Spent</dt><dd>{formatTokens(b.spent.tokens)} tokens · {formatDollars(b.spent.dollars)}</dd>
          <dt>Since</dt><dd>{b.spent.since.slice(0, 16).replace("T", " ")} UTC</dd>
          {#if b.spent.unpricedTokens}<dt>Without a price</dt><dd>{formatTokens(b.spent.unpricedTokens)} tokens</dd>{/if}
          {#if b.eval?.calls > 0}<dt>Eval runs, besides</dt><dd>{formatTokens(b.eval.tokens)} tokens · {formatDollars(b.eval.dollars)}: not limited</dd>{/if}
        </dl>
        {#if b.exhausted}<p class="setting-state is-over">{b.exhausted}</p>{/if}
        {#if b.unpricedModels.length}<p class="setting-state is-over">No price for {b.unpricedModels.join(", ")}</p>{/if}
      {/if}
    </Card>

    <Card title="Prices" note="Dollars per million tokens, by model. They hold at once.">
      {#snippet actions()}
        <button type="button" class="with-icon" disabled={readOnly} onclick={addPrice}><Icon name="plus" size={16} /> Add a model</button>
      {/snippet}
      <fieldset class="plain" disabled={readOnly}>
        <table class="prices">
          <thead><tr><th>Model</th><th>Input</th><th>Cached</th><th>Output</th><th><span class="sr-only">Remove</span></th></tr></thead>
          <tbody>
            {#each Object.entries(draft.prices) as [model, price] (model)}
              <tr>
                <td><input aria-label="Model name" value={model} onchange={(e) => renamePrice(model, e.currentTarget.value)} /></td>
                <td><input aria-label="{model}: input" type="number" min="0" step="0.01" bind:value={price.input} /></td>
                <td><input aria-label="{model}: cached input" type="number" min="0" step="0.001" bind:value={price.cachedInput} /></td>
                <td><input aria-label="{model}: output" type="number" min="0" step="0.01" bind:value={price.output} /></td>
                <td>
                  <button type="button" class="ghost danger icon-button" title="Remove {model}" aria-label="Remove {model}" onclick={() => removePrice(model)}>
                    <Icon name="trash" size={16} />
                  </button>
                </td>
              </tr>
            {:else}
              <tr><td colspan="5" class="settings-quiet">No price: the dollars of every call are unknown.</td></tr>
            {/each}
          </tbody>
        </table>
      </fieldset>
    </Card>

    <div class="span-all">
      <Card title="Build presets" note="Templates for a structure an agent asks the build pipeline for.">
        {#snippet info()}
          <InfoTip label="About the build presets">
            Templates for a structure the agent asks the build pipeline for: the prompt, labels,
            preferred blocks (palette) and the size of the draft region. Read when the agent requests
            a structure, from round w4 on.
          </InfoTip>
        {/snippet}
        {#snippet actions()}
          <button type="button" class="with-icon" disabled={readOnly} onclick={addPreset}><Icon name="plus" size={16} /> Add a preset</button>
        {/snippet}
        <fieldset class="plain presets" disabled={readOnly}>
          {#each draft.buildPresets as preset, i (i)}
            <div class="preset">
              <div class="preset-head">
                <Field label="Name"><input class="preset-name" bind:value={preset.name} /></Field>
                <Field label="Size X"><input type="number" min="1" max="256" bind:value={preset.size.x} /></Field>
                <Field label="Y"><input type="number" min="1" max="384" bind:value={preset.size.y} /></Field>
                <Field label="Z"><input type="number" min="1" max="256" bind:value={preset.size.z} /></Field>
                <button type="button" class="ghost danger icon-button" title="Remove {preset.name}" aria-label="Remove {preset.name}" onclick={() => draft?.buildPresets.splice(i, 1)}>
                  <Icon name="trash" size={16} />
                </button>
              </div>
              <Field label="Prompt"><textarea rows="3" bind:value={preset.prompt}></textarea></Field>
              <div class="fields fields-2">
                <Field label="Labels" note="Separated by commas">
                  <input value={preset.labels.join(", ")} onchange={(e) => (preset.labels = list(e.currentTarget.value))} />
                </Field>
                <Field label="Palette (block ids)" note="Separated by commas">
                  <input value={preset.palette.join(", ")} onchange={(e) => (preset.palette = list(e.currentTarget.value))} />
                </Field>
              </div>
            </div>
          {:else}
            <p class="settings-quiet">No preset yet.</p>
          {/each}
        </fieldset>
      </Card>
    </div>
  </div>

  <footer class="settings-foot">
    <div class="foot-text">
      {#if fileChanged}<p class="setting-state is-over">The file changed since this form was filled: Reload shows what it holds now.</p>{/if}
      <p class="foot-file" title={control.settings?.file}>
        {control.settings?.file}{control.settings?.exists ? "" : " (not written yet: the agents use their defaults)"}
      </p>
    </div>
    <button type="button" class="ghost" onclick={() => control.settings && seed(control.settings.saved)}>Reload</button>
    <button type="button" class="primary large" disabled={readOnly || saving} onclick={save}>{saving ? "Saving…" : "Save"}</button>
  </footer>
{/if}

<style>
  .settings-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 480px), 1fr));
    align-items: start;
    gap: var(--space-4);
  }
  .span-all { grid-column: 1 / -1; min-width: 0; }
  fieldset.plain { border: 0; margin: 0; padding: 0; min-width: 0; display: flex; flex-direction: column; gap: var(--space-4); }
  .fields { display: grid; gap: var(--space-4); align-items: start; }
  .fields-3 { grid-template-columns: repeat(auto-fit, minmax(min(100%, 220px), 1fr)); }
  .fields-2 { grid-template-columns: repeat(auto-fit, minmax(min(100%, 200px), 1fr)); }
  .check-row { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2) var(--space-4); }
  .check { display: flex; align-items: center; gap: var(--space-2); font-size: var(--text-md); cursor: pointer; }
  .check input { width: 18px; height: 18px; margin: 0; }
  .setting-state { margin: 0; color: var(--muted); font-size: var(--text-xs); line-height: 1.4; }
  .setting-state.is-over { color: var(--warn); }
  .settings-quiet { margin: 0; color: var(--muted); font-size: var(--text-sm); line-height: 1.5; }
  .budget-facts { font-size: var(--text-sm); }
  .prices { width: 100%; border-collapse: collapse; }
  .prices th { color: var(--muted); font-size: var(--text-xs); font-weight: 600; text-transform: uppercase; letter-spacing: 0.06em; text-align: left; padding: 0 var(--space-2) var(--space-2) 0; }
  .prices td { padding: 0 var(--space-2) var(--space-2) 0; }
  .prices td:first-child { width: 38%; }
  .prices td:last-child, .prices th:last-child { width: 40px; padding-right: 0; }
  .with-icon { display: inline-flex; align-items: center; gap: 6px; white-space: nowrap; }
  .icon-button { display: grid; place-items: center; width: var(--control-h); padding: 0; }
  .presets { gap: var(--space-3); }
  .preset { display: flex; flex-direction: column; gap: var(--space-3); padding: var(--space-4); border: 1px solid var(--line); border-radius: var(--radius-md); background: var(--panel-2); }
  .preset-head { display: grid; grid-template-columns: minmax(0, 1fr) repeat(3, 84px) auto; gap: var(--space-3); align-items: end; }
  .preset-name { font-weight: 600; }
  .sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
  /* Save is always in reach, however long the page: the foot sticks to the bottom of the scroll. */
  .settings-foot {
    position: sticky;
    bottom: calc(-1 * var(--space-5));
    z-index: 2;
    display: flex;
    align-items: center;
    gap: var(--space-3);
    margin: var(--space-4) calc(-1 * var(--space-5)) calc(-1 * var(--space-5));
    padding: var(--space-3) var(--space-5);
    background: var(--panel);
    border-top: 1px solid var(--line);
  }
  .foot-text { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
  .foot-file { margin: 0; color: var(--muted); font-family: var(--font-mono); font-size: var(--text-xs); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
</style>
