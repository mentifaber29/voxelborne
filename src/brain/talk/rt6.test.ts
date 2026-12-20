// rt6 (the owner, 2026-12-13: no fixed word list decides about a chat line any more): whether a public line that names
// no agent is spoken to a team's agents is one short call's word; TEAM_WORDS is the net. "everyone come here"
// said in German was nobody's, "everyone on this server is asleep" the team's.
// Fake body, scripted LLM.
import assert from "node:assert/strict";
import { test } from "node:test";
import "../../core/testing/keepLoop";
import { FakeLlmClient, callTool } from "../llm/fakeClient";
import type { LlmClient, UserItem } from "../llm/types";
import { fakeBody } from "../testing/fakeBody";
import { ChatDesk, TEAM_WORDS, type HeardLine, type TalkConfig } from "./desk";
import { Talker } from "./talker";
import { SAY_TEAM, TEAM_SYSTEM, askTeam, forgetTeamRulings, ruleTeam, teamByWords, teamMessage, type TeamAsk, type TeamRuler, type TeamRuling } from "./teamLine";

const says = (team: boolean, why = "because") => callTool(SAY_TEAM.name, { why, team });
const heard = (from: string, text: string, whisper = false) => ({ type: "heard" as const, t: Date.now(), from, text, whisper });
const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
const ASK: TeamAsk = { from: "Ada", text: "venid todos aquí", agents: ["Alex", "Sam"], players: ["Bob"] };

test("the ruling's call: a strict tool, the line with the team and the other players, and the model's word over the words both ways", async () => {
  assert.deepEqual(SAY_TEAM.parameters.required, ["why", "team"]);
  assert.equal(SAY_TEAM.parameters.additionalProperties, false);
  assert.match(TEAM_SYSTEM, /In doubt, false\./);
  assert.equal(teamMessage(ASK), ['The line, written by the player Ada: "venid todos aquí"', "The agents of the team: Alex, Sam.", "Other players on the server now: Bob.", "", "Call say_team."].join("\n"));
  assert.match(teamMessage({ ...ASK, players: [] }), /No other player is on the server now\./);

  const llm = new FakeLlmClient([says(true, "spoken to all of them"), says(false, "about the server's players")]);
  const spanish = await askTeam(llm, ASK);
  assert.deepEqual([spanish.team, spanish.by, spanish.why], [true, "model", "spoken to all of them"]);
  assert.equal(teamByWords(ASK.text), false, "the words knew no Spanish");
  assert.equal(llm.requests[0].system, TEAM_SYSTEM);
  assert.deepEqual(llm.requests[0].tools.map((t) => t.name), ["say_team"]);
  assert.equal((llm.requests[0].items[0] as UserItem).text, teamMessage(ASK));
  const about = await askTeam(llm, { ...ASK, text: "everyone on this server is asleep" });
  assert.deepEqual([about.team, about.by], [false, "model"]);
  assert.equal(teamByWords("everyone on this server is asleep"), true, "the words took it for the team's");
});

test("the net: no model, a budget that is spent, a call that fails, is late or says nothing leave the line to the words", async () => {
  const english = { ...ASK, text: "team, who is free?" };
  assert.deepEqual([(await askTeam(null, english)).team, (await askTeam(null, ASK)).team], [true, false]);
  assert.equal((await askTeam(null, english)).by, "rule");
  const spent: LlmClient = { name: "fake:spent", limit: () => "the budget is spent", complete: async () => { throw new Error("not asked"); } };
  assert.deepEqual([(await askTeam(spent, english)).team, (await askTeam(spent, english)).kept], [true, "the budget is spent"]);
  const failing: LlmClient = { name: "fake:failing", complete: async () => { throw new Error("503"); } };
  assert.deepEqual([(await askTeam(failing, english)).team, (await askTeam(failing, ASK)).team, (await askTeam(failing, ASK)).kept], [true, false, "503"]);
  const late: LlmClient = { name: "fake:late", complete: () => new Promise(() => undefined) };
  const waited = await askTeam(late, english, { timeoutMs: 30 });
  assert.deepEqual([waited.team, waited.by], [true, "rule"]);
  assert.match(waited.kept ?? "", /no answer within 30 ms/);
  const words = new FakeLlmClient([{ text: "I think yes." }]);
  assert.equal((await askTeam(words, ASK)).kept, "the answer was no say_team");
  const half = new FakeLlmClient([callTool(SAY_TEAM.name, { why: "?" })]);
  assert.equal((await askTeam(half, english)).kept, "the answer says neither true nor false");
  assert.match(String(TEAM_WORDS), /whoever/);
});

