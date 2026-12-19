<script lang="ts">
  import { control } from "./control.svelte";
  import { formatDollars, formatTokens } from "./format";

  /* The owner's budget in the top bar: spent of the limit since the last
     reset, over every agent process; red once it stops the model calls. */
  const view = $derived.by(() => {
    const b = control.budget;
    if (!b) return null;
    const parts: string[] = [];
    let share = 0;
    if (b.limits.maxTokens !== null) {
      parts.push(`${formatTokens(b.spent.tokens)} / ${formatTokens(b.limits.maxTokens)} tok`);
      share = Math.max(share, b.spent.tokens / b.limits.maxTokens);
    }
    if (b.limits.maxDollars !== null) {
      parts.push(`${formatDollars(b.spent.dollars)} / ${formatDollars(b.limits.maxDollars)}`);
      share = Math.max(share, b.spent.dollars / b.limits.maxDollars);
    }
    if (parts.length === 0) parts.push(`${formatTokens(b.spent.tokens)} tok · ${formatDollars(b.spent.dollars)}, no limit`);
    const cls = b.exhausted ? "badge-bad" : share >= 0.8 ? "badge-warn" : "badge-ok";
    // 6v: the eval runs are in the ledger, never in the limit's figure.
    // (A process of before 6v sends none.)
    const evals = b.eval?.calls > 0 ? `; eval runs ${formatTokens(b.eval.tokens)} tok, ${formatDollars(b.eval.dollars)} besides, not limited` : "";
    const title = b.exhausted ?? `since ${b.spent.since.slice(0, 16).replace("T", " ")} UTC, over every agent process and the pipeline; this process ${formatTokens(b.process.tokens)} tok, ${formatDollars(b.process.dollars)}${evals}`;
    return { text: `budget: ${parts.join(" · ")}`, cls, title };
  });
</script>

{#if view}
  <span class="badge {view.cls}" title={view.title}>{view.text}</span>
{/if}
