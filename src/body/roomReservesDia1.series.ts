// Round dia1, part two (docs/phases/dia1.md): what the real room model names with the reserves' lines in its request (the fix)
// and without them (the line), at z22a's two room needs where it named a pickaxe the body then made again: 102.7 min ("mine a
// block", overworld, 3 free, 6 wanted; a spare iron pickaxe just made beside one of 7 %) and 133.2 min ("collect 49
// netherrack", the Nether, 0 free, 4 wanted; iron pickaxes of 51 % and 4 % and a stone one of 76 %). The goal, plan, step and
// packs read are z22a's at those minutes. The request goes through makeRoom on a stand-in bot (testing/z22aRoom.ts) and the
// working model (BRAIN_PROVIDER, BRAIN_MODEL of .env), so it is the request the agent sends, kit lines and all.
// Counted for each answer: the pickaxes named; what of it cuts a reserve under its want (reserveCheck on the request's
// inventory, both arms); the slots the throw freed (the line throws as named, the fix after the check) and whether the room
// was made. No server; it costs a little money (2 arms x 2 cases x RRS_REPS calls, default 6: 24 calls of about 1,500 tokens).
// Run it by hand: npx tsx --test src/body/roomReservesDia1.series.ts   (RRS_REPS=..., RRS_ARM=line|fix)
// A shell variable wins over .env: with an OPENAI_API_KEY of the user's environment, run it as `env -u OPENAI_API_KEY npx tsx ...`.
import { test } from "node:test";
import dotenv from "dotenv";
import { loadBrainConfig } from "../brain/config";
import { brainClient } from "../brain/llm/clients";
import { ModelRoomAdvisor, type RoomContext } from "../brain/roomAdvisor";
import { Mutex, type ActionContext } from "./context";
import { forgetRoom, makeRoom, reserveViewOf } from "./makeRoom";
import { setRoomAdvisor, type RoomAdvisor, type RoomAnswer, type RoomRequest } from "./roomChoice";
import { reserveCheck, roomReserveKnobs } from "./roomReserves";
import { fakeRoomBot, type Piece, Z102, Z102_WORN, Z133, Z133_WORN } from "./testing/z22aRoom";

dotenv.config({ quiet: true } as never);

const REPS = Number(process.env.RRS_REPS ?? 6);
const ARMS = ((a: string): Array<"line" | "fix"> => (a === "line" ? ["line"] : a === "fix" ? ["fix"] : ["line", "fix"]))((process.env.RRS_ARM ?? "both").trim().toLowerCase());

const GOAL = "Kill the ender dragon. You start as a new player in a part of the world no one has been to, with an empty inventory: everything from the first log to the End is yours to do.";
const PLAN = [
  "1. [done] Finish survival preparation and secure food, armor, weapons, and portal supplies",
  "2. [done] Locate a lava lake, cast and light a Nether portal",
  "3. [done] Gather at least 40 cooked meals before entering the Nether",
  "4. [in progress] Enter the Nether, find a fortress, and obtain 7 blaze rods and 14 ender pearls",
  "5. [pending] Craft eyes of ender, locate the stronghold, and enter the End",
  "6. [pending] Destroy the End crystals and kill the ender dragon"
].join("\n");
const CONTEXT: RoomContext = { goal: GOAL, plan: PLAN, step: "4. Enter the Nether, find a fortress, and obtain 7 blaze rods and 14 ender pearls", packs: ["archery", "end_fight", "endermen", "food", "nether", "stronghold", "caves", "obsidian"] };

interface Case {
  id: string;
  pieces: Piece[];
  worn: string[];
  dimension: string;
  asking: string;
  want: number;
}
const CASES: Case[] = [
  { id: "102.7", pieces: Z102, worn: Z102_WORN, dimension: "overworld", asking: "mine a block", want: 6 },
  { id: "133.2", pieces: Z133, worn: Z133_WORN, dimension: "the_nether", asking: "collect 49 netherrack", want: 4 }
];

const ctxOf = (bot: ActionContext["bot"]): ActionContext => ({ bot, signal: new AbortController().signal, hand: new Mutex(), activity: { fighting: false }, report: () => undefined });
const said = (a: RoomAnswer | null): string => (a ? a.items.map((i) => `${i.item} ${i.count}`).join(", ") : "no answer");

test(`dia1 reserves with the real model: z22a's room needs at 102.7 and 133.2, ${REPS} answers an arm and case`, { timeout: 30 * 60000 }, async (t) => {
  const llm = brainClient(loadBrainConfig());
  const rows: string[] = [];
  for (const c of CASES) {
    for (const arm of ARMS) {
      roomReserveKnobs.words = arm === "fix";
      roomReserveKnobs.check = arm === "fix" ? "on" : "off";
      let pickNamed = 0;
      let reserveNamed = 0;
      let made = 0;
      let freedSum = 0;
      let pickThrown = 0;
      let chars = 0;
      try {
        for (let r = 1; r <= REPS; r++) {
          const { bot, tossed } = fakeRoomBot(c.pieces, c.worn, c.dimension);
          forgetRoom(bot);
          const view = reserveViewOf(bot);
          let answer: RoomAnswer | null = null;
          let request: RoomRequest | null = null;
          let textChars = 0;
          const inner = new ModelRoomAdvisor({
            llm,
            signal: new AbortController().signal,
            context: () => CONTEXT,
            count: () => undefined,
            trace: (type, data) => {
              if (type === "brain_room") textChars = Number(data.chars ?? 0);
            }
          });
          const advisor: RoomAdvisor = {
            advise: async (req, signal) => {
              request = req;
              const outcome = await inner.advise(req, signal);
              answer = outcome.answer;
              return outcome;
            }
          };
          setRoomAdvisor(bot, advisor);
          const result = await makeRoom(ctxOf(bot), { asking: c.asking, want: c.want });
          setRoomAdvisor(bot, null);
          const got = answer as RoomAnswer | null;
          const picks = got ? got.items.filter((i) => i.item.endsWith("_pickaxe")).reduce((n, i) => n + i.count, 0) : 0;
          const cut = got ? reserveCheck(got, view).kept : [];
          const freed = result.freeAfter - result.freeBefore;
          pickNamed += picks > 0 ? 1 : 0;
          reserveNamed += cut.length > 0 ? 1 : 0;
          made += result.freeAfter >= c.want ? 1 : 0;
          freedSum += freed;
          pickThrown += tossed.some((x) => x.includes("_pickaxe")) ? 1 : 0;
          chars += textChars;
          const line = { case: c.id, arm, rep: r, named: said(got), reason: got?.reason.slice(0, 160) ?? "", reservesCut: cut, thrown: tossed, freed, made: result.freeAfter >= c.want, skipped: result.skipped ?? null, reservesShown: (request as RoomRequest | null)?.reserves?.lines.length ?? 0, chars: textChars };
          console.log(`MEASURE [dia1s] ${JSON.stringify(line)}`);
        }
      } finally {
        roomReserveKnobs.words = true;
        roomReserveKnobs.check = "on";
      }
      const row = `| ${c.id} | ${arm} | ${REPS} | ${pickNamed} | ${reserveNamed} | ${pickThrown} | ${made} | ${(freedSum / REPS).toFixed(1)} | ${Math.round(chars / REPS)} |`;
      rows.push(row);
      t.diagnostic(row);
    }
  }
  console.log(["| case | arm | answers | naming a pickaxe | naming a reserve under its want | a pickaxe thrown | room made | slots freed (mean) | request chars |", "| --- | --- | --- | --- | --- | --- | --- | --- | --- |", ...rows].join("\n"));
});
