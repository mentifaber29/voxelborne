<script lang="ts">
  import { clock, formatTokens, pretty } from "./format";
  import type { TraceEventView } from "./types";

  let { records }: { records: TraceEventView[] } = $props();

  /* Shown at most; older calls are in the trace file. */
  const SHOWN = 200;

  interface Usage { inputTokens?: number; cachedInputTokens?: number; outputTokens?: number }
  interface Call {
    seq: number;
    at: number;
    kind: string;
    label: string;
    ms: number | null;
    usage: Usage;
    text: string | null;
    notes: string[];
    tools: Array<{ name: string; args: unknown; result: unknown; ms: number | null }>;
    model: string | null;
  }

  /* Every model call of the agent: its loop's turns (with the tools each one
     called, paired by call id), its chat turns, the planning step's calls and
     the director's. Newest first. */
  const calls = $derived.by(() => {
    const tools = new Map<string, TraceEventView>();
    for (const r of records) if (r.type === "brain_tool" && typeof r.data.callId === "string") tools.set(r.data.callId, r);
    const out: Call[] = [];
    for (const r of records) {
      const d = r.data;
      const usage = (d.usage ?? {}) as Usage;
      if (r.type === "brain_llm") {
        const asked = Array.isArray(d.calls) ? (d.calls as Array<{ name: string; callId: string }>) : [];
        out.push({
          seq: r.seq,
          at: r.at,
          kind: "loop",
          label: `turn ${d.turn}${d.purpose ? ` (${d.purpose})` : ""}`,
          ms: typeof d.ms === "number" ? d.ms : null,
          usage,
          text: typeof d.text === "string" ? d.text : null,
          notes: Array.isArray(d.notes) ? (d.notes as string[]) : [],
          tools: asked.map((c) => {
            const t = tools.get(c.callId);
            return { name: c.name, args: t?.data.arguments, result: t?.data.result, ms: typeof t?.data.ms === "number" ? t.data.ms : null };
          }),
          model: null,
        });
      } else if (r.type === "talk_turn") {
        out.push({ seq: r.seq, at: r.at, kind: "chat", label: `chat with ${d.player}${d.owner ? " (owner)" : ""}`, ms: typeof d.ms === "number" ? d.ms : null, usage, text: typeof d.message === "string" ? d.message : null, notes: [], tools: Array.isArray(d.calls) ? (d.calls as Array<{ name: string; arguments: unknown }>).map((c) => ({ name: c.name, args: c.arguments, result: undefined, ms: null })) : [], model: null });
      } else if (r.type === "spawn_plan") {
        out.push({ seq: r.seq, at: r.at, kind: "planner", label: `planning step (${d.purpose ?? "split"})`, ms: typeof d.ms === "number" ? d.ms : null, usage, text: d.plan ? pretty(d.plan) : typeof d.error === "string" ? `error: ${d.error}` : null, notes: [], tools: [], model: typeof d.model === "string" ? d.model : null });
      } else if (r.type === "director_llm") {
        out.push({ seq: r.seq, at: r.at, kind: "director", label: `director turn ${d.turn}`, ms: typeof d.ms === "number" ? d.ms : null, usage, text: typeof d.text === "string" ? d.text : null, notes: [], tools: [], model: null });
      }
    }
    return out.reverse().slice(0, SHOWN);
  });

  const cachedShare = (u: Usage) => (u.inputTokens ? ` (${Math.round(((u.cachedInputTokens ?? 0) / u.inputTokens) * 100)}% cached)` : "");
</script>

<ul class="list calls">
  {#each calls as c (c.seq)}
    <li class="call">
      <details>
        <summary>
          <span class="call-time">{clock(c.at)}</span>
          <span class="call-kind call-{c.kind}">{c.kind}</span>
          <span class="call-label">{c.label}</span>
          <span class="call-tools">{c.tools.map((t) => t.name).join(", ") || (c.text ? "text" : "")}</span>
          <span class="item-meta">{formatTokens(c.usage.inputTokens)} in{cachedShare(c.usage)} · {formatTokens(c.usage.outputTokens)} out{c.ms !== null ? ` · ${(c.ms / 1000).toFixed(1)} s` : ""}</span>
        </summary>
        <div class="call-body">
          {#if c.model}<p class="item-sub">model {c.model}</p>{/if}
          {#each c.notes as note, i (i)}<p class="call-note">{note}</p>{/each}
          {#if c.text}<pre class="program-pre">{c.text}</pre>{/if}
          {#each c.tools as t, i (i)}
            <div class="call-tool">
              <div class="call-tool-head">{t.name}{t.ms !== null ? ` · ${(t.ms / 1000).toFixed(1)} s` : ""}</div>
              {#if t.args !== undefined}<pre class="program-pre">{pretty(t.args)}</pre>{/if}
              {#if t.result !== undefined}<pre class="program-pre call-result">{pretty(t.result)}</pre>{/if}
            </div>
          {/each}
        </div>
      </details>
    </li>
  {:else}
    <li class="empty">no model call yet</li>
  {/each}
</ul>

<style>
  .calls { max-height: 64vh; gap: var(--space-1); }
  .call { background: var(--panel-2); border-radius: var(--radius-md); padding: 7px var(--space-3); font-size: var(--text-sm); }
  .call summary { display: flex; align-items: baseline; gap: var(--space-3); cursor: pointer; list-style: none; }
  .call summary::-webkit-details-marker { display: none; }
  .call-time { color: var(--muted); font-size: var(--text-xs); font-variant-numeric: tabular-nums; }
  .call-kind { font-size: var(--text-xs); text-transform: uppercase; letter-spacing: 0.04em; border: 1px solid var(--line-strong); border-radius: var(--radius-pill); padding: 0 8px; color: var(--muted); }
  .call-chat { color: var(--s-queued); border-color: var(--s-queued); }
  .call-planner { color: var(--warn); border-color: var(--warn); }
  .call-label { white-space: nowrap; }
  .call-tools { color: var(--accent); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
  .call-body { padding: var(--space-2) 0 var(--space-1); display: flex; flex-direction: column; gap: var(--space-2); }
  .call-note { margin: 0; color: var(--muted); font-style: italic; white-space: pre-wrap; }
  .call-tool-head { color: var(--accent); font-size: var(--text-xs); }
  .call-result { color: var(--muted); }
</style>
