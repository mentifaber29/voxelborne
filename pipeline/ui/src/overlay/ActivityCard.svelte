<script lang="ts">
  /* What the agent is doing now, from the overlay's state: the main goal (its
     task), the plan step it works on, the skill in its hands (the mc action in
     flight inside its program, or the program, or the build tool's job), and a
     reflex while one has taken over. `now` is in the records' own clock: the
     hub's epoch ms live, the trace's t in a replay. A card of fixed width, the
     same over a video as in the dashboard. */
  import { activeReflexes, reflexKind, reflexLabel, sinceText, skillLine, type OverlayState } from "./overlay";

  /* width null: as wide as its place, up to 460 px (the dashboard); a number: fixed (a video). */
  let { state, now, width = 380 }: { state: OverlayState; now: number; width?: number | null } = $props();

  const goal = $derived(state.goal?.text ?? state.runGoal ?? null);
  const step = $derived(state.plan && state.plan.current !== null ? state.plan.steps[state.plan.current] : null);
  const skill = $derived(skillLine(state));
  const reflexes = $derived(activeReflexes(state, now));
  const doneSteps = $derived(state.plan ? state.plan.steps.filter((s) => s.status === "done").length : 0);
</script>

<div class="ov-card" class:ov-fluid={width === null} style:width={width === null ? null : `${width}px`}>
  <div class="ov-line ov-goal">
    <span class="ov-key">Goal</span>
    <span class="ov-val">
      {#if goal}{goal}{:else if state.ended}<em>run ended</em>{:else}<em>no task</em>{/if}
    </span>
  </div>
  <div class="ov-line">
    <span class="ov-key">Step</span>
    <span class="ov-val">
      {#if step && state.plan}
        <b class="ov-count">{(state.plan.current ?? 0) + 1}/{state.plan.steps.length}</b>
        {step.title}
        <span class="ov-since">{sinceText(state.plan.since, now)}</span>
      {:else if state.plan && state.plan.steps.length > 0}
        <b class="ov-count">{doneSteps}/{state.plan.steps.length}</b> all steps done
      {:else if state.idle}
        <em>waiting for a task</em> <span class="ov-since">{sinceText(state.idle.since, now)}</span>
      {:else}
        <em>no plan yet</em>
      {/if}
    </span>
  </div>
  <div class="ov-line">
    <span class="ov-key">Doing</span>
    <span class="ov-val">
      {#if skill}
        <code class="ov-skill">{skill.main}</code>
        <span class="ov-since">{sinceText(skill.since, now)}</span>
        {#if skill.sub}<span class="ov-sub">{skill.sub}</span>{/if}
      {:else if state.goal && !state.ended}
        <em>thinking</em>
      {:else}
        <em>–</em>
      {/if}
    </span>
  </div>
  {#if reflexes.length > 0}
    <div class="ov-reflexes">
      {#each reflexes as r (r.name)}
        <span class="ov-reflex ov-{reflexKind(r.name)}" title={r.why ?? ""}>
          <b>{reflexLabel(r.name)}</b>
          {#if r.why}<span class="ov-why">{r.why}</span>{/if}
          <span class="ov-since">{sinceText(r.since, now)}</span>
        </span>
      {/each}
    </div>
  {/if}
  {#if state.deaths > 0}<span class="ov-deaths" title="deaths so far">☠ {state.deaths}</span>{/if}
</div>

<style>
  .ov-card { position: relative; box-sizing: border-box; display: flex; flex-direction: column; gap: 5px; padding: 9px 12px 10px; border-radius: 8px; background: rgba(14, 17, 21, 0.78); border: 1px solid rgba(255, 255, 255, 0.12); color: #eef2f6; font-family: "Segoe UI", Arial, sans-serif; font-size: 13px; line-height: 1.3; box-shadow: 0 4px 18px rgba(0, 0, 0, 0.35); }
  .ov-fluid { width: 100%; max-width: 460px; }
  .ov-line { display: grid; grid-template-columns: 46px minmax(0, 1fr); gap: 8px; align-items: baseline; }
  .ov-key { color: #8fa0b0; font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; }
  .ov-val { min-width: 0; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; }
  .ov-goal .ov-val { font-weight: 600; }
  .ov-val em { color: #8fa0b0; font-style: normal; }
  .ov-count { color: #7fd1a1; margin-right: 4px; font-variant-numeric: tabular-nums; }
  .ov-skill { font-family: Consolas, "Cascadia Mono", monospace; font-size: 12.5px; color: #ffd479; background: rgba(255, 212, 121, 0.1); padding: 0 4px; border-radius: 3px; }
  .ov-sub { display: block; color: #b6c2cd; font-size: 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .ov-since { color: #8fa0b0; font-size: 11px; margin-left: 4px; font-variant-numeric: tabular-nums; }
  .ov-reflexes { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 2px; }
  .ov-reflex { display: inline-flex; align-items: baseline; gap: 6px; max-width: 100%; padding: 3px 8px; border-radius: 5px; font-size: 12px; overflow: hidden; white-space: nowrap; }
  .ov-reflex .ov-why { color: rgba(255, 255, 255, 0.82); overflow: hidden; text-overflow: ellipsis; }
  .ov-reflex .ov-since { color: rgba(255, 255, 255, 0.7); }
  .ov-danger { background: rgba(200, 55, 55, 0.85); }
  .ov-need { background: rgba(48, 120, 190, 0.85); }
  .ov-chore { background: rgba(90, 130, 70, 0.85); }
  .ov-deaths { position: absolute; top: 8px; right: 10px; color: #e7a0a0; font-size: 11px; }
</style>
