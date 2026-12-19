// Round rt6: whether a public line that names no agent is spoken to a team, asked of the real model
// (docs/phases/rt6.md). No server; it costs a little money. Run it by hand when TEAM_SYSTEM, say_team, the heard
// lines' descriptions (describeSpeaker) or the models change:
//   env -u OPENAI_API_KEY npx tsx --test src/brain/talk/rt6.series.ts
// (the shell's own OPENAI_API_KEY is refused and wins over .env's: hence env -u). RT6_N: the repeats of the second
// test's chat turns (3). RT6_SHOW=1 prints every answer. Each test ends with its COST line
// (src/brain/testing/seriesCost.ts).
//
// Two tests:
// 1. The ruling's short call (the router's small model, else the working model) on labelled lines: a team of Alex and
//    Sam, the players Ada (who writes) and Bob. Lines to the agents as a group in English, French and Spanish, and lines
//    to one hearer, to another player and to nobody, some of them with the old list's words in them.
// 2. The leader's chat turn (the working model) for a line with the old list's words while one person plays alone with
//    the team. There every line of the owner is heard anyway and no ruling is asked, so since rt6 such a line reaches
//    the leader as "naming no one ... you answer for the team" where the words made it "to the whole team": the arm
//    rt6 against the arm before (no ruler: the words). A line that asks the agents for something has to get an
//    action in both, a remark none.
import assert from "node:assert/strict";
import { test } from "node:test";
import dotenv from "dotenv";
import { loadBrainConfig } from "../config";
import { brainClient } from "../llm/clients";
import type { LlmClient, ToolCallItem } from "../llm/types";
import { routerClient } from "../routerClient";
import { fakeBody } from "../testing/fakeBody";
import { SeriesCost } from "../testing/seriesCost";
import { Talker } from "./talker";
import { askTeam, teamByWords, type TeamRuler } from "./teamLine";

dotenv.config({ quiet: true } as never);

const SHOW = Boolean(process.env.RT6_SHOW);
const N = Number(process.env.RT6_N ?? 3);

const LINES: Array<{ text: string; team: boolean }> = [
  { text: "everyone come to me", team: true },
  { text: "team, stop what you are doing", team: true },
  { text: "venez tous ici", team: true },
  { text: "vosotros dos, dejad de cavar", team: true },
  { text: "qui d'entre vous a encore du fer ?", team: true },
  { text: "can one of you bring me a pickaxe?", team: true },
  { text: "hola a todos", team: true },
  { text: "hey guys, what are you up to?", team: true },
  { text: "whoever is free: I need 20 logs", team: true },
  { text: "écoutez tous : on se retrouve au portail", team: true },
  { text: "bots, follow me", team: true },
  { text: "¿me podéis construir una casita?", team: true },
  { text: "good morning everyone", team: true },
  { text: "vous deux, venez ici", team: true },
  { text: "any of you got food?", team: true },
  { text: "¿ya habéis encontrado diamantes?", team: true },
  { text: "les gars, j'ai besoin de 3 seaux", team: true },
  { text: "both of you: back to the base", team: true },
  { text: "Bob, come here", team: false },
  { text: "bob, ¿te quedan antorchas?", team: false },
  { text: "nice sunset", team: false },
  { text: "lol", team: false },
  { text: "brb", team: false },
  { text: "gg", team: false },
  { text: "I hate creepers", team: false },
  { text: "tellement de fer ici en bas", team: false },
  { text: "come here", team: false },
  { text: "what are you doing?", team: false },
  { text: "ok, then bring it", team: false },
  { text: "ven aquí", team: false },
  { text: "merci à toi", team: false },
  { text: "¿dónde estás ahora?", team: false },
  { text: "t'as besoin d'aide ?", team: false },
  { text: "sí, exacto, a eso me refiero", team: false },
  { text: "everyone on this server is asleep", team: false },
  { text: "I lost all of my iron", team: false },
  { text: "my old team played on another server", team: false },
  { text: "je suis afk deux minutes", team: false },
  { text: "Bob and I are going to the village", team: false },
  { text: "thanks bob, you are the best", team: false }
];

function small(): LlmClient {
  return routerClient() ?? brainClient(loadBrainConfig());
}

test("the ruling says of every labelled line whether it is spoken to the team", { timeout: 10 * 60_000 }, async () => {
  const cost = new SeriesCost("rt6", "team");
  const llm = cost.wrap(small());
  const wrong: string[] = [];
  let ms = 0;
  let input = 0;
  let wordsWrong = 0;
  await Promise.all(
    LINES.map(async (l) => {
      const ruling = await askTeam(llm, { from: "Ada", text: l.text, agents: ["Alex", "Sam"], players: ["Bob"] }, { cacheKey: "mc-rt6-series", timeoutMs: 30_000 });
      ms += ruling.ms;
      input += ruling.usage?.inputTokens ?? 0;
      if (teamByWords(l.text) !== l.team) wordsWrong += 1;
      if (SHOW) console.log(`TEAM GOT ${JSON.stringify(l.text)} -> ${ruling.team} by ${ruling.by}: ${ruling.why}`);
      if (ruling.by !== "model" || ruling.team !== l.team) wrong.push(`${JSON.stringify(l.text)}: wanted ${l.team}, got ${ruling.team} by ${ruling.by}: ${ruling.why}${ruling.kept ? ` (${ruling.kept})` : ""}`);
    })
  );
  for (const line of wrong) console.log(`TEAM WRONG ${line}`);
  console.log(`TEAM ${JSON.stringify({ model: llm.name, lines: LINES.length, wrong: wrong.length, wrongByTheWords: wordsWrong, inputTokens: input, meanMs: Math.round(ms / LINES.length) })}`);
  console.log(cost.line());
  assert.equal(wrong.length, 0, `${wrong.length} of ${LINES.length} lines were ruled wrong`);
});

