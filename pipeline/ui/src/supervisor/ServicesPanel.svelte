<script lang="ts">
  /* Services (stage 7): the build pipeline's programs, each started by the
     supervisor on this PC as a fixed action with arguments of closed sets: the
     /v1 service, the planner in agents mode, the world API's observer (beside
     an agent's run too; it takes no lock) and the admin mode (on a server whose
     lock is free; the supervisor holds that lock while it runs; its window opens
     with its start, in one click), and the pipeline's setup. `npm run up` itself is not a
     button: its card says why and which pieces stand for it. The admin mode's
     --settle and --area are not offered. */
  import Card from "../ui/Card.svelte";
  import EmptyState from "../ui/EmptyState.svelte";
  import { ask } from "../ui/confirm.svelte";
  import { toast } from "../ui/toast.svelte";
  import ProgramCard from "./ProgramCard.svelte";
  import { supervisor } from "./supervisor.svelte";
  import type { ProgramArgs, ProgramId } from "./types";

  let { readOnly = false }: { readOnly?: boolean } = $props();
  $effect(() => supervisor.need("programs"));

  const view = $derived(supervisor.programs);
  const of = (id: ProgramId) => view?.programs.find((p) => p.id === id) ?? null;
  const free = $derived(view?.servers.filter((s) => s.up && s.lock === "free").map((s) => s.n) ?? []);
  /* The world API runs beside an agent's run too (the owner, 2026-11-26): a server free or held by an agent's run. */
  const observable = $derived(view?.servers.filter((s) => s.observable).map((s) => s.n) ?? []);

  let worldServer = $state<number | null>(null);
  let adminServer = $state<number | null>(null);
  let drafter = $state<"real" | "hut">("real");
  /* The owner (2026-11-26): the window opens with the start; 60 minutes unless chosen otherwise. */
  let arm = $state<0 | 600 | 3600>(3600);
  let skipUi = $state(false);
  let provider = $state<"openai" | "anthropic">("openai");
  /* bmod1: the model each build service is started with; empty is pipeline/.env's, shown as the placeholder. */
  let designModel = $state("");
  let designProvider = $state<"" | "openai" | "anthropic">("");
  let layoutModel = $state("");
  let layoutProvider = $state<"" | "openai" | "anthropic">("");
  const modelArgs = (model: string, modelProvider: "" | "openai" | "anthropic"): ProgramArgs => ({ ...(model.trim() ? { model: model.trim() } : {}), ...(modelProvider ? { modelProvider } : {}) });
  const startedWith = (id: ProgramId): string | null => {
    const run = of(id)?.run;
    if (!run || run.state === "ended") return null;
    return run.args.model || run.args.modelProvider ? [run.args.modelProvider, run.args.model].filter(Boolean).join(" ") : "pipeline/.env's";
  };

  async function go(id: ProgramId, args: ProgramArgs): Promise<void> {
    const answer = await supervisor.startProgram(id, args);
    toast(answer.ok ? (answer.value?.message ?? "Started") : `Not started: ${answer.detail}`, answer.ok ? "ok" : "error");
  }

  async function startWorld(): Promise<void> {
    if (worldServer === null || !observable.includes(worldServer)) return void toast("Choose a server that is up, free or used by an agent's run", "warn");
    const yes = await ask({
      title: `Start the world API on server ${worldServer}?`,
      body: `An observer bot (PlannerEye) joins server ${worldServer} as a player, taking one of its 8 player places, and serves what it sees on port 8767; it places nothing. It runs beside an agent's run. While it runs, the page starts no eval or arena run on server ${worldServer}; a run the coordinator starts by itself cannot know of it.`,
      confirm: "Start the observer",
    });
    if (yes) await go("world-api", { server: worldServer });
  }

  async function startAdmin(): Promise<void> {
    if (adminServer === null || !free.includes(adminServer)) return void toast("Choose a server that is up and free", "warn");
    // The owner (2026-11-26): starting it is the check; no question of its own. The card says what the click does.
    await go("admin", { server: adminServer, drafter, arm });
  }

  async function startSetup(): Promise<void> {
    const yes = await ask({
      title: "Set up the build pipeline?",
      body: `It installs from the network into pipeline/.venv (pip, the project's requirements), writes pipeline/.env from its example when there is none (no key in it; ${provider === "openai" ? "OpenAI's models" : "an Anthropic design model and no layout model"})${skipUi ? "" : ", and runs npm ci and npm run build in pipeline/ui: this page's build is made again, reload it afterwards"}. It changes files of this checkout and takes minutes.`,
      confirm: "Set it up",
    });
    if (yes) await go("pipeline-setup", { skipUi, provider });
  }
</script>

