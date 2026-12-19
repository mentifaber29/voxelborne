<script lang="ts">
  /* One agent over the page's full width (ui2): its header with vitals and
     meters, Now (hotbar and activity) beside Task with its plan, the Queue,
     and the tabs of what it did: Model calls, Messages, Trace, Navigator,
     Inventory, Replay, and the process's Structures (a column of their own
     before ui2). The open tab is the address's last part (DETAIL_TABS). */
  import Badge from "../ui/Badge.svelte";
  import Card from "../ui/Card.svelte";
  import Icon from "../ui/Icon.svelte";
  import Tabs from "../ui/Tabs.svelte";
  import CallsTab from "./CallsTab.svelte";
  import EventsTab from "./EventsTab.svelte";
  import InventoryTab from "./InventoryTab.svelte";
  import MessagesTab from "./MessagesTab.svelte";
  import NavigatorTab from "./NavigatorTab.svelte";
  import OverlayCard from "./OverlayCard.svelte";
  import PlanCard from "./PlanCard.svelte";
  import QueueCard from "./QueueCard.svelte";
  import BoardCard from "./BoardCard.svelte";
  import ReplayTab from "./ReplayTab.svelte";
  import StructuresPanel from "./StructuresPanel.svelte";
  import { control, type DetailTab } from "./control.svelte";
  import { formatPos, usageLine } from "./format";
  import { stateColour, stateText } from "./status";

  const agent = $derived(control.selectedAgent);
  const records = $derived(control.recordsOf(control.selected));
  const decisions = $derived(control.decisionsOf(control.selected));
  const items = $derived(agent ? Object.values(agent.inventory).reduce((n, c) => n + c, 0) : 0);
  const kinds = $derived(agent ? Object.keys(agent.inventory).length : 0);

  const tabs = $derived<Array<{ id: DetailTab; label: string; count?: number }>>([
    { id: "calls", label: "Model calls" },
    { id: "messages", label: "Messages" },
    { id: "events", label: "Trace", count: records.length },
    { id: "navigator", label: "Navigator", count: decisions.length > 0 ? decisions.length : undefined },
    { id: "inventory", label: "Inventory", count: kinds },
    { id: "replay", label: "Replay" },
    { id: "structures", label: "Structures", count: control.structures.length },
  ]);

  function bar(value: number | null): string {
    return value === null ? "0%" : `${Math.max(0, Math.min(100, (value / 20) * 100))}%`;
  }
</script>

