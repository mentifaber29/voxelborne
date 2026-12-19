<script lang="ts">
  /* nav1: the fortress search's navigator, as the model saw it. At each
     decision point (start, leg end, dead end, a lead) the search renders views
     from the bot's eyes and a top-down sketch, and asks the model where to go
     (src/brain/navigator.ts). Here: the decision shown (the latest, followed as
     new ones come, or one picked below), its images, the options with the one
     the model chose, its reason and the search's own default; under it the
     earlier decisions of the run. The images come from the control service by
     URL (the latest decisions' only; the trace file has them all). */
  import { control } from "./control.svelte";
  import { ago, clock, formatPos, formatTokens } from "./format";
  import type { NavDecisionView } from "./types";

  let { decisions }: { decisions: NavDecisionView[] } = $props();

  /* null: follow the latest decision. */
  let pickedId = $state<number | null>(null);

  const latest = $derived(decisions.at(-1) ?? null);
  const shown = $derived((pickedId === null ? null : decisions.find((d) => d.id === pickedId)) ?? latest);
  const shownIndex = $derived(shown ? decisions.findIndex((d) => d.id === shown.id) : -1);
  const following = $derived(pickedId === null || shown?.id === latest?.id);
  const earlier = $derived([...decisions].reverse());

  function pick(d: NavDecisionView | undefined): void {
    if (!d) return;
    pickedId = d.id === latest?.id ? null : d.id;
  }

  function label(text: string): string | null {
    const m = /^\s*([^:\s]{1,12})\s*:/.exec(text);
    return m ? m[1] : null;
  }

  function choiceText(d: NavDecisionView): string {
    if (d.answer) return `${d.answer.choice} (${d.answer.how})`;
    if (d.error) return "no answer";
    return "no choice";
  }

  const isSketch = (what: string) => what.startsWith("the sketch");
  /* The views from its eyes (one, or four round at the start) beside the
     top-down sketch; each keeps its number, as the model was told them. */
  const numbered = $derived(shown ? shown.images.map((im, i) => ({ im, i })) : []);
  const views = $derived(numbered.filter((x) => !isSketch(x.im.what)));
  const sketches = $derived(numbered.filter((x) => isSketch(x.im.what)));
</script>

