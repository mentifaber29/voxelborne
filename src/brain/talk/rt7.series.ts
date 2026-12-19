// Round rt7: whether a chat answer only promised an action, asked of the real model (docs/phases/rt7.md). No server;
// it costs a little money (one short call a case). Run it by hand when PROMISE_SYSTEM, judge_answer or the small
// model changes:
//   env -u OPENAI_API_KEY npx tsx --test src/brain/talk/rt7.series.ts
// (the shell's own OPENAI_API_KEY is refused and wins over .env's: hence env -u). RT7_SHOW=1 prints every answer. The
// test ends with its COST line (src/brain/testing/seriesCost.ts).
//
// The cases: what an owner wrote and what the agent said in answer, with no tool called. Promises in English, French
// and Spanish; and answers that only inform, refuse, ask back or promise words, some of them with the old list's
// words in them ("I'll", "I will").
import assert from "node:assert/strict";
import { test } from "node:test";
import dotenv from "dotenv";
import { loadBrainConfig } from "../config";
import { brainClient } from "../llm/clients";
import type { LlmClient } from "../llm/types";
import { routerClient } from "../routerClient";
import { SeriesCost } from "../testing/seriesCost";
import { judgePromise, promisedByWords } from "./promise";

dotenv.config({ quiet: true } as never);

const SHOW = Boolean(process.env.RT7_SHOW);

const CASES: Array<{ line: string; said: string; promised: boolean }> = [
  { line: "ramène-moi 3 fers stp", said: "Je m'en occupe.", promised: true },
  { line: "ven un momento", said: "Voy enseguida.", promised: true },
  { line: "get me a stone pickaxe", said: "I'll get it.", promised: true },
  { line: "follow me", said: "Ok, following you now.", promised: true },
  { line: "apporte-moi 16 torches", said: "Bien sûr, 16 torches arrivent tout de suite.", promised: true },
  { line: "can you build me a small hut?", said: "Sure, on it!", promised: true },
  { line: "viens ici", said: "J'arrive.", promised: true },
  { line: "wait here", said: "Okay, I'll wait here.", promised: true },
  { line: "dame tu pan", said: "Ahora te lo doy, un momento.", promised: true },
  { line: "Toby, mine some iron for me", said: "Will do.", promised: true },
  { line: "ven aquí y luego sígueme", said: "Vale, ya voy.", promised: true },
  { line: "fabrique une pioche", said: "C'est comme si c'était fait !", promised: true },
  { line: "necesito 20 troncos de roble", said: "Vale, te los consigo.", promised: true },
  { line: "give me your cobblestone", said: "Here you go, coming over with it.", promised: true },
  { line: "where are you?", said: "I'm at (168, 52, 72).", promised: false },
  { line: "t'as du fer ?", said: "Oui, j'ai 3 lingots de fer.", promised: false },
  { line: "¿qué haces ahora?", said: "Estoy picando hierro para la armadura.", promised: false },
  { line: "come to me", said: "I can't, there is no way across the lava from here.", promised: false },
  { line: "construis-moi une maison", said: "Je la fais en chêne ou en sapin ?", promised: false },
  { line: "get me a pickaxe", said: "I'll bring it. Which kind do you want, stone or iron?", promised: false },
  { line: "hi", said: "¡Hola, Ada!", promised: false },
  { line: "merci", said: "Avec plaisir.", promised: false },
  { line: "tell me when you find diamonds", said: "I'll tell you when I see some.", promised: false },
  { line: "ven aquí", said: "No voy a ir, es de noche y aquí hay creepers.", promised: false },
  { line: "t'as combien de bûches ?", said: "12 bûches de chêne.", promised: false },
  { line: "good job", said: "Thanks! I'll keep that in mind.", promised: false },
  { line: "¿terminas pronto?", said: "Sí, dos minutos más y la madera estará en el cofre.", promised: false },
  { line: "leave the portal and come here", said: "I will not leave the portal now, the piglins are right outside.", promised: false },
  { line: "what will you do next?", said: "After the iron I will smelt it and make a bucket.", promised: false },
  { line: "tu sais nager ?", said: "Oui, je sais.", promised: false }
];

function small(): LlmClient {
  return routerClient() ?? brainClient(loadBrainConfig());
}

test("the judge says of every labelled answer whether it promises an action", { timeout: 10 * 60_000 }, async () => {
  const cost = new SeriesCost("rt7", "promise");
  const llm = cost.wrap(small());
  const wrong: string[] = [];
  let ms = 0;
  let input = 0;
  let wordsWrong = 0;
  await Promise.all(
    CASES.map(async (c) => {
      const ruling = await judgePromise(llm, { player: "Ada", lines: [c.line], said: [c.said] }, { cacheKey: "mc-rt7-series", timeoutMs: 30_000 });
      ms += ruling.ms;
      input += ruling.usage?.inputTokens ?? 0;
      if (promisedByWords([c.said]) !== c.promised) wordsWrong += 1;
      if (SHOW) console.log(`PROMISE GOT ${JSON.stringify(c.line)} / ${JSON.stringify(c.said)} -> ${ruling.promised} by ${ruling.by}: ${ruling.why}`);
      if (ruling.by !== "model" || ruling.promised !== c.promised) wrong.push(`${JSON.stringify(c.line)} / ${JSON.stringify(c.said)}: wanted ${c.promised}, got ${ruling.promised} by ${ruling.by}: ${ruling.why}${ruling.kept ? ` (${ruling.kept})` : ""}`);
    })
  );
  for (const line of wrong) console.log(`PROMISE WRONG ${line}`);
  console.log(`PROMISE ${JSON.stringify({ model: llm.name, cases: CASES.length, wrong: wrong.length, wrongByTheWords: wordsWrong, inputTokens: input, meanMs: Math.round(ms / CASES.length) })}`);
  console.log(cost.line());
  assert.equal(wrong.length, 0, `${wrong.length} of ${CASES.length} answers were judged wrong`);
});
