<script lang="ts">
  /* The Overview's part of the Control page (stage 5): on the supervisor's own
     page with a paired browser, the pool's servers in a row (their state
     and who holds each), and the presets as quick starts. A quick start opens
     the preset's review on Presets, where its steps are shown and the same
     question as Launch is asked before anything starts; nothing starts from
     here. On any other page, and unpaired, nothing of it is shown and nothing
     is asked of the supervisor but whether this page is its own. */
  import { formatRoute } from "../../../../src/control/route";
  import Badge from "../ui/Badge.svelte";
  import Icon from "../ui/Icon.svelte";
  import { PHASES } from "./describe";
  import BoxCard from "./BoxCard.svelte";
  import { supervisor } from "./supervisor.svelte";
  import type { ServerView } from "./types";

  // Asked only on the supervisor's page; elsewhere hello() says no and nothing more is sent.
  // Every 30 s when nothing is under way: a look asks Docker and checks every preset again (ctl3's review, point 11).
  $effect(() => supervisor.watch(30_000));

  const shown = $derived(supervisor.here === true && supervisor.paired && !supervisor.needsPairing && supervisor.pool !== null);
  const servers = $derived(supervisor.pool?.servers ?? []);
  const presets = $derived(supervisor.presets?.presets ?? []);

  function holder(s: ServerView): string {
    if (s.lock.state === "held") return s.lock.job ?? "held";
    if (s.lock.state === "unreadable") return "lock unreadable";
    const run = supervisor.runs?.runs.find((r) => r.server === s.n && r.state !== "ended" && r.state !== "failed");
    if (run) return run.eval ? `${run.eval.arena ? `arena ${run.eval.arena}` : run.eval.scenario} (${run.state})` : `${run.what} (${run.state})`;
    return "free";
  }

  const presetHref = (id: string): string => formatRoute({ page: "control", path: ["presets"], query: { preset: id } });
  const serverHref = (n: number): string => formatRoute({ page: "control", path: ["servers"], query: { server: String(n), panel: "logs" } });
</script>

{#if shown}
  <!-- Stage 7: the box, started and stopped here as npm run box:up and box:down do. -->
  <section class="block" aria-label="The box">
    <h2 class="section-title">The box</h2>
    <BoxCard readOnly={supervisor.readOnly} />
  </section>

  <section class="block" aria-label="The pool's servers">
    <h2 class="section-title">Servers</h2>
    <div class="row">
      {#each servers as s (s.n)}
        {@const phase = PHASES[s.phase]}
        <a class="server" href={serverHref(s.n)} title={s.lock.text}>
          <span class="top"><strong>{s.n}</strong> <Badge tone={phase.tone} dot>{phase.label}</Badge></span>
          <span class="who">{holder(s)}</span>
        </a>
      {/each}
    </div>
  </section>

  <section class="block" aria-label="Presets">
    <h2 class="section-title">Quick starts</h2>
    {#if presets.length === 0}
      <p class="quiet">No preset yet: put a run together on <a href={formatRoute({ page: "control", path: ["launch"] })}>Launch</a> and save it as one.</p>
    {:else}
      <div class="row">
        {#each presets as p (p.id)}
          {#if !p.broken}
            <a class="preset" href={presetHref(p.id)} class:is-off={!!p.problem} title={p.problem ?? p.what ?? undefined}>
              <span class="top"><Icon name="play" size={16} /> <strong>{p.name}</strong></span>
              <span class="who">{p.problem ? "does not pass now" : `${p.what ?? ""}${p.run ? `, server ${p.run.server}` : ""}`}</span>
            </a>
          {/if}
        {/each}
      </div>
      <p class="quiet">A quick start opens the preset's review on Control; it starts after the same question as Launch.</p>
    {/if}
  </section>
{/if}

<style>
  .block { display: flex; flex-direction: column; gap: var(--space-3); }
  .section-title { margin: 0; font-size: var(--text-sm); font-weight: 600; color: var(--muted); text-transform: uppercase; letter-spacing: 0.07em; }
  .row { display: flex; flex-wrap: wrap; gap: var(--space-3); }
  .server, .preset {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    flex: 1 1 0;
    min-width: var(--col-left);
    max-width: var(--col-right);
    padding: var(--space-3) var(--space-4);
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    background: var(--panel);
    color: var(--text);
    text-decoration: none;
  }
  .server:hover, .preset:hover { border-color: var(--line-strong); }
  .preset.is-off { opacity: 0.7; }
  .top { display: inline-flex; align-items: center; gap: var(--space-2); }
  .who { color: var(--muted); font-size: var(--text-xs); overflow-wrap: anywhere; display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
  .quiet { margin: 0; color: var(--muted); font-size: var(--text-sm); }
</style>