test("one ruling for the agents of a process: who asks second gets the first one's answer and no call", async () => {
  forgetTeamRulings();
  const llm = new FakeLlmClient([says(true), says(false)]);
  const [a, b] = await Promise.all([ruleTeam(llm, ASK), ruleTeam(llm, { ...ASK, from: "ada" })]);
  assert.equal(llm.requests.length, 1);
  assert.deepEqual([a.team, a.shared, a.usage !== undefined], [true, undefined, true]);
  assert.deepEqual([b.team, b.shared, b.usage], [true, true, undefined]);
  assert.equal((await ruleTeam(llm, { ...ASK, text: "¿os va bien?" })).team, false);
  assert.equal(llm.requests.length, 2, "another line, another ruling");
  // A quarter of a minute on, the same words are a new line.
  assert.equal((await ruleTeam(new FakeLlmClient([says(false)]), ASK, { now: Date.now() + 16_000 })).team, false);
  forgetTeamRulings();
});

/** A team of Alex (who leads: the first by name) and Sam; Ada and Bob play with them, so no line is heard unasked. */
function deskOf(botName: "Alex" | "Sam", extra: Partial<TalkConfig> = {}) {
  const ruler: TeamRuler = { rule: async () => ({ team: false, by: "model", why: "", ms: 0 }) };
  const desk = new ChatDesk(fakeBody(), {
    botName,
    owners: [],
    everyone: true,
    listen: "auto",
    onlinePlayers: () => ["Alex", "Sam", "Ada", "Bob"],
    teammates: [botName === "Alex" ? "Sam" : "Alex"],
    teamRuler: ruler,
    ...extra
  });
  const hear = (from: string, text: string, whisper = false): HeardLine => desk.take([heard(from, text, whisper)])[0];
  return { desk, hear };
}
const flags = (l: HeardLine) => [l.addressed, l.team ?? false, l.listen, l.awaitsTeam ?? false];

test("the ear with a ruler: a line that names nobody waits for the ruling where it changes something, and no word decides", () => {
  const alex = deskOf("Alex");
  for (const text of ["venid todos aquí", "everyone come here", "nice sunset"]) assert.deepEqual(flags(alex.hear("Ada", text)), [false, false, false, true], `the leader asks about ${JSON.stringify(text)}`);
  assert.deepEqual(alex.desk.teamAsk({ from: "Ada", text: "venid todos aquí" }), { from: "Ada", text: "venid todos aquí", agents: ["Alex", "Sam"], players: ["Bob"] });

  // The ruling: the team's, a reply in a talk, or nobody's.
  const line = alex.hear("Ada", "venid todos aquí");
  assert.deepEqual(flags(alex.desk.settleTeam(line, true)), [true, true, true, false], "the team's: its leader listens");
  assert.deepEqual(flags(alex.desk.settleTeam(line, false)), [false, false, false, false], "not the team's and no talk: nobody's");
  alex.desk.noteSpoke("Ada", "I'm at the chest", false);
  assert.deepEqual(flags(alex.desk.settleTeam(line, false)), [true, false, true, false], "not the team's, in a talk: a reply");

  // A member that does not lead asks only while it talks with the writer: else the line is not its own either way.
  const sam = deskOf("Sam");
  assert.deepEqual(flags(sam.hear("Ada", "everyone come here")), [false, false, false, false]);
  sam.desk.noteSpoke("Ada", "I have 3 iron", false);
  const toSam = sam.hear("Ada", "everyone come here");
  assert.deepEqual(flags(toSam), [false, false, false, true]);
  assert.deepEqual(flags(sam.desk.settleTeam(toSam, true)), [true, true, false, false], "the team's: the leader answers it, not Sam in its talk");
  assert.deepEqual(flags(sam.desk.settleTeam(toSam, false)), [true, false, true, false], "a reply to Sam");
});

