/* What Launch and a preset's start say about a run (stage 5): which options
   belong to its kind, the request the form sends (its kind's keys only), and
   the question asked before anything starts. Launch and Presets ask the same. */
import type { Question } from "../ui/confirm.svelte";
import type { EvalScenarioView, OptionSpec, RunDescription, RunKind, RunOptionsView, RunPreview } from "./types";

export const KIND_NAMES: Record<RunKind, string> = { agent: "Agent or team", eval: "Eval", arena: "Arena" };

/** Whether an option belongs to a kind of run (the description's `kinds`; none: every kind). */
export const ofKind = (spec: OptionSpec, kind: RunKind): boolean => !spec.kinds || spec.kinds.includes(kind);

/** fw3: an eval in a world of its own: the supervisor makes its server, and it names no pool server (runDescription.ts ownWorld). */
export const inNewWorld = (d: Pick<RunDescription, "kind" | "world">): boolean => d.kind === "eval" && d.world === "new";

/** The request a form sends: its kind, its server (0 for an eval in a new world) and the options of its kind, nothing of another kind. */
export function requestOf(d: RunDescription, specs: readonly OptionSpec[]): Record<string, unknown> {
  const out: Record<string, unknown> = { kind: d.kind, server: inNewWorld(d) ? 0 : d.server };
  for (const spec of specs) if (spec.key !== "kind" && spec.key !== "server" && ofKind(spec, d.kind)) out[spec.key] = d[spec.key];
  return out;
}

/** "5 hours", "30 minutes", "90 seconds" (the supervisor's durationText). */
export function duration(seconds: number): string {
  if (seconds % 3600 === 0) return `${seconds / 3600} hour${seconds === 3600 ? "" : "s"}`;
  if (seconds >= 3600) return `${(seconds / 3600).toFixed(1)} hours`;
  if (seconds % 60 === 0) return `${seconds / 60} minute${seconds === 60 ? "" : "s"}`;
  return `${seconds} seconds`;
}

/** A scenario's facts in a line: its limits, a team's or sub-agents', what ends it. */
export function scenarioFacts(s: EvalScenarioView): string {
  const parts = [`family ${s.family}`, `${duration(s.maxSeconds)}${s.maxCalls !== null ? `, ${s.maxCalls.toLocaleString("en-GB")} calls` : ", no limit of calls"} per run`];
  if (s.teamOf) parts.push(`a team of ${s.teamOf}`);
  if (s.subAgents) parts.push("written for sub-agents");
  if (s.building) parts.push("a building scenario");
  // 19h4 (src/eval/allowedDeath.ts): not a death the owner allows in the End, with no means against the crystals.
  if (s.stopOnDeath) parts.push("a death ends it, except one the owner allows in the End (no means against the crystals)");
  if (s.survive) parts.push("runs to its end");
  if (s.perception) parts.push(`written for ${s.perception} perception`);
  return parts.join(" · ");
}

/** The scenario a description plays (an arena's from its level or drill). */
export function scenarioOf(d: RunDescription, view: RunOptionsView): EvalScenarioView | null {
  const id = d.kind === "eval" ? d.scenario : d.kind === "arena" ? view.catalog.arena.find((a) => a.name === d.arena)?.scenario : null;
  return id ? (view.catalog.scenarios.find((s) => s.id === id) ?? null) : null;
}

/** Who answers the run's model calls, in words, or null for an eval agent that calls none. */
export function modelText(d: RunDescription, view: RunOptionsView): string | null {
  if (d.kind !== "agent") {
    const agent = view.catalog.agents.find((a) => a.name === d.evalAgent);
    if (!agent?.model) return null;
  }
  const provider = view.providers.find((p) => p.name === d.provider);
  return `${d.provider}, ${d.model || provider?.model || "its default model"}`;
}

/**
 * The question before a run starts, from Launch or a preset: what it starts, who answers its calls, what
 * it is to the owner's money (an eval's calls are not stopped by the budget's limit, and its scenario's
 * limits), and what happens before its container starts. `steps` are a preset's steps before the run.
 */
export function launchQuestion(d: RunDescription, preview: RunPreview, view: RunOptionsView, steps: string[] = []): Question {
  const model = modelText(d, view);
  const before = [...steps, ...preview.before].map((line, i) => `${i + 1}. ${line}`).join(" ");
  if (d.kind === "agent") {
    const who = d.bots.length > 1 ? `the team ${d.bots.join(", ")}` : (d.bots[0] ?? "an agent");
    // ag1: the supervisor's review says so where an agent process holds the server (src/supervisor/runs.ts preview).
    const beside = preview.args.includes("--beside");
    return {
      title: `Launch ${who} on server ${d.server}${beside ? ", beside the agent there" : ""}?`,
      body:
        `This starts ${d.bots.length > 1 ? `a team of ${d.bots.length} agents` : "one agent"} in the box${beside ? ", one more player beside the agent that plays there" : ""}, calling ${model}${d.multiagent ? ", sub-agents included" : ""}. ` +
        `It spends the model's budget until ${d.untilEmpty ? "its queue is empty" : "it is stopped"}. Before it: ${before}`,
      confirm: "Launch",
    };
  }
  return {
    title: `Start ${preview.what}${inNewWorld(d) ? "" : ` on server ${d.server}`}?`,
    body: `${model ? `It calls ${model}${d.multiagent ? ", sub-agents included" : ""}. ` : ""}${preview.money ?? ""} Before it: ${before}`,
    confirm: d.kind === "arena" ? "Start the arena run" : "Start the eval",
  };
}
