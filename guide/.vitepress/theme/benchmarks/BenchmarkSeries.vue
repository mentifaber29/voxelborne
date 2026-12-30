<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, type PropType } from "vue";
import type { SeriesView } from "../../../../src/stats/benchmark";
import BenchmarkRate from "./BenchmarkRate.vue";
import { count, dollars, duration, effort, NONE, percent, plural, tokens, words } from "./format";

const props = defineProps({ series: { type: Object as PropType<SeriesView>, required: true }, folded: Boolean });
const s = props.series;
const c = s.conditions;

const conditions = computed(() => [
  ["Task", `“${c.goal}”`],
  ["Scenario", c.scenario],
  ["Model", `${c.model}${effort(c.effort)}${c.provider ? ` (${c.provider})` : ""}`],
  ["Perception", c.perception],
  ["Game", `Java Edition ${c.minecraft}, difficulty ${c.difficulty}`],
  ["Worlds", c.spawnCheck ? "random seeds, hard spawns refused" : "random seeds"],
  ["Limit of a run", [duration(c.limitMinutes), c.limitCalls === null ? null : `${count(c.limitCalls)} model calls`].filter((x) => x && x !== NONE).join(", ") || NONE],
  ["Personality", c.personality ? "on" : "off"],
  ["Code", s.code ?? "not stated"],
  ["Runs made", s.firstDay === s.lastDay ? s.firstDay : `${s.firstDay} to ${s.lastDay}`],
  ...s.stopRules.map((rule) => ["Stopped early on purpose", rule])
]);
const deaths = computed(() => s.deaths.reduce((n, d) => n + d.count, 0));
const cause = (run: SeriesView["runs"][number]): string => (run.deaths.length > 0 ? `: ${words(run.deaths[0].label)}` : "");
// The search for a fast run asks whether a run was home within its limit, not whether the agent can finish at all.
const fast = s.aim === "fast";

// A link to a run, or to anything else in a folded part, opens what it lies in.
const root = ref<HTMLElement>();
const reveal = (): void => {
  const at = location.hash.length > 1 ? document.getElementById(decodeURIComponent(location.hash.slice(1))) : null;
  if (!at || !root.value?.contains(at)) return;
  let closed = false;
  for (let d = at.closest("details"); d; d = d.parentElement?.closest("details") ?? null) {
    closed ||= !d.open;
    d.open = true;
  }
  if (closed) at.scrollIntoView({ block: "center" });
};
onMounted(() => {
  reveal();
  window.addEventListener("hashchange", reveal);
});
onBeforeUnmount(() => window.removeEventListener("hashchange", reveal));
const EVIDENCE: Record<string, string> = { video: "Video", recording: "Recording", trace: "Trace", world: "World", report: "Report" };
</script>

