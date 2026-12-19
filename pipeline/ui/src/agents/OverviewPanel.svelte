<script lang="ts">
  /* Every process at once, by server: who works on what, how long since its
     last record, what it spent. A process opens in Agents
     (`#/agents/<process>`): each is a link, so it can also open in a tab of
     its own. ui2: a card a server, shown by the Overview page and by Agents
     while no process is chosen. */
  import { formatRoute } from "../../../../src/control/route";
  import Badge from "../ui/Badge.svelte";
  import Card from "../ui/Card.svelte";
  import EmptyState from "../ui/EmptyState.svelte";
  import { control } from "./control.svelte";
  import { ago, formatDollars, formatPos, formatTokens } from "./format";
  import { byServer, kindText } from "./processes";
  import { stateColour, stateText } from "./status";
  import type { PeerView, UsageView } from "./types";

  const groups = $derived(byServer(control.peers));

  const tokens = (u: UsageView | undefined) => (u ? u.inputTokens + u.outputTokens : 0);
  const groupUsage = (processes: PeerView[]) =>
    processes.reduce((s, p) => ({ tokens: s.tokens + tokens(p.summary?.usage), dollars: s.dollars + (p.summary?.usage.dollars ?? 0) }), { tokens: 0, dollars: 0 });
  const open = (id: string) => formatRoute({ page: "agents", path: [id] });
</script>

<div class="overview" aria-label="All processes by server">
  {#each groups as group (group.key)}
    {@const used = groupUsage(group.processes)}
    <Card title={group.label}>
      {#snippet actions()}
        <span class="group-meta">{group.processes.length} process{group.processes.length === 1 ? "" : "es"} · {formatTokens(used.tokens)} tok · {formatDollars(used.dollars)}</span>
      {/snippet}
      <ul class="processes">
        {#each group.processes as p (p.entry.id)}
          {@const s = p.summary}
          <li>
            <a class="process" class:is-active={control.target === p.entry.id} href={open(p.entry.id)} aria-label="Show {p.entry.label} on {group.label} in Agents">
              <div class="process-head">
                <span class="process-name">{p.entry.label}</span>
                <Badge>{kindText(p)}</Badge>
                {#if p.self}<Badge tone="ok">this page</Badge>{/if}
                {#if !p.answering}<Badge tone="warn" title={p.problem ?? ""}>busy</Badge>{/if}
                {#if s?.readOnly}<Badge>read-only</Badge>{/if}
              </div>
              <p class="process-meta">
                pid {p.entry.pid} · started {ago(p.entry.startedAt, control.tick)} · last record {s?.lastActivity ? ago(s.lastActivity, control.tick) : "none yet"}
                · {s?.usage.llmCalls ?? 0} calls · {formatTokens(tokens(s?.usage))} tok · {formatDollars(s?.usage.dollars)}{s?.usage.unpricedTokens ? ` + ${formatTokens(s.usage.unpricedTokens)} tok without a price` : ""}
              </p>
              {#if s && s.agents.length > 0}
                <ul class="agents">
                  {#each s.agents as a (a.name)}
                    <li style:padding-left="{a.depth * 20}px">
                      <i class="dot" style:background={stateColour(a.state, a.online)}></i>
                      <span class="agent-name">{a.name}</span>
                      <span class="agent-state">{stateText(a.state, a.online)}</span>
                      <span class="agent-task" title="{a.task ?? 'no task'}{a.step ? ` · ${a.step}` : ''}">{a.task ?? "no task"}{a.step ? ` · ${a.step}` : ""}</span>
                      <span class="agent-figures">{formatPos(a.position)}{a.dimension && a.dimension !== "overworld" ? ` ${a.dimension}` : ""} · {formatTokens(tokens(a.usage))} tok</span>
                    </li>
                  {/each}
                </ul>
              {:else}
                <p class="process-note">No agent yet.</p>
              {/if}
            </a>
          </li>
        {/each}
      </ul>
    </Card>
  {:else}
    <EmptyState icon="agents" title="No agent runs">
      <p>
        Every <code>npm run agent</code> and every eval run puts itself here while it runs. Launch on the
        <a href="#/control/launch">Control</a> page starts agents, also beside ones that play already.
      </p>
    </EmptyState>
  {/each}
  {#if control.peers?.registry}
    <p class="overview-foot">Registry: <code>{control.peers.registry}</code>. A process is listed from its start to its end; a killed one leaves at the next look.</p>
  {/if}
</div>

<style>
  .overview { display: flex; flex-direction: column; gap: var(--space-4); min-width: 0; }
  .group-meta { color: var(--muted); font-size: var(--text-sm); font-variant-numeric: tabular-nums; }
  .processes { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: var(--space-3); }
  .process {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    padding: var(--space-4);
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    background: var(--panel-2);
    color: var(--text);
    text-decoration: none;
    transition: border-color 90ms ease, background-color 90ms ease;
  }
  .process:hover { border-color: var(--line-strong); background: var(--panel-3); }
  .process.is-active { border-color: var(--accent-line); }
  .process-head { display: flex; align-items: center; gap: var(--space-2); flex-wrap: wrap; }
  .process-name { font-size: var(--text-lg); font-weight: 600; margin-right: var(--space-1); }
  .process-meta, .process-note { margin: 0; color: var(--muted); font-size: var(--text-sm); line-height: 1.5; }
  .agents { list-style: none; margin: var(--space-1) 0 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
  .agents li {
    display: grid;
    grid-template-columns: 10px minmax(90px, auto) minmax(70px, auto) minmax(0, 1fr) auto;
    align-items: center;
    gap: var(--space-3);
    font-size: var(--text-sm);
  }
  .dot { width: 10px; height: 10px; border-radius: 50%; }
  .agent-name { font-weight: 600; }
  .agent-state { color: var(--muted); }
  .agent-task { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .agent-figures { color: var(--muted); font-variant-numeric: tabular-nums; white-space: nowrap; }
  .overview-foot { margin: 0 2px; color: var(--muted); font-size: var(--text-sm); }
  .overview code { font-size: var(--text-xs); }
</style>
