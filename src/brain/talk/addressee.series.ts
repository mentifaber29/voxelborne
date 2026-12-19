// Round chat4's ruling against the real model (docs/phases/chat4.md; this series is round en1's): for whom an owner's
// line is that names a sub-agent, and the line after it that names nobody. No server; it costs a little money (one
// short call a line, 42 lines a pass). Run it by hand when ADDRESSEE_SYSTEM, say_addressee, the ruling's message
// (addresseeMessage) or the small model changes:
//   env -u OPENAI_API_KEY npx tsx --test src/brain/talk/addressee.series.ts
// (the shell's own OPENAI_API_KEY is refused and wins over .env's: hence env -u). It asks the model the hive asks (the
// router's small model, BRAIN_ROUTER_MODEL, else the working model) through askAddressee, as Addressees does.
// ADDRESSEE_N: the passes over the lines (1). ADDRESSEE_SHOW=1 prints every answer. It prints one line per answer that
// was wrong, then the totals (with how many lines the word rule alone, ruleByWords, gets wrong) and the COST line
// (src/brain/testing/seriesCost.ts), then fails when any answer was wrong. Before the first call it checks its own
// labels: every line is one the hive rules on, and every answer it wants is among the agents the line can be for.
//
// The team: the leader Alex and its sub-agents Leo, Sara and Emma, each with its part as its goal; Ada writes. The
// lines, most in English, some in French and Spanish, one in Italian and one in Portuguese: spoken to one sub-agent
// (the name at the start, inside or at the end), to two agents, a question about a sub-agent's own state, lines that
// tell someone to do something with or for a named agent, a line about the whole work with a name in passing; and
// lines after a line that was a sub-agent's, with no name in them, that go on with that talk or begin something else.
// Some are chat4's own lines, said in German in the owner's game and in that round's tests, here in English.
import assert from "node:assert/strict";
import { test } from "node:test";
import dotenv from "dotenv";
import { loadBrainConfig } from "../config";
import { brainClient } from "../llm/clients";
import type { LlmClient } from "../llm/types";
import { routerClient } from "../routerClient";
import { SeriesCost } from "../testing/seriesCost";
import { askAddressee, candidates, namedIn, ruleByWords, type AddresseeAgent, type LineBefore } from "./addressee";

dotenv.config({ quiet: true } as never);

const SHOW = Boolean(process.env.ADDRESSEE_SHOW);
const N = Math.max(1, Number(process.env.ADDRESSEE_N ?? 1) || 1);

/** The team as the hive tells the ruling of it (addresseeAgents in src/brain/spawn/hive.ts): each agent's goal as what it does. */
const TEAM: AddresseeAgent[] = [
  { name: "Alex", parent: null, doing: "Get Ada a full set of diamond armor and diamond tools, use 3 sub-agents." },
  { name: "Leo", parent: "Alex", doing: "Mine 24 iron ore, smelt it and put the ingots into the chest at the base." },
  { name: "Sara", parent: "Alex", doing: "Collect 64 oak logs and 32 cooked food and put them into the chest at the base." },
  { name: "Emma", parent: "Alex", doing: "Mine 24 diamonds below y=-50 and bring them to Alex." }
];

type Lang = "en" | "fr" | "es" | "it" | "pt";

interface Case {
  text: string;
  /** For whom the line is. */
  for: string[];
  /** Another answer that is right too, where the line allows two. */
  or?: string[];
  /** For a line that names nobody: the writer's line a moment before, and for whom that was ruled. */
  before?: LineBefore;
  lang: Lang;
}

