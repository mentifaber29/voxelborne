<script lang="ts">
  /* The team's board (ctl4): the tasks given to the team rather than to one
     agent, each with its state and who holds it, what waits for a free agent,
     and what each agent last said of itself. Kept up to date by the control
     service's own "board" event, as the other views are by theirs. A task is
     added and cancelled as `npm run agent -- --add "..." --team` and
     `--cancel b<n>` do, through the same service and checks as the Queue's. */
  import Card from "../ui/Card.svelte";
  import { ask } from "../ui/confirm.svelte";
  import { control } from "./control.svelte";
  import { since } from "./format";
  import type { BoardTaskView, BoardView } from "./types";

  let { board }: { board: BoardView } = $props();

  /* The owner's own text, never reseeded from an update. */
  let goal = $state("");
  let busy = $state(false);

  const writable = $derived(!control.process?.readOnly);
  const isOpen = (t: BoardTaskView) => t.state === "open" || t.state === "claimed";
  const waiting = $derived(board.tasks.filter((t) => t.state === "open").length);
  const held = $derived(board.tasks.filter((t) => t.state === "claimed").length);
  /* A claim not renewed within claimStaleMs is free for another agent (its agent stopped): as the board said when it was read. */
  const stale = (t: BoardTaskView): boolean => t.state === "claimed" && !t.fresh;

  function stateText(t: BoardTaskView): string {
    if (t.state === "claimed") return stale(t) ? `held by ${t.claimedBy} (not renewed: free to take)` : `held by ${t.claimedBy}`;
    if (t.state === "open") return t.tried.length > 0 ? `waiting again (tried by ${t.tried.join(", ")})` : "waiting";
    return `${t.state.replace("_", " ")}${t.claimedBy ? ` by ${t.claimedBy}` : ""}`;
  }

  async function add(event: SubmitEvent) {
    event.preventDefault();
    if (!goal.trim()) return;
    busy = true;
    if (await control.addToBoard(goal.trim())) goal = "";
    busy = false;
  }

  async function cancel(task: BoardTaskView) {
    const yes = await ask({
      title: `Take ${task.id} off the team's board?`,
      body: `"${task.goal}"${task.state === "claimed" ? ` is held by ${task.claimedBy}: it stops it when it next looks, and the parts it shared close too.` : " leaves the board; no agent takes it."}`,
      confirm: "Cancel the task",
      cancel: "Keep it",
      danger: true,
    });
    if (yes) void control.cancelOnBoard(task);
  }
</script>

<Card title="Team board" note="The team: {board.team.join(', ')}">
  {#snippet actions()}
    <span class="board-meta">{waiting} waiting · {held} held</span>
  {/snippet}
  <ul class="list board-list">
    {#each board.tasks as task (task.id)}
      <li class="item board-row" class:is-ended={!isOpen(task)}>
        <span class="board-id">{task.id}</span>
        <span class="board-state" class:is-open={task.state === "open"} class:is-held={task.state === "claimed" && !stale(task)}>{stateText(task)}</span>
        <div class="board-text">
          <div class="board-goal" title={task.goal}>{task.goal}</div>
          <div class="item-sub">
            from {task.postedBy}{task.for !== task.postedBy ? ` for ${task.for}` : ""}{task.parent ? ` · a part of ${task.parent}` : ""} · {since(task.postedAt, control.tick)}{task.summary ? ` · ${task.summary}` : task.outcome && !isOpen(task) ? ` · ${task.outcome}` : ""}
          </div>
        </div>
        {#if writable && isOpen(task)}
          <button class="ghost danger board-cancel" type="button" onclick={() => cancel(task)}>Cancel</button>
        {/if}
      </li>
    {:else}
      <li class="empty">nothing on the board</li>
    {/each}
  </ul>
  {#if board.moreOpen > 0}<p class="item-sub board-hint">{board.moreOpen} more open tasks are not shown.</p>{/if}
  {#if board.members.length > 0}
    <ul class="board-members">
      {#each board.members as m (m.name)}
        <li><b>{m.name}</b> <span class="item-sub">{m.doing ?? "—"}{m.dimension ? ` · ${m.dimension}` : ""} · said {since(m.seenAt, control.tick)}</span></li>
      {/each}
    </ul>
  {/if}
  {#if writable}
    <form class="board-add" onsubmit={add}>
      <input placeholder="A task for the team, e.g. Gather 64 oak logs." bind:value={goal} maxlength="2000" />
      <button class="primary" type="submit" disabled={busy || !goal.trim()}>Post</button>
    </form>
    <p class="item-sub board-hint">As <code>npm run agent -- --add "…" --team</code>: the first agent that is free takes it.</p>
  {/if}
</Card>

<style>
  .board-meta { color: var(--muted); font-size: var(--text-sm); }
  .board-list { max-height: 34vh; }
  .board-row { align-items: center; cursor: default; }
  .board-row.is-ended { opacity: 0.7; }
  .board-id { font-family: var(--font-mono); font-size: var(--text-xs); color: var(--muted); width: 36px; flex: 0 0 auto; }
  .board-state { font-size: var(--text-xs); font-weight: 600; color: var(--muted); width: 150px; flex: 0 0 auto; }
  .board-state.is-open { color: var(--accent); }
  .board-state.is-held { color: var(--info); }
  .board-text { min-width: 0; flex: 1 1 auto; }
  .board-goal { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .board-cancel { min-height: var(--control-h-sm); font-size: var(--text-sm); }
  .board-members { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: var(--space-1); font-size: var(--text-sm); }
  .board-add { display: flex; gap: var(--space-3); align-items: center; }
  .board-add input { flex: 1 1 auto; }
  .board-add button { min-width: 88px; }
  .board-hint { margin: 0; }
  .board-hint code { background: var(--panel-2); padding: 0 4px; border-radius: 3px; }
</style>