{#snippet figure(d: NavDecisionView, im: NavDecisionView["images"][number], i: number, sketch: boolean)}
  <figure class="nav-figure" class:nav-sketch={sketch}>
    {#if im.kept}
      <a href={control.decisionImageUrl(d, i)} target="_blank" rel="noopener" title="the image at full size">
        <img src={control.decisionImageUrl(d, i)} alt={im.what} />
      </a>
    {:else}
      <div class="nav-gone">{d.id === latest?.id && !d.images.some((x) => x.kept) ? "coming…" : "not held here any more: the trace file has it"}</div>
    {/if}
    <figcaption>{i + 1} · {im.what}</figcaption>
  </figure>
{/snippet}

{#if !shown}
  <p class="empty">
    No navigator decision yet. The fortress search asks the model at its decision points (start, leg end, dead end) in
    the vanilla perception profile; its images and choices show here as they come.
  </p>
{:else}
  <div class="nav">
    <div class="nav-head">
      <span class="nav-why nav-why-{shown.why.replace(/\s+/g, '-')}">{shown.why}</span>
      <b>Decision {shownIndex + 1} of {decisions.length}</b>
      <span class="item-sub" title={new Date(shown.at).toISOString()}>{clock(shown.at)} · {ago(shown.at, control.tick)}</span>
      {#if shown.position}<span class="item-sub">at {formatPos(shown.position)}</span>{/if}
      <span class="nav-step">
        <button type="button" class="btn-small" disabled={shownIndex <= 0} onclick={() => pick(decisions[shownIndex - 1])} title="the decision before">◀</button>
        <button type="button" class="btn-small" disabled={shownIndex >= decisions.length - 1} onclick={() => pick(decisions[shownIndex + 1])} title="the decision after">▶</button>
        <button type="button" class="btn-small" class:is-on={following} onclick={() => (pickedId = null)} title="show each new decision as it comes">latest</button>
      </span>
    </div>

    <div class="nav-answer" class:nav-failed={!shown.answer}>
      {#if shown.answer}
        <div class="nav-choice">
          <span class="item-sub">the model chose</span>
          <b class="nav-chosen">{shown.answer.choice}</b>
          <span class="nav-how">{shown.answer.how}</span>
          {#if shown.searchLine?.includes("[names nothing]")}
            <span class="nav-warn" title="the search's line: the answer names no option or open way; its own rule decided">the search could not carry it out</span>
          {/if}
        </div>
        {#if shown.answer.reason}<p class="nav-reason">{shown.answer.reason}</p>{/if}
      {:else if shown.error}
        <p class="nav-reason">No answer: {shown.error}. The search's own rule decided.</p>
      {:else}
        <p class="nav-reason">The model answered without choosing{shown.text ? `: ${shown.text}` : "."} The search's own rule decided.</p>
      {/if}
      <p class="item-sub nav-default">
        The search's own rule would take: <b>{shown.defaultChoice ?? "–"}</b>
        {#if shown.ms !== null}· {(shown.ms / 1000).toFixed(1)} s{/if}
        {#if shown.usage}· {formatTokens(shown.usage.inputTokens)} in · {formatTokens(shown.usage.outputTokens)} out{/if}
        {#if shown.turn !== null}· turn {shown.turn}{/if}
      </p>
    </div>

    {#if shown.images.length > 0}
      <div class="nav-images">
        <div class="nav-grid" class:nav-grid-both={views.length > 0 && sketches.length > 0}>
          {#if views.length > 0}
            <div class="nav-views" class:nav-views-four={views.length >= 2}>
              {#each views as x (`${shown.id}:${x.i}`)}{@render figure(shown, x.im, x.i, false)}{/each}
            </div>
          {/if}
          {#each sketches as x (`${shown.id}:${x.i}`)}{@render figure(shown, x.im, x.i, true)}{/each}
        </div>
      </div>
    {:else if shown.answer}
      <p class="item-sub">No images with this decision.</p>
    {/if}

    <div class="nav-section">
      <h3>Options</h3>
      {#if shown.options.length > 0}
        <ul class="nav-options">
          {#each shown.options as text, i (i)}
            <li class:is-chosen={shown.chosenOption !== null && label(text) === shown.chosenOption}>{text}</li>
          {/each}
        </ul>
      {:else}
        <p class="item-sub">No open area in sight: a compass direction only{shown.answer && !shown.chosenOption ? ` (it took ${shown.answer.choice})` : ""}.</p>
      {/if}
    </div>

    {#if shown.state}
      <details class="nav-section">
        <summary>What the model read</summary>
        <pre class="program-pre">{shown.state}</pre>
      </details>
    {/if}
    {#if shown.searchLine}
      <details class="nav-section">
        <summary>The search's line on it</summary>
        <pre class="program-pre">{shown.searchLine}</pre>
      </details>
    {/if}

    <div class="nav-section">
      <h3>This run's decisions, newest first</h3>
      <ul class="list nav-history">
        {#each earlier as d (d.id)}
          <li>
            <button type="button" class="nav-row" class:is-shown={d.id === shown.id} onclick={() => pick(d)}>
              <span class="nav-row-time">{clock(d.at)}</span>
              <span class="nav-why nav-why-{d.why.replace(/\s+/g, '-')}">{d.why}</span>
              <b class="nav-row-choice" class:nav-row-none={!d.answer}>{choiceText(d)}</b>
              <span class="nav-row-reason">{d.answer?.reason ?? d.error ?? ""}</span>
              <span class="item-meta">{d.images.length} img{d.position ? ` · ${formatPos(d.position)}` : ""}</span>
            </button>
          </li>
        {/each}
      </ul>
    </div>
  </div>
{/if}

<style>
  .nav { display: flex; flex-direction: column; gap: var(--space-3); }
  .nav-head { display: flex; align-items: baseline; gap: var(--space-2); flex-wrap: wrap; }
  .nav-step { margin-left: auto; display: flex; gap: var(--space-1); }
  .btn-small { min-height: var(--control-h-sm); padding: 0 10px; font-size: var(--text-sm); }
  .btn-small.is-on { border-color: var(--accent); color: var(--accent); }
  .nav-why { font-size: var(--text-xs); text-transform: uppercase; letter-spacing: 0.04em; border: 1px solid var(--line-strong); border-radius: var(--radius-pill); padding: 0 8px; color: var(--muted); white-space: nowrap; }
  .nav-why-start { color: var(--accent); border-color: var(--accent); }
  .nav-why-dead-end { color: var(--warn); border-color: var(--warn); }
  .nav-why-leg-end { color: var(--s-queued); border-color: var(--s-queued); }
  .nav-answer { background: var(--panel-2); border-left: 3px solid var(--accent); border-radius: var(--radius-md); padding: var(--space-3) var(--space-4); display: flex; flex-direction: column; gap: var(--space-1); }
  .nav-answer.nav-failed { border-left-color: var(--danger); }
  .nav-choice { display: flex; align-items: baseline; gap: 8px; }
  .nav-chosen { font-size: var(--text-lg); color: var(--accent); }
  .nav-how { color: var(--muted); }
  .nav-warn { color: var(--warn); font-size: var(--text-xs); }
  .nav-reason { margin: 0; line-height: 1.4; }
  .nav-default { margin: 0; }
  /* 512x288 views and a 512x512 sketch: side by side at 3 to 2 their heights
     about match (one view, or four as two by two); stacked when narrow. */
  .nav-images { container-type: inline-size; max-width: 1100px; }
  .nav-grid { display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; align-items: start; max-width: 640px; }
  .nav-grid.nav-grid-both { grid-template-columns: minmax(0, 3fr) minmax(0, 2fr); max-width: none; }
  @container (max-width: 520px) { .nav-grid.nav-grid-both { grid-template-columns: minmax(0, 1fr); } }
  .nav-views { display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; }
  .nav-views.nav-views-four { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .nav-figure { margin: 0; display: flex; flex-direction: column; gap: 2px; min-width: 0; }
  .nav-figure img { display: block; width: 100%; height: auto; border-radius: var(--radius-sm); border: 1px solid var(--line); background: var(--image-bg); }
  .nav-sketch img { image-rendering: pixelated; }
  .nav-figure figcaption { color: var(--muted); font-size: var(--text-xs); }
  .nav-gone { aspect-ratio: 16 / 9; display: flex; align-items: center; justify-content: center; text-align: center; padding: var(--space-2); color: var(--muted); font-size: var(--text-xs); border: 1px dashed var(--line-strong); border-radius: var(--radius-sm); }
  .nav-sketch .nav-gone { aspect-ratio: 1; }
  .nav-section h3, .nav-section summary { margin: 0 0 var(--space-1); font-size: var(--text-xs); text-transform: uppercase; letter-spacing: 0.06em; color: var(--muted); font-weight: 600; cursor: default; }
  .nav-section summary { cursor: pointer; }
  .nav-options { margin: 0; padding-left: 18px; display: flex; flex-direction: column; gap: var(--space-1); font-size: var(--text-sm); }
  .nav-options li.is-chosen { color: var(--accent); font-weight: 600; }
  .nav-options li.is-chosen::marker { content: "▶ "; }
  .nav-history { max-height: 40vh; gap: 2px; }
  .nav-row { display: flex; align-items: baseline; gap: var(--space-2); width: 100%; min-height: 0; text-align: left; background: var(--panel-2); color: var(--text); border: 1px solid transparent; border-radius: var(--radius-md); padding: 6px var(--space-3); cursor: pointer; font: inherit; font-size: var(--text-sm); }
  .nav-row.is-shown { border-color: var(--accent); }
  .nav-row-time { color: var(--muted); font-size: var(--text-xs); font-variant-numeric: tabular-nums; }
  .nav-row-choice { white-space: nowrap; }
  .nav-row-none { color: var(--danger); }
  .nav-row-reason { color: var(--muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; flex: 1 1 auto; }
  .nav-row .item-meta { flex: 0 0 auto; }
</style>