<template>
  <section ref="root" class="benchmark-series">
    <h3 :id="s.id" tabindex="-1">{{ s.title }} <a class="header-anchor" :href="`#${s.id}`" :aria-label="`Permalink to ${s.title}`">&#8203;</a></h3>
    <p v-if="s.note">{{ s.note }}</p>
    <p v-if="s.selection === 'selected'"><strong>Picked runs.</strong> They are not every run that was started, so there is no rate of success here.</p>

    <div class="benchmark-tiles">
      <div class="benchmark-tile benchmark-tile-wide">
        <span class="benchmark-tile-label">{{ fast ? `Finished within ${duration(c.limitMinutes)}` : s.rate ? "Success rate" : "Successes" }}</span>
        <BenchmarkRate :rate="s.rate" :successes="s.successes" :counted="s.counted" :stopped="s.stopped" />
      </div>
      <div v-if="fast" class="benchmark-tile"><span class="benchmark-tile-label">Fastest finish</span><span class="benchmark-tile-value">{{ duration(s.fastest?.minutes) }}</span></div>
      <div v-else class="benchmark-tile"><span class="benchmark-tile-label">Median time to success</span><span class="benchmark-tile-value">{{ duration(s.medianMinutes) }}</span></div>
      <div class="benchmark-tile"><span class="benchmark-tile-label">Median cost of a run</span><span class="benchmark-tile-value">{{ dollars(s.medianCost) }}</span></div>
      <div class="benchmark-tile"><span class="benchmark-tile-label">Cost per success</span><span class="benchmark-tile-value">{{ s.rate ? dollars(s.costPerSuccess) : NONE }}</span></div>
    </div>
    <p v-if="s.stopped > 0">
      {{ s.stopped }} of the {{ s.counted + s.stopped }} runs {{ s.stopped === 1 ? "was" : "were" }} stopped early on purpose, by the rule below. They are neither successes nor failures.
      <template v-if="s.rate">The rate is that of the {{ plural(s.counted, "run") }} played to {{ s.counted === 1 ? "its" : "their" }} end.<template v-if="s.successes > 0"> Had no stopped run got there, it would be {{ percent(s.successes / (s.counted + s.stopped)) }}.</template></template>
    </p>

    <component :is="folded ? 'details' : 'div'" :class="folded ? 'details custom-block' : undefined">
    <summary v-if="folded">Conditions, milestones, ends and every run</summary>
    <dl class="benchmark-conditions">
      <div v-for="[name, value] in conditions" :key="name + value"><dt>{{ name }}</dt><dd>{{ value }}</dd></div>
    </dl>

    <h4>How far the runs came</h4>
    <table>
      <thead><tr><th>Milestone</th><th>Runs that reached it</th><th>Median time to it</th><th>Fastest</th></tr></thead>
      <tbody>
        <tr v-for="row in s.funnel" :key="row.milestone">
          <td>{{ row.label }}</td>
          <td>
            <span class="benchmark-bar-cell">
              <span class="benchmark-bar" aria-hidden="true"><span :style="{ width: `${row.share * 100}%` }"></span></span>
              <span class="benchmark-number">{{ row.reached }} of {{ s.funnelRuns }}</span>
            </span>
          </td>
          <td class="benchmark-number">{{ duration(row.median) }}</td>
          <td class="benchmark-number">{{ duration(row.fastest) }}</td>
        </tr>
      </tbody>
    </table>
    <p v-if="s.funnelRuns < s.counted" class="benchmark-small">{{ plural(s.counted - s.funnelRuns, "counted run") }} left no trace, so what they reached is not known.</p>

    <h4>How the runs ended</h4>
    <table>
      <thead><tr><th>End</th><th>Runs</th><th>Counts in the rate</th></tr></thead>
      <tbody>
        <tr v-for="o in s.outcomes" :key="o.outcome"><td>{{ o.label }}</td><td class="benchmark-number">{{ o.runs }}</td><td>{{ o.counted ? "yes" : "no" }}</td></tr>
      </tbody>
    </table>
    <template v-if="deaths > 0">
      <h4>What the deaths came from</h4>
      <table>
        <thead><tr><th>Cause</th><th>Deaths</th><th>Share</th></tr></thead>
        <tbody>
          <tr v-for="d in s.deaths" :key="d.key"><td>{{ words(d.key) }}</td><td class="benchmark-number">{{ d.count }}</td><td class="benchmark-number">{{ percent(d.count / deaths) }}</td></tr>
        </tbody>
      </table>
    </template>

    <details class="details custom-block" :open="s.runs.length <= 12">
      <summary>{{ s.runs.length === 1 ? "The run" : `All ${s.runs.length} runs` }}</summary>
      <table>
        <thead><tr><th>Run</th><th>Day</th><th>World seed</th><th>End</th><th>Furthest milestone</th><th>Time</th><th>Model calls</th><th>Tokens</th><th>Cost</th><th>Evidence</th></tr></thead>
        <tbody>
          <tr v-for="r in s.runs" :id="`run-${r.id}`" :key="r.id">
            <td><a :href="`#run-${r.id}`"><code>{{ r.id }}</code></a></td>
            <td class="benchmark-number">{{ r.day }}</td>
            <td class="benchmark-number">{{ r.seed ?? NONE }}</td>
            <td>{{ r.outcomeLabel }}{{ r.outcome === "died" ? cause(r) : "" }}</td>
            <td>{{ r.milestones === null ? "not known" : (r.reached ?? "none") }}</td>
            <td class="benchmark-number">{{ duration(r.minutes) }}</td>
            <td class="benchmark-number">{{ count(r.calls) }}</td>
            <td class="benchmark-number">{{ tokens(r.tokens) }}</td>
            <td class="benchmark-number">{{ dollars(r.cost) }}</td>
            <td>
              <template v-for="(e, i) in r.evidence" :key="e.url">{{ i > 0 ? ", " : "" }}<a :href="e.url" target="_blank" rel="noreferrer">{{ EVIDENCE[e.kind] }}</a></template>
              <template v-if="r.evidence.length === 0">{{ NONE }}</template>
            </td>
          </tr>
        </tbody>
      </table>
    </details>
    </component>
  </section>
</template>
