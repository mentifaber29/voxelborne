<script lang="ts">
  import Card from "../ui/Card.svelte";
  import { control } from "./control.svelte";
  import { since } from "./format";
  import type { AgentView } from "./types";

  let { agent }: { agent: AgentView } = $props();

  const mark = (status: string, i: number, current: number | null): string =>
    status === "done" ? "✓" : i === current ? "▶" : status === "failed" ? "✗" : "·";
</script>

<Card title="Task" note={agent.task ? `${agent.task.priority} · by ${agent.task.addedBy} · started ${since(agent.task.startedAt ?? agent.task.addedAt, control.tick)}${agent.task.board ? ` · board ${agent.task.board}` : ""}` : undefined}>
  {#if !agent.task}
    <p class="empty">{agent.state === "idle" ? "Waiting for a task (no model calls while it waits)." : agent.state === "order" ? "Carrying out an order from a player." : "No task now."}</p>
  {:else}
    <p class="task-goal">{agent.task.goal}</p>
    {#if agent.plan}
      <ol class="plan">
        {#each agent.plan.steps as step, i (i)}
          <li class="plan-step" class:is-current={i === agent.plan.current && step.status !== "done"} class:is-done={step.status === "done"}>
            <span class="plan-mark">{mark(step.status, i, agent.plan.current)}</span>
            <div class="plan-text">
              <div>{step.title}</div>
              {#if step.doneWhen}<div class="item-sub plan-cond" title={step.doneWhen}>done when {step.doneWhen}</div>{/if}
              {#if step.lastCheck}<div class="item-sub">check: {step.lastCheck}{step.verified ? " (held)" : ""}</div>{/if}
              {#if step.note}<div class="item-sub">note: {step.note}</div>{/if}
              {#if step.programs}<div class="item-sub">{step.programs} programs, {step.failedPrograms} failed</div>{/if}
            </div>
          </li>
        {:else}
          <li class="empty">no steps yet</li>
        {/each}
      </ol>
      {#if agent.plan.criterion}<p class="item-sub">The end it named: {agent.plan.criterion}</p>{/if}
      {#if agent.plan.summary}
        <details class="plan-summary"><summary>its last summary (at a compaction)</summary><p>{agent.plan.summary}</p></details>
      {/if}
    {:else}
      <p class="empty">no plan yet</p>
    {/if}
  {/if}
</Card>

<style>
  .task-goal { margin: 0; font-size: var(--text-lg); font-weight: 600; line-height: 1.4; }
  .plan { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: var(--space-1); }
  .plan-step { display: flex; gap: var(--space-3); padding: 6px var(--space-3); border-radius: var(--radius-md); border: 1px solid transparent; }
  .plan-step.is-current { border-color: var(--accent); background: var(--selected-bg); }
  .plan-step.is-done { color: var(--muted); }
  .plan-mark { width: 16px; flex: 0 0 auto; text-align: center; color: var(--accent); }
  .plan-text { min-width: 0; display: flex; flex-direction: column; gap: 1px; }
  .plan-cond { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 100%; }
  .plan-summary { color: var(--muted); font-size: var(--text-sm); }
  .plan-summary summary { cursor: pointer; }
  .plan-summary p { white-space: pre-wrap; line-height: 1.45; }
</style>