{#if !agent}
  <Card label="Agent">
    <p class="empty">Pick an agent on the left.</p>
  </Card>
{:else}
  <section class="agent-head" aria-label="{agent.name}: state and vitals">
    <div class="agent-title-row">
      <i class="agent-dot" style:background={stateColour(agent.state, agent.online)}></i>
      <h2 class="agent-title">{agent.name}</h2>
      <Badge>{stateText(agent.state, agent.online)}</Badge>
      {#if agent.role === "sub"}<Badge tone="info">sub-agent of {agent.parent}, depth {agent.depth}</Badge>{/if}
      {#if agent.traceFile}
        <a class="trace-link" href={control.traceUrl(agent.name)} target="_blank" rel="noopener" title={agent.traceFile}>
          trace file <Icon name="external" size={14} />
        </a>
      {/if}
    </div>
    {#if agent.role === "sub" && agent.spawnGoal}
      <p class="detail-line">Its part, from {agent.parent}: {agent.spawnGoal}</p>
    {/if}
    <div class="vitals">
      <dl class="facts vitals-facts">
        <dt>position</dt><dd>{formatPos(agent.position)}</dd>
        <dt>dimension</dt><dd>{agent.dimension ?? "–"}</dd>
        <dt>model</dt><dd>{agent.model ?? "–"}</dd>
        <dt>carrying</dt><dd>{items} items, {kinds} kinds</dd>
      </dl>
      <div class="meters">
        <div class="meter" title="health {agent.health ?? '–'}/20">
          <span>health</span><div class="meter-track"><div class="meter-fill meter-health" style:width={bar(agent.health)}></div></div><b>{agent.health === null ? "–" : Math.round(agent.health)}</b>
        </div>
        <div class="meter" title="food {agent.food ?? '–'}/20">
          <span>food</span><div class="meter-track"><div class="meter-fill meter-food" style:width={bar(agent.food)}></div></div><b>{agent.food ?? "–"}</b>
        </div>
        <p class="usage-line">{usageLine(agent.usage)}</p>
      </div>
    </div>
  </section>

  <div class="detail-pair">
    <OverlayCard {agent} />
    <PlanCard {agent} />
  </div>
  <!-- Keyed: a task half typed for one agent does not show up under the next. -->
  {#key agent.name}
    <QueueCard {agent} />
  {/key}
  <!-- ctl4: the team's board, for a process that runs a team (the same for each of its agents). -->
  {#if control.board}
    <BoardCard board={control.board} />
  {/if}

  <Card label="What {agent.name} did">
    <div class="tabs-row">
      <Tabs label="Parts of {agent.name}'s detail" items={tabs} bind:value={control.tab} />
      <span class="records-meta">{records.length} records here</span>
    </div>
    {#if control.tab === "calls"}
      <CallsTab {records} />
    {:else if control.tab === "messages"}
      <MessagesTab {records} />
    {:else if control.tab === "events"}
      <EventsTab {records} />
    {:else if control.tab === "navigator"}
      {#key agent.name}<NavigatorTab {decisions} />{/key}
    {:else if control.tab === "inventory"}
      <InventoryTab inventory={agent.inventory} />
    {:else if control.tab === "replay"}
      {#key agent.name}<ReplayTab {agent} />{/key}
    {:else}
      <StructuresPanel agent={agent.name} />
    {/if}
  </Card>
{/if}

<style>
  .agent-head {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    padding: var(--space-5);
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
  }
  .agent-title-row { display: flex; align-items: center; flex-wrap: wrap; gap: var(--space-3); }
  .agent-dot { width: 12px; height: 12px; border-radius: 50%; flex: 0 0 auto; }
  .agent-title { margin: 0; font-size: var(--text-2xl); font-weight: 600; line-height: 1.2; }
  .trace-link { margin-left: auto; display: inline-flex; align-items: center; gap: 4px; color: var(--accent); font-size: var(--text-sm); }
  .detail-line { margin: 0; color: var(--muted); font-size: var(--text-sm); }
  .vitals { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 320px), 1fr)); gap: var(--space-4) var(--space-8); }
  .vitals-facts { grid-template-columns: max-content minmax(0, 1fr); font-size: var(--text-md); }
  .vitals-facts dd { text-align: left; overflow-wrap: anywhere; }
  .meters { display: flex; flex-direction: column; gap: var(--space-2); }
  .meter { display: grid; grid-template-columns: 56px 1fr 30px; align-items: center; gap: var(--space-2); color: var(--muted); font-size: var(--text-sm); }
  .meter b { color: var(--text); font-weight: 600; text-align: right; font-variant-numeric: tabular-nums; }
  .meter-track { height: 10px; border-radius: 5px; background: var(--panel-2); border: 1px solid var(--line); overflow: hidden; }
  .meter-fill { height: 100%; }
  .meter-health { background: var(--danger); }
  .meter-food { background: var(--warn); }
  .usage-line { margin: 2px 0 0; color: var(--muted); font-size: var(--text-sm); font-variant-numeric: tabular-nums; }
  /* Now and Task side by side when the page is wide enough for both. */
  .detail-pair { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 520px), 1fr)); gap: var(--space-4); align-items: start; }
  .tabs-row { display: flex; align-items: center; flex-wrap: wrap; gap: var(--space-3); }
  .records-meta { margin-left: auto; color: var(--muted); font-size: var(--text-sm); font-variant-numeric: tabular-nums; }
</style>
