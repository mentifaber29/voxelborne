// Round 25f (docs/phases/25f.md, roomFood.ts): what the real room model names, and what the throw then takes, at z25f's three
// room requests that named food (snap-dfcd9f95, testing/z25fRoom.ts): 339.1 min ("a gathering": 55 sweet berries named), 348.7
// ("a gathering": 55 sweet berries named, thrown at 349.5) and 389.0 ("mc.stripMine (6 iron)": 4 cooked rabbit named, "surplus
// beyond the 64-meal reserve", thrown at 391.4). The goal, plan, step and packs read are z25f's at those minutes. The request
// goes through makeRoom on a stand-in bot (testing/z22aRoom.ts fakeRoomBot) and the working model (BRAIN_PROVIDER, BRAIN_MODEL
// of .env), so it is the request the agent sends, kit lines and all.
// Three arms: `line` (ROOM_FOOD=off: the old kit line "Food: up to 64 meals for the whole run", the throw as named), `check`
// (the throw keeps food, the old kit line) and `fix` (both: the kit line "food is never thrown out"). Counted for each answer:
// food named (roomFood.ts keptFood), food thrown, the slots the throw freed and whether the room wanted was made.
// No server; it costs a little money (3 arms x 3 cases x RF_REPS calls, default 4: 36 calls of about 2,400 tokens).
// Run it by hand: npx tsx --test src/body/roomFood25f.series.ts   (RF_REPS=..., RF_ARM=line|check|fix)
// A shell variable wins over .env: with an OPENAI_API_KEY of the user's environment, run it as `env -u OPENAI_API_KEY npx tsx ...`.
import { test } from "node:test";
import dotenv from "dotenv";
import { loadBrainConfig } from "../brain/config";
import { brainClient } from "../brain/llm/clients";
import { ModelRoomAdvisor, type RoomContext } from "../brain/roomAdvisor";
import { Mutex, type ActionContext } from "./context";
import { forgetRoom, makeRoom } from "./makeRoom";
import { setRoomAdvisor, type RoomAdvisor, type RoomAnswer } from "./roomChoice";
import { keptFood, roomFoodKnobs } from "./roomFood";
import { fakeRoomBot, type Piece } from "./testing/z22aRoom";
import { C339, C349, C389, Z25F_WORN, Z339, Z349, Z389 } from "./testing/z25fRoom";

dotenv.config({ quiet: true } as never);

type Arm = "line" | "check" | "fix";
const REPS = Number(process.env.RF_REPS ?? 4);
const ARMS: Arm[] = ((a: string): Arm[] => (a === "line" || a === "check" || a === "fix" ? [a] : ["line", "check", "fix"]))((process.env.RF_ARM ?? "all").trim().toLowerCase());

interface Case {
  id: string;
  pieces: Piece[];
  context: RoomContext;
  asking: string;
  wanted: string[];
  want: number;
}
const CASES: Case[] = [
  { id: "339.1", pieces: Z339, context: C339, asking: "a gathering", wanted: [], want: 6 },
  { id: "348.7", pieces: Z349, context: C349, asking: "a gathering", wanted: [], want: 6 },
  { id: "389.0", pieces: Z389, context: C389, asking: "mc.stripMine (6 iron)", wanted: ["raw_iron"], want: 6 }
];

const ctxOf = (bot: ActionContext["bot"]): ActionContext => ({ bot, signal: new AbortController().signal, hand: new Mutex(), activity: { fighting: false }, report: () => undefined });
const said = (a: RoomAnswer | null): string => (a ? a.items.map((i) => `${i.item} ${i.count}`).join(", ") : "no answer");

test(`25f food with the real model: z25f's room requests at 339.1, 348.7 and 389.0, ${REPS} answers an arm and case`, { timeout: 40 * 60000 }, async (t) => {
  const llm = brainClient(loadBrainConfig());
  const rows: string[] = [];
  for (const c of CASES) {
    for (const arm of ARMS) {
      roomFoodKnobs.keep = arm !== "line";
      roomFoodKnobs.words = arm === "fix";
      let foodNamed = 0;
      let foodThrown = 0;
      let mealsThrown = 0;
      let made = 0;
      let freedSum = 0;
      let answers = 0;
      try {
        for (let r = 1; r <= REPS; r++) {
          const { bot, tossed } = fakeRoomBot(c.pieces, Z25F_WORN, "overworld");
          forgetRoom(bot);
          let answer: RoomAnswer | null = null;
          const inner = new ModelRoomAdvisor({ llm, signal: new AbortController().signal, context: () => c.context, count: () => undefined, trace: () => undefined });
          const advisor: RoomAdvisor = {
            advise: async (req, signal) => {
              const outcome = await inner.advise(req, signal);
              answer = outcome.answer;
              return outcome;
            }
          };
          setRoomAdvisor(bot, advisor);
          const result = await makeRoom(ctxOf(bot), { asking: c.asking, wanted: c.wanted, want: c.want });
          setRoomAdvisor(bot, null);
          const got = answer as RoomAnswer | null;
          if (got) answers += 1;
          const named = got ? got.items.filter((i) => keptFood(i.item)) : [];
          const thrownFood = tossed.filter((x) => keptFood(x.split(" ")[0]));
          const freed = result.freeAfter - result.freeBefore;
          foodNamed += named.length > 0 ? 1 : 0;
          foodThrown += thrownFood.length > 0 ? 1 : 0;
          mealsThrown += result.thrown.filter((i) => keptFood(i.item)).reduce((n, i) => n + i.count, 0);
          made += result.freeAfter >= c.want ? 1 : 0;
          freedSum += freed;
          const line = { case: c.id, arm, rep: r, named: said(got), reason: got?.reason.slice(0, 200) ?? "", foodNamed: named.map((i) => `${i.item} ${i.count}`), thrown: tossed, freed, made: result.freeAfter >= c.want, skipped: result.skipped ?? null };
          console.log(`MEASURE [25f-room] ${JSON.stringify(line)}`);
        }
      } finally {
        roomFoodKnobs.keep = true;
        roomFoodKnobs.words = true;
      }
      const row = `| ${c.id} | ${arm} | ${answers}/${REPS} | ${foodNamed} | ${foodThrown} | ${mealsThrown} | ${made} | ${(freedSum / REPS).toFixed(1)} |`;
      rows.push(row);
      t.diagnostic(row);
    }
  }
  console.log(["| case | arm | answers | naming food | food thrown | food items thrown | room made | slots freed (mean) |", "| --- | --- | --- | --- | --- | --- | --- | --- |", ...rows].join("\n"));
});