{#if !view}
  {#if supervisor.programsProblem}
    <EmptyState icon="alert" title="The services could not be read"><p>{supervisor.programsProblem}</p></EmptyState>
  {:else}
    <p class="quiet">Asking the supervisor…</p>
  {/if}
{:else}
  <section class="grid" aria-label="The build pipeline's services">
    {#if of("inference")}
      <ProgramCard program={of("inference")!} {readOnly} onstart={() => go("inference", modelArgs(designModel, designProvider))}>
        {#snippet options()}
          <label class="field">Design model
            <input type="text" maxlength="128" bind:value={designModel} placeholder={view.models.design.model || "pipeline/.env's"} />
          </label>
          <label class="field">Provider
            <select bind:value={designProvider}><option value="">{view.models.design.provider || "pipeline/.env's"} (pipeline/.env)</option><option value="openai">openai</option><option value="anthropic">anthropic</option></select>
          </label>
          <p class="say">Every building's design. Empty: pipeline/.env's. It holds from the start: for another model stop it and start it again.{#if startedWith("inference")} Running with: {startedWith("inference")}.{/if}</p>
        {/snippet}
      </ProgramCard>
    {/if}
    {#if of("planner")}
      <ProgramCard program={of("planner")!} {readOnly} onstart={() => go("planner", modelArgs(layoutModel, layoutProvider))}>
        {#snippet options()}
          <label class="field">Layout model
            <input type="text" maxlength="128" bind:value={layoutModel} placeholder={view.models.layout.model || "pipeline/.env's"} />
          </label>
          <label class="field">Provider
            <select bind:value={layoutProvider}><option value="">{view.models.layout.provider || "pipeline/.env's"} (pipeline/.env)</option><option value="openai">openai</option><option value="anthropic">anthropic</option></select>
          </label>
          <p class="say">A settlement's layout: its buildings, zones and places. Empty: pipeline/.env's. It holds from the start: for another model stop it and start it again.{#if startedWith("planner")} Running with: {startedWith("planner")}.{/if}</p>
        {/snippet}
      </ProgramCard>
    {/if}
    {#if of("world-api")}
      <ProgramCard program={of("world-api")!} {readOnly} onstart={startWorld}>
        {#snippet options()}
          <label class="field">Server
            <select bind:value={worldServer}>
              <option value={null}>choose</option>
              {#each observable as n (n)}<option value={n}>server {n}</option>{/each}
            </select>
          </label>
          <p class="say">It takes one of the server's 8 player places. While it runs there, the page starts no eval or arena run on that server.</p>
        {/snippet}
      </ProgramCard>
    {/if}
    {#if of("admin")}
      <ProgramCard program={of("admin")!} {readOnly} onstart={startAdmin}>
        {#snippet options()}
          <label class="field">Server
            <select bind:value={adminServer}>
              <option value={null}>choose</option>
              {#each free as n (n)}<option value={n}>server {n}</option>{/each}
            </select>
          </label>
          <label class="field">Drafter
            <select bind:value={drafter}><option value="real">real (/v1)</option><option value="hut">hut (no model)</option></select>
          </label>
          <label class="field">Placement window
            <select bind:value={arm}><option value={3600}>open 60 min</option><option value={600}>open 10 min</option><option value={0}>shut</option></select>
          </label>
          <p class="say">
            {#if arm > 0}This click starts it, and the planner may place blocks by server commands on {adminServer !== null ? `server ${adminServer}` : "the server chosen"} for the next {arm / 60} minutes. Then placement is shut; for more, start it again.{:else}This click starts it with placement shut: nothing is placed (the window can be opened only in a terminal of npm run admin).{/if}
          </p>
        {/snippet}
      </ProgramCard>
    {/if}
    {#if of("pipeline-setup")}
      <ProgramCard program={of("pipeline-setup")!} {readOnly} startLabel="Set up" onstart={startSetup}>
        {#snippet options()}
          <label class="field">Models for pipeline/.env
            <select bind:value={provider}><option value="openai">openai</option><option value="anthropic">anthropic (design only)</option></select>
          </label>
          <label class="check"><input type="checkbox" bind:checked={skipUi} /> skip the dashboard's build</label>
        {/snippet}
      </ProgramCard>
    {/if}
    <Card title="npm run up" note="Not a button here">
      <p class="about">{view.up.why}</p>
      <p class="about">On this PC: <code>{view.up.command}</code></p>
    </Card>
  </section>
{/if}

<style>
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 420px), 1fr)); gap: var(--space-4); align-items: start; }
  .field { display: flex; flex-direction: column; gap: var(--space-1); font-size: var(--text-xs); color: var(--muted); }
  .field select { width: auto; }
  .say { flex-basis: 100%; margin: 0; font-size: var(--text-sm); color: var(--text); }
  .check { display: inline-flex; align-items: center; gap: var(--space-2); font-size: var(--text-sm); }
  .about { margin: 0; color: var(--muted); font-size: var(--text-sm); line-height: 1.5; }
  code { font-size: var(--text-xs); }
  .quiet { margin: 0; color: var(--muted); font-size: var(--text-sm); }
</style>