const CASES: Case[] = [
  // Spoken to a sub-agent: the name at the start, at the end, after a greeting, inside, in capitals.
  { text: "leo bring me a pickaxe", for: ["Leo"], lang: "en" },
  { text: "bring me a pickaxe, leo", for: ["Leo"], lang: "en" },
  { text: "hey leo, where are you?", for: ["Leo"], lang: "en" },
  { text: "please, leo, put the iron into the chest", for: ["Leo"], lang: "en" },
  { text: "EMMA come back up, it is getting dark", for: ["Emma"], lang: "en" },
  { text: "leo, give sara half of your iron", for: ["Leo"], lang: "en" },
  { text: "sara, help leo with the iron", for: ["Sara"], lang: "en" },
  // A question about a sub-agent's own state, nobody else spoken to: the sub-agent knows best.
  { text: "where is leo", for: ["Leo"], lang: "en" },
  { text: "what is leo still doing", for: ["Leo"], lang: "en" },
  { text: "how far is sara with the wood?", for: ["Sara"], lang: "en" },
  // To two agents.
  { text: "leo and sara, come here", for: ["Leo", "Sara"], lang: "en" },
  { text: "alex and emma, come to the portal", for: ["Alex", "Emma"], lang: "en" },
  // Something to do with or for a named agent: the one who is to do it, the leader when nobody else is named.
  { text: "give leo your pickaxe", for: ["Alex"], lang: "en" },
  { text: "alex give leo your pickaxe", for: ["Alex"], lang: "en" },
  { text: "tell sara she should come back", for: ["Alex"], lang: "en" },
  { text: "send leo over to me", for: ["Alex"], lang: "en" },
  { text: "take the food from leo and keep it", for: ["Alex"], lang: "en" },
  { text: "leo needs coal, bring him some", for: ["Alex"], lang: "en" },
  { text: "wait at the chest for sara", for: ["Alex"], lang: "en" },
  { text: "ask emma how many diamonds she has", for: ["Alex"], lang: "en" },
  // The whole work, a name in passing: the leader.
  { text: "how far along are you all, does leo still need long?", for: ["Alex"], lang: "en" },
  // French.
  { text: "leo, t'es où ?", for: ["Leo"], lang: "fr" },
  { text: "apporte-moi une pioche, leo", for: ["Leo"], lang: "fr" },
  { text: "leo et sara, venez ici", for: ["Leo", "Sara"], lang: "fr" },
  { text: "donne ta pioche à leo", for: ["Alex"], lang: "fr" },
  { text: "dis à sara de revenir", for: ["Alex"], lang: "fr" },
  // Spanish.
  { text: "¿qué haces ahora, sara?", for: ["Sara"], lang: "es" },
  { text: "¿dónde está leo?", for: ["Leo"], lang: "es" },
  { text: "mándame a leo", for: ["Alex"], lang: "es" },
  { text: "ve a buscar a emma", for: ["Alex"], lang: "es" },
  { text: "¿cómo vais? ¿a leo le falta mucho?", for: ["Alex"], lang: "es" },
  // Italian and Portuguese.
  { text: "emma, portami i diamanti", for: ["Emma"], lang: "it" },
  { text: "fala pra sara voltar pra base", for: ["Alex"], lang: "pt" },
  // The line after, with no name in it: the same agents while it goes on with that talk, else the leader.
  { text: "ok then come here", for: ["Leo"], before: { for: ["Leo"], text: "leo where are you" }, lang: "en" },
  { text: "and how much coal do you have?", for: ["Leo"], before: { for: ["Leo"], text: "leo how much iron do you have" }, lang: "en" },
  { text: "nice, how many?", for: ["Emma"], before: { for: ["Emma"], text: "emma did you find diamonds yet" }, lang: "en" },
  { text: "and bring some food", for: ["Leo", "Sara"], before: { for: ["Leo", "Sara"], text: "leo and sara, come here" }, lang: "en" },
  { text: "after that, build me a house of wood", for: ["Alex"], before: { for: ["Leo"], text: "leo bring me a pickaxe" }, lang: "en" },
  // chat4's "stop, all of you" (said in German): an order to the whole team, the leader's; Sara may have it too, never she alone.
  { text: "stop, all of you", for: ["Alex"], or: ["Alex", "Sara"], before: { for: ["Sara"], text: "sara what are you doing" }, lang: "en" },
  { text: "how far along is the whole task?", for: ["Alex"], before: { for: ["Sara"], text: "sara, where are you" }, lang: "en" },
  { text: "ok, apporte-le-moi", for: ["Leo"], before: { for: ["Leo"], text: "leo, t'as combien de fer ?" }, lang: "fr" },
  { text: "vale, vuelve a la base", for: ["Emma"], before: { for: ["Emma"], text: "emma, ¿dónde estás?" }, lang: "es" }
];

