<script lang="ts">
  import { activate } from "../lib/clickable";
  import { buildCacheSuffix } from "../lib/format";
  import type { Build } from "../lib/types";

  let { build, plotKey, onopen }: {
    build: Build;
    plotKey: string;
    onopen: (build: Build) => void;
  } = $props();

  const dot = $derived(
    build.stage === "applied"
      ? "var(--s-applied)"
      : build.stage === "failed"
        ? "var(--s-failed)"
        : build.stage === "undone"
          ? "var(--s-undone)"
          : "var(--s-generating)",
  );

  const meta = $derived(
    build.tokens.total
      ? `${build.tokens.total} tok${buildCacheSuffix(build.tokens)}`
      : build.hasResult
        ? "free"
        : "",
  );
</script>

<li
  class="item"
  title={build.detail || ""}
  role="option"
  aria-selected="false"
  tabindex="0"
  onclick={() => onopen(build)}
  onkeydown={activate(() => onopen(build))}
>
  <i class="item-dot" style:background={dot}></i>
  <span class="item-name">{plotKey}</span>
  <span class="item-sub">{build.stage}</span>
  <span class="item-meta">{meta}</span>
  <!-- Which of a plot's several attempts is the one actually in the ground. -->
  {#if build.standing}
    <span class="item-sub" style:color="var(--s-applied)">· in world</span>
  {/if}
</li>