test("the ear with a ruler: what needs no ruling is as before", () => {
  const alex = deskOf("Alex");
  assert.deepEqual(flags(alex.hear("Ada", "Alex and Sam: one of you get me a pickaxe")), [true, true, true, false], "both named: the team's");
  assert.deepEqual(flags(alex.hear("Ada", "alex, come here")), [true, false, true, false]);
  assert.deepEqual(flags(alex.hear("Ada", "Sam, come here")), [false, false, false, false]);
  assert.deepEqual(flags(alex.hear("Ada", "everyone come here", true)), [true, false, true, false], "a whisper is the one's it was whispered to");
  assert.equal(alex.hear("Sam", "everyone come here").awaitsTeam, undefined, "a teammate's line is never the team's");
  // One person alone with the agents: every line of theirs is heard anyway, and the working model reads it.
  const alone = deskOf("Alex", { onlinePlayers: () => ["Alex", "Sam", "Ada"] });
  const line = alone.hear("Ada", "everyone come here");
  assert.deepEqual([...flags(line), line.overheard], [true, true, true, false, true]);
  assert.deepEqual(flags(deskOf("Sam", { onlinePlayers: () => ["Alex", "Sam", "Ada"] }).hear("Ada", "everyone come here")), [true, true, false, false]);
  // A stranger's line is ruled on, and after one that was listened to none for a minute.
  const named = deskOf("Alex", { owners: ["Ada"], everyone: false });
  const first = named.hear("Bob", "hey everyone, need help?");
  assert.deepEqual([first.owner, ...flags(first)], [false, false, false, false, true]);
  assert.deepEqual(flags(named.desk.settleTeam(first, true)), [true, true, true, false]);
  assert.deepEqual(flags(named.hear("Bob", "anyone?")), [false, false, false, false], "within the minute: not asked");
});

test("the ear without a ruler (BRAIN_ROUTER=rules; an eval run until rt9): the words, as before", () => {
  const alex = deskOf("Alex", { teamRuler: undefined });
  assert.deepEqual(flags(alex.hear("Ada", "everyone come here")), [true, true, true, false]);
  assert.deepEqual(flags(alex.hear("Ada", "venid todos aquí")), [false, false, false, false]);
  assert.deepEqual(flags(deskOf("Sam", { teamRuler: undefined }).hear("Ada", "team, who is free?")), [true, true, false, false]);
});

function talkerOf(ruler: TeamRuler, traces: Array<{ type: string; data: Record<string, unknown> }>, said: string[]) {
  const body = fakeBody();
  const talker = new Talker({
    llm: new FakeLlmClient([]),
    body,
    config: { botName: "Alex", owners: [], everyone: true, listen: "auto", onlinePlayers: () => ["Alex", "Sam", "Ada", "Bob"], teammates: ["Sam"], teamRuler: ruler },
    trace: (type, data) => traces.push({ type, data: data as Record<string, unknown> }),
    addTask: () => {
      throw new Error("no task in this test");
    },
    order: () => "ok",
    facts: () => "At (0, 64, 0).",
    ownerSaid: (text) => said.push(text)
  });
  /** The line said, and what the polls of the next moments give out. */
  const after = async (text: string): Promise<HeardLine[]> => {
    body.addEvent(heard("Ada", text));
    const out = [...talker.poll()];
    for (let i = 0; i < 20 && out.length === 0; i += 1) {
      await sleep(5);
      out.push(...talker.poll());
    }
    return out;
  };
  return { after };
}

test("the talker: a line the ruling calls the team's comes out as one to the whole team; one it does not never comes; a ruler that fails leaves the words", async () => {
  const traces: Array<{ type: string; data: Record<string, unknown> }> = [];
  const said: string[] = [];
  const asks: TeamAsk[] = [];
  let verdict: TeamRuling | Error = { team: true, by: "model", why: "spoken to all", ms: 3 };
  const ruler: TeamRuler = {
    rule: async (ask) => {
      asks.push(ask);
      if (verdict instanceof Error) throw verdict;
      return verdict;
    }
  };
  const { after } = talkerOf(ruler, traces, said);
  const ruled = (): Array<Record<string, unknown>> => traces.filter((t) => t.type === "talk_team").map((t) => t.data);

  let out = await after("venid todos aquí");
  assert.deepEqual(out.map((l) => [l.text, l.addressed, l.team, l.listen, l.awaitsTeam]), [["venid todos aquí", true, true, true, undefined]]);
  assert.deepEqual(asks, [{ from: "Ada", text: "venid todos aquí", agents: ["Alex", "Sam"], players: ["Bob"] }]);
  assert.deepEqual(said, ["venid todos aquí"], "an owner's words to the agents: their language follows them");
  assert.deepEqual([ruled()[0].team, ruled()[0].by, ruled()[0].listen], [true, "model", true]);

  verdict = { team: false, by: "model", why: "about the players", ms: 3 };
  out = await after("everyone on this server is asleep");
  assert.deepEqual(out, [], "not the team's, whatever its words");
  assert.deepEqual([ruled()[1].team, ruled()[1].addressed, ruled()[1].listen], [false, false, false]);
  assert.equal(said.length, 1);

  verdict = new Error("the channel is gone");
  out = await after("team, who is free?");
  assert.deepEqual(out.map((l) => [l.team, l.listen]), [[true, true]], "the words");
  assert.deepEqual([ruled()[2].by, ruled()[2].kept], ["rule", "the channel is gone"]);
  out = await after("¿os va bien?");
  assert.deepEqual(out, []);
});