const nameKey = (names: readonly string[]): string => names.map((n) => n.toLowerCase()).sort().join(",");

const rightFor = (c: Case, names: readonly string[]): boolean => nameKey(names) === nameKey(c.for) || (c.or !== undefined && nameKey(names) === nameKey(c.or));

/** The series' own labels, before any call: a line the hive rules on (Addressees.concerns), and answers the ruling can give. */
function checkLabels(): void {
  const all = TEAM.map((a) => a.name);
  const subs = TEAM.filter((a) => a.parent !== null).map((a) => a.name);
  for (const c of CASES) {
    const names = namedIn(c.text, all);
    const ruled = namedIn(c.text, subs).length > 0 || (names.length === 0 && c.before !== undefined);
    assert.ok(ruled, `${JSON.stringify(c.text)} is no line the hive rules on`);
    assert.ok(c.before === undefined || names.length === 0, `${JSON.stringify(c.text)} names an agent: its line before would not be told`);
    const could = candidates(c.text, TEAM, c.before).map((a) => a.name);
    for (const name of [...c.for, ...(c.or ?? [])]) assert.ok(could.includes(name), `${JSON.stringify(c.text)}: ${name} is not among the agents it can be for (${could.join(", ")})`);
  }
}

function small(): LlmClient {
  return routerClient() ?? brainClient(loadBrainConfig());
}

test("the ruling names for every labelled line the agents it is for", { timeout: 15 * 60_000 }, async () => {
  checkLabels();
  const cost = new SeriesCost("addressee", "ruling");
  const llm = cost.wrap(small());
  const jobs = Array.from({ length: N }, () => CASES).flat();
  const wrong: string[] = [];
  const byLanguage: Record<string, { right: number; of: number }> = {};
  let ms = 0;
  let input = 0;
  let next = 0;
  // A few at a time.
  await Promise.all(
    Array.from({ length: 8 }, async () => {
      for (;;) {
        const c = jobs[next];
        next += 1;
        if (!c) return;
        const ruling = await askAddressee(llm, "Ada", c.text, TEAM, { cacheKey: "mc-addressee-series", timeoutMs: 30_000, ...(c.before ? { before: c.before } : {}) });
        ms += ruling.ms;
        input += ruling.usage?.inputTokens ?? 0;
        const right = ruling.by === "model" && rightFor(c, ruling.for);
        byLanguage[c.lang] ??= { right: 0, of: 0 };
        byLanguage[c.lang].of += 1;
        if (right) byLanguage[c.lang].right += 1;
        const after = c.before ? ` (after ${JSON.stringify(c.before.text)}, ${c.before.for.join("+")}'s)` : "";
        if (SHOW) console.log(`ADDRESSEE GOT ${JSON.stringify(c.text)}${after} -> ${ruling.for.join("+")} by ${ruling.by}: ${ruling.why}`);
        if (!right) wrong.push(`${JSON.stringify(c.text)}${after}: wanted ${c.for.join("+")}${c.or ? ` or ${c.or.join("+")}` : ""}, got ${ruling.for.join("+") || "nobody"} by ${ruling.by}: ${ruling.why}${ruling.kept ? ` (${ruling.kept})` : ""}`);
      }
    })
  );
  const wordsWrong = CASES.filter((c) => !rightFor(c, ruleByWords(c.text, TEAM, c.before).for)).length;
  for (const line of wrong) console.log(`ADDRESSEE WRONG ${line}`);
  console.log(`ADDRESSEE ${JSON.stringify({ model: llm.name, lines: CASES.length, passes: N, wrong: wrong.length, wrongByTheWords: wordsWrong, byLanguage, inputTokens: input, meanMs: Math.round(ms / jobs.length) })}`);
  console.log(cost.line());
  assert.equal(wrong.length, 0, `${wrong.length} of ${jobs.length} answers were wrong`);
});
