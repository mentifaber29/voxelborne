<script lang="ts">
  import { brief, clock } from "./format";
  import type { TraceEventView } from "./types";

  let { records }: { records: TraceEventView[] } = $props();

  interface Line { seq: number; at: number; dir: "out" | "in" | "note"; who: string; text: string }

  /* What the agent writes and is told: its chat lines, the players' lines it
     heard, its messages to and from its sub-agents or parent, their reports,
     and how its tasks ended. Newest first. */
  const lines = $derived.by(() => {
    const out: Line[] = [];
    for (const r of records) {
      const d = r.data;
      const s = (v: unknown) => (typeof v === "string" ? v : v === undefined ? "" : brief(v, 600));
      switch (r.type) {
        case "talk_said":
          out.push({ seq: r.seq, at: r.at, dir: "out", who: `to ${s(d.to)}${d.whisper ? " (whisper)" : ""}`, text: s(d.text) });
          break;
        case "talk_heard":
          out.push({ seq: r.seq, at: r.at, dir: "in", who: `${s(d.from)}${d.owner ? " (owner)" : d.teammate ? " (teammate)" : ""}${d.whisper ? " whispers" : ""}`, text: s(d.text) });
          break;
        case "brain_news":
          out.push({ seq: r.seq, at: r.at, dir: "in", who: "news for its task", text: s(d.text) });
          break;
        case "spawn_report":
          out.push({ seq: r.seq, at: r.at, dir: "out", who: `report to ${s(d.to)}`, text: s(d.text) });
          break;
        case "brain_tool":
          if (d.tool === "message_agent" || d.tool === "say") {
            const a = (d.arguments ?? {}) as Record<string, unknown>;
            out.push({ seq: r.seq, at: r.at, dir: "out", who: `${d.tool} to ${s(a.agent ?? a.player ?? a.to)}`, text: s(a.text ?? a.message ?? a) });
          }
          if (d.tool === "finish") {
            const a = (d.arguments ?? {}) as Record<string, unknown>;
            out.push({ seq: r.seq, at: r.at, dir: "out", who: `finish (${a.success ? "success" : "no success"})`, text: s(a.summary) });
          }
          break;
        case "agent_task_end":
          out.push({ seq: r.seq, at: r.at, dir: "note", who: `task ended: ${s(d.outcome)}`, text: `${s(d.goal)}${d.summary ? ` — ${s(d.summary)}` : ""}` });
          break;
      }
    }
    return out.reverse().slice(0, 300);
  });
</script>

<ul class="list messages">
  {#each lines as line (line.seq)}
    <li class="message message-{line.dir}">
      <span class="call-time">{clock(line.at)}</span>
      <span class="message-who">{line.who}</span>
      <span class="message-text">{line.text}</span>
    </li>
  {:else}
    <li class="empty">nothing said or heard yet</li>
  {/each}
</ul>

<style>
  .messages { max-height: 64vh; gap: var(--space-1); }
  .message { display: grid; grid-template-columns: 64px 200px minmax(0, 1fr); gap: var(--space-3); padding: 7px var(--space-3); border-radius: var(--radius-md); background: var(--panel-2); align-items: baseline; font-size: var(--text-sm); }
  .call-time { color: var(--muted); font-size: var(--text-xs); font-variant-numeric: tabular-nums; }
  .message-who { color: var(--muted); font-size: var(--text-xs); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .message-out .message-who { color: var(--accent); }
  .message-in .message-who { color: var(--s-queued); }
  .message-note .message-who { color: var(--warn); }
  .message-text { white-space: pre-wrap; line-height: 1.4; word-break: break-word; }
</style>
