<script lang="ts">
  import Card from "../ui/Card.svelte";
  import { ask } from "../ui/confirm.svelte";
  import { control } from "./control.svelte";
  import { since } from "./format";
  import type { AgentView, TaskView } from "./types";

  let { agent }: { agent: AgentView } = $props();

  /* The form is the owner's own text, never reseeded from an update: a task
     being typed survives every event the agent sends meanwhile. */
  let goal = $state("");
  let urgent = $state(false);
  let busy = $state(false);

  const open = (t: TaskView) => ["waiting", "running", "set_aside", "stopped"].includes(t.state);
  const writable = $derived(agent.role === "root" && !control.process?.readOnly);

  async function add(event: SubmitEvent) {
    event.preventDefault();
    if (!goal.trim()) return;
    busy = true;
    if (await control.addTask(agent.name, goal.trim(), urgent)) {
      goal = "";
      urgent = false;
    }
    busy = false;
  }

  async function cancel(task: TaskView) {
    const yes = await ask({
      title: `Cancel this task for ${agent.name}?`,
      body: `"${task.goal}"${task.state === "running" ? " is running: it stops within half a second and its plan closes as cancelled." : " leaves the queue."}`,
      confirm: "Cancel the task",
      cancel: "Keep it",
      danger: true,
    });
    if (yes) void control.cancelTask(agent.name, task);
  }
</script>

<Card title="Queue">
  {#snippet actions()}
    <span class="queue-meta">{agent.queue.filter(open).length} open</span>
  {/snippet}
  <ul class="list queue-list">
    {#each [...agent.queue].reverse() as task (task.id)}
      <li class="item queue-row" class:is-active={task.id === agent.task?.id}>
        <span class="queue-state" class:is-open={open(task)}>{task.state.replace("_", " ")}</span>
        <div class="queue-text">
          <div class="queue-goal">{task.goal}</div>
          <div class="item-sub">{task.priority} · by {task.addedBy} · added {since(task.addedAt, control.tick)}{task.outcome ? ` · ${task.outcome}` : ""}</div>
        </div>
        {#if writable && open(task)}
          <button class="ghost danger queue-cancel" type="button" onclick={() => cancel(task)}>Cancel</button>
        {/if}
      </li>
    {:else}
      <li class="empty">empty</li>
    {/each}
  </ul>
  {#if writable}
    <form class="queue-add" onsubmit={add}>
      <input placeholder="A task for {agent.name}, e.g. Craft a stone pickaxe." bind:value={goal} maxlength="2000" />
      <label class="queue-urgent"><input type="checkbox" bind:checked={urgent} /> urgent</label>
      <button class="primary" type="submit" disabled={busy || !goal.trim()}>Add</button>
    </form>
    <p class="item-sub queue-hint">As <code>npm run agent -- --add</code>: urgent goes first and sets a normal task aside; nothing is abandoned.</p>
  {:else if agent.role === "sub"}
    <p class="item-sub queue-hint">A sub-agent's task comes from its parent; it is closed by its parent too.</p>
  {/if}
</Card>

<style>
  .queue-meta { color: var(--muted); font-size: var(--text-sm); }
  .queue-list { max-height: 30vh; }
  .queue-row { align-items: center; cursor: default; }
  .queue-state { font-size: var(--text-xs); font-weight: 600; text-transform: uppercase; letter-spacing: 0.04em; color: var(--muted); width: 82px; flex: 0 0 auto; }
  .queue-state.is-open { color: var(--accent); }
  .queue-text { min-width: 0; flex: 1 1 auto; }
  .queue-goal { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .queue-cancel { min-height: var(--control-h-sm); font-size: var(--text-sm); }
  .queue-add { display: flex; gap: var(--space-3); align-items: center; }
  .queue-add input:not([type="checkbox"]) { flex: 1 1 auto; }
  .queue-urgent { display: flex; align-items: center; gap: 6px; color: var(--muted); white-space: nowrap; cursor: pointer; }
  .queue-urgent input { width: 16px; height: 16px; margin: 0; }
  .queue-add button { min-width: 88px; }
  .queue-hint { margin: 0; }
  .queue-hint code { background: var(--panel-2); padding: 0 4px; border-radius: 3px; }
</style>