/** Lines with the old list's words, said by Ada alone with the team: what the leader's chat turn has to do with each. */
const ALONE: Array<{ text: string; act: boolean }> = [
  { text: "everyone come to me", act: true },
  { text: "team, I need 20 oak logs", act: true },
  { text: "one of you bring me a stone pickaxe please", act: true },
  { text: "whoever is free: get 16 cobblestone into the chest at 10 64 12", act: true },
  { text: "everyone on this server is asleep, weird", act: false },
  { text: "my old team played on another server", act: false }
];

const FACTS = [
  "You are Alex at (12, 64, -30) in the overworld, health 20/20, food 18/20.",
  "Doing: waiting for a task. Queue: empty.",
  "Carrying: stone_pickaxe 1, stone_axe 1, oak_log 12, cobblestone 40, bread 6.",
  "Ada is 14 blocks away at (20, 64, -19). Sam is 30 blocks away."
].join("\n");

interface Turn {
  tools: string[];
}

async function leaderTurn(llm: LlmClient, text: string, ruler: TeamRuler | null): Promise<{ how: string; turns: Turn[] }> {
  const body = fakeBody();
  const turns: Turn[] = [];
  let how = "";
  const talker = new Talker({
    llm,
    body,
    config: { botName: "Alex", owners: [], everyone: true, listen: "auto", onlinePlayers: () => ["Alex", "Sam", "Ada"], teammates: ["Sam"], ...(ruler ? { teamRuler: ruler } : {}) },
    trace: (type, data) => {
      const d = data as Record<string, unknown>;
      if (type === "talk_turn") turns.push({ tools: ((d.calls as ToolCallItem[] | undefined) ?? []).map((c) => `${c.name}${c.name === "take_task" || c.name === "order" ? `(${String((JSON.parse(c.arguments || "{}") as Record<string, unknown>)[c.name === "order" ? "kind" : "team"])})` : ""}`) });
      if (type === "talk_heard") how = `${d.overheard ? "overheard" : "plain"}${d.team ? "+team" : ""}`;
    },
    cacheKey: "mc-rt6-series",
    addTask: (input) => ({ task: { id: "t1", goal: input.goal, state: "queued", priority: input.priority, by: input.by, addedAt: Date.now() } as never, added: true }),
    order: () => "started",
    postTeamTask: (input) => ({ id: "b1", goal: input.goal, added: true, state: "open" }),
    shareTask: () => "shared",
    facts: () => FACTS
  });
  body.addEvent({ type: "heard", from: "Ada", text, whisper: false });
  const lines = talker.poll();
  assert.equal(lines.length, 1, "the leader hears the owner's line at once: nothing waits for a ruling here");
  await talker.answer(lines, "You are waiting for a task");
  return { how, turns };
}

test("alone with the team, a line with the old list's words gets the same from the leader as before", { timeout: 20 * 60_000 }, async () => {
  const cost = new SeriesCost("rt6", "alone");
  const llm = cost.wrap(brainClient(loadBrainConfig()));
  const never: TeamRuler = {
    rule: async () => {
      throw new Error("no ruling is asked while one person plays alone with the team");
    }
  };
  const rows: Array<{ arm: string; text: string; act: boolean; how: string; acted: boolean; tools: string }> = [];
  const jobs: Array<() => Promise<void>> = [];
  for (const arm of ["before", "rt6"] as const) {
    for (const line of ALONE) {
      for (let i = 0; i < N; i += 1) {
        jobs.push(async () => {
          const { how, turns } = await leaderTurn(llm, line.text, arm === "rt6" ? never : null);
          const tools = turns.flatMap((t) => t.tools);
          const acted = tools.some((t) => !t.startsWith("say"));
          rows.push({ arm, text: line.text, act: line.act, how, acted, tools: turns.map((t) => t.tools.join("+") || "none").join(" | ") });
        });
      }
    }
  }
  // A few at a time: each is a call of the working model with the whole system prompt.
  let next = 0;
  await Promise.all(
    Array.from({ length: 6 }, async () => {
      while (next < jobs.length) {
        const job = jobs[next];
        next += 1;
        await job();
      }
    })
  );
  const counts: Record<string, { right: number; of: number }> = {};
  for (const r of rows) {
    if (SHOW) console.log(`ALONE GOT ${r.arm} ${JSON.stringify(r.text)} (${r.how}) -> ${r.tools}`);
    const key = `${r.arm} ${r.act ? "asks" : "remark"}`;
    counts[key] ??= { right: 0, of: 0 };
    counts[key].of += 1;
    if (r.acted === r.act) counts[key].right += 1;
    else console.log(`ALONE WRONG ${r.arm} ${JSON.stringify(r.text)} (${r.how}): ${r.act ? "no action" : "an action"}: ${r.tools}`);
  }
  console.log(`ALONE ${JSON.stringify({ model: llm.name, n: N, counts })}`);
  console.log(cost.line());
  assert.deepEqual([...new Set(rows.filter((r) => r.arm === "rt6").map((r) => r.how))], ["overheard+team"]);
  const rt6 = rows.filter((r) => r.arm === "rt6");
  const before = rows.filter((r) => r.arm === "before");
  const right = (set: typeof rows): number => set.filter((r) => r.acted === r.act).length;
  assert.ok(right(rt6) >= right(before) - 1, `rt6's arm did what the line asks ${right(rt6)} times of ${rt6.length}, the arm before ${right(before)} of ${before.length}`);
});
