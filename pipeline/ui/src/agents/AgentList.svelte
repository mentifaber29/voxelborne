<script lang="ts">
  import { activate } from "../lib/clickable";
  import Card from "../ui/Card.svelte";
  import { control } from "./control.svelte";
  import { formatDollars, formatTokens } from "./format";
  import { stateColour, stateText } from "./status";
  import type { AgentView } from "./types";

  /* Roots first, each followed by its sub-agents and theirs: the hive as a
     tree, which is how the parent talks to them. */
  const ordered = $derived.by(() => {
    const children = new Map<string, AgentView[]>();
    const roots: AgentView[] = [];
    for (const a of control.agents) {
      if (a.role === "root" || !a.parent) roots.push(a);
      else children.set(a.parent, [...(children.get(a.parent) ?? []), a]);
    }
    const out: AgentView[] = [];
    const walk = (a: AgentView) => {
      out.push(a);
      for (const c of children.get(a.name) ?? []) walk(c);
    };
    roots.forEach(walk);
    for (const a of control.agents) if (!out.includes(a)) out.push(a);
    return out;
  });

  const total = $derived(
    control.agents.reduce(
      (s, a) => ({ calls: s.calls + a.usage.llmCalls, tokens: s.tokens + a.usage.inputTokens + a.usage.outputTokens, dollars: s.dollars + (a.usage.dollars ?? 0) }),
      { calls: 0, tokens: 0, dollars: 0 },
    ),
  );
</script>

<Card title="Agents">
  {#snippet actions()}
    <span class="list-meta">{control.agents.length} · {formatTokens(total.tokens)} tok · {formatDollars(total.dollars)}</span>
  {/snippet}
  <ul class="list agent-list" role="listbox" aria-label="Agents">
    {#each ordered as agent (agent.name)}
      <li
        class="item agent-row"
        class:is-active={control.selected === agent.name}
        style:margin-left="{agent.depth * 16}px"
        role="option"
        aria-selected={control.selected === agent.name}
        tabindex="0"
        onclick={() => (control.selected = agent.name)}
        onkeydown={activate(() => (control.selected = agent.name))}
      >
        <i class="item-dot" style:background={stateColour(agent.state, agent.online)} title={stateText(agent.state, agent.online)}></i>
        <div class="agent-row-text">
          <div class="agent-row-head">
            <span class="item-name">{agent.name}</span>
            <span class="item-sub">{stateText(agent.state, agent.online)}</span>
            <span class="item-meta">{agent.health !== null ? `♥ ${Math.round(agent.health)}` : ""}</span>
          </div>
          <div class="item-sub agent-row-task">
            {#if agent.task}
              {agent.task.goal}
              {#if agent.plan && agent.plan.current !== null}
                · step {agent.plan.current + 1}/{agent.plan.steps.length}
              {/if}
            {:else if agent.role === "sub" && agent.spawnGoal}
              for {agent.parent}: {agent.spawnGoal}
            {:else}
              no task
            {/if}
          </div>
          <div class="item-sub agent-row-usage">{agent.usage.llmCalls} calls · {formatTokens(agent.usage.inputTokens + agent.usage.outputTokens)} tok · {formatDollars(agent.usage.dollars)}</div>
        </div>
      </li>
    {:else}
      <li class="empty">no agent in this process{control.process?.server ? "" : " (npm run agent starts them)"}</li>
    {/each}
  </ul>
</Card>

<style>
  .list-meta { color: var(--muted); font-size: var(--text-sm); font-variant-numeric: tabular-nums; }
  .agent-list { max-height: 56vh; gap: 6px; }
  .agent-row { align-items: flex-start; padding: var(--space-3); }
  .agent-row .item-dot { width: 10px; height: 10px; margin-top: 6px; }
  .agent-row-text { min-width: 0; flex: 1 1 auto; display: flex; flex-direction: column; gap: 2px; }
  .agent-row-head { display: flex; align-items: baseline; gap: var(--space-2); }
  .agent-row-head .item-name { font-size: var(--text-md); }
  .agent-row-task { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: var(--text-sm); color: var(--text); }
  .agent-row-usage { font-variant-numeric: tabular-nums; }
</style>
