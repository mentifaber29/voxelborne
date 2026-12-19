// lan1 (chatSeen.ts, docs/phases/lan1.md): the bot's chat in a world where a player with an account plays, tried by hand.
// The project's own servers run in offline mode: nobody's line is signed there, and no server test can make a signed line
// (a chat key belongs to an account and is signed by the account's service). The server that has signed lines is a real
// game: a singleplayer world opened to LAN (Esc, Open to LAN, a port number), whose built-in server lets a bot in.
//
// What it does: a bot joins that world twice and asks in the chat for lines of its player.
//   part 1, the hook off (the line before lan1): after 3 signed lines it whispers to their writer and says a public line.
//     Expected: the server ends the connection ("Chat message validation failure"; the game's log names the index).
//   part 2, the hook on: the same. Expected: the bot stays. Then, once 21 signed lines came (the list of 20 has wrapped),
//     a public line again. Expected: the bot stays (the checksum is the window's).
// No model, no command but the whisper, no block touched. It takes the lock of the address it joins, as every job does, and
// joins as connectBot does (src/eval/runner.ts): the same hook from the join on, the version asked of the server unless
// MC_VERSION names one.
//
// Usage (the world open to LAN at the port named, its player in the game to type the lines):
//   npx tsx src/body/chatSeen.series.ts --port 25566
//   options: --host <host> (127.0.0.1), --name <bot> (SeenCheck), --wait <minutes a part waits for lines> (5),
//            --only off|on, --lines <signed lines before the whisper> (3), --no-ring (part 2 without its 21 lines)
// Exit code 0: part 1 was refused and part 2 was not (of the parts that ran); 1: anything else; 2: no signed line came;
// 3: another job holds the server.
import mineflayer, { type Bot } from "mineflayer";
import { ServerBusyError, tryAcquire } from "../server/lock";
import { serverForGamePort } from "../server/pool";
import { SEEN_WINDOW, chatSeenKnobs, keepChatSeen } from "./chatSeen";

interface Options {
  host: string;
  port: number;
  name: string;
  waitMs: number;
  only: "off" | "on" | null;
  lines: number;
  ring: boolean;
}

function usage(problem: string): never {
  console.error(`${problem}\nusage: npx tsx src/body/chatSeen.series.ts --port <port> [--host <host>] [--name <bot>] [--wait <minutes>] [--only off|on] [--lines <n>] [--no-ring]`);
  process.exit(1);
}

function parse(argv: string[]): Options {
  const options: Options = { host: "127.0.0.1", port: NaN, name: "SeenCheck", waitMs: 5 * 60_000, only: null, lines: 3, ring: true };
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i]!;
    const value = (): string => argv[++i] ?? usage(`${flag} needs a value`);
    if (flag === "--port") options.port = Number(value());
    else if (flag === "--host") options.host = value();
    else if (flag === "--name") options.name = value();
    else if (flag === "--wait") options.waitMs = Number(value()) * 60_000;
    else if (flag === "--lines") options.lines = Number(value());
    else if (flag === "--no-ring") options.ring = false;
    else if (flag === "--only") {
      const which = value();
      if (which !== "off" && which !== "on") usage(`--only takes off or on, got ${which}`);
      options.only = which;
    } else usage(`unknown option ${flag}`);
  }
  if (!Number.isInteger(options.port) || options.port < 1 || options.port > 65535) usage("--port <the port the world is open at> is needed");
  if (!/^\w{1,16}$/.test(options.name)) usage(`a player name has 1 to 16 letters, digits or _, got ${options.name}`);
  if (!(options.waitMs > 0)) usage("--wait takes minutes");
  if (!Number.isInteger(options.lines) || options.lines < 1 || options.lines > SEEN_WINDOW) usage(`--lines takes 1 to ${SEEN_WINDOW}`);
  return options;
}

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
const say = (line: string): void => console.log(`${new Date().toISOString().slice(11, 19)} ${line}`);
const text = (reason: unknown): string => (typeof reason === "string" ? reason : JSON.stringify(reason));

interface Step {
  what: string;
  /** Whether the server kept the connection; null for a step that was not reached. */
  stayed: boolean | null;
  note: string;
}

interface PartResult {
  hook: boolean;
  signed: number;
  unsigned: number;
  steps: Step[];
}

function join(o: Options): Promise<Bot> {
  return new Promise((resolve, reject) => {
    const version = (process.env.MC_VERSION ?? "").trim() || "auto";
    const bot = mineflayer.createBot({ host: o.host, port: o.port, username: o.name, auth: "offline", ...(version !== "auto" ? { version } : {}) });
    // The hook every agent's bot gets at its join; the knob decides whether it acts.
    keepChatSeen(bot);
    const timer = setTimeout(() => {
      bot.end();
      reject(new Error(`no spawn on ${o.host}:${o.port} within 30 s`));
    }, 30_000);
    const fail = (error: Error): void => {
      clearTimeout(timer);
      reject(error);
    };
    bot.once("spawn", () => {
      clearTimeout(timer);
      resolve(bot);
    });
    bot.once("kicked", (reason) => fail(new Error(`kicked while joining: ${text(reason)}`)));
    bot.once("error", (error) => fail(new Error(`cannot join ${o.host}:${o.port}: ${error.message}`)));
    bot.once("end", (reason) => fail(new Error(`connection ended before spawn: ${reason}`)));
  });
}

async function part(o: Options, hook: boolean, title: string): Promise<PartResult> {
  chatSeenKnobs.enabled = hook;
  const result: PartResult = { hook, signed: 0, unsigned: 0, steps: [] };
  say(`${title}: joining ${o.host}:${o.port} as ${o.name}`);
  const bot = await join(o);
  say("  joined");
  let gone: string | null = null;
  bot.on("kicked", (reason) => {
    gone = `the server ended the connection: ${text(reason)}`;
  });
  bot.on("end", (reason) => {
    gone ??= `the connection ended: ${String(reason)}`;
  });
  bot.on("error", (error) => say(`  (error: ${error.message})`));

  const own = (bot._client as unknown as { uuid?: string }).uuid;
  let last: Buffer | null = null;
  let writer: string | null = null;
  bot._client.on("player_chat", (packet: { signature?: Buffer; senderUuid?: string }) => {
    // The bot's own lines come back too, without a signature.
    if (packet.senderUuid === own || packet.senderUuid === bot.player?.uuid) return;
    const signature = packet.signature;
    if (!Buffer.isBuffer(signature) || signature.length === 0) {
      result.unsigned += 1;
      return;
    }
    if (last !== null && last.equals(signature)) return;
    last = signature;
    result.signed += 1;
    writer = Object.values(bot.players).find((p) => p.uuid === packet.senderUuid)?.username ?? writer;
    say(`  signed line ${result.signed}`);
  });

  /** Waits until `n` signed lines came; false when the connection is gone or the time is over. */
  const lines = async (n: number, ask: string): Promise<boolean> => {
    const until = Date.now() + o.waitMs;
    let asked = 0;
    while (result.signed < n && gone === null && Date.now() < until) {
      // Asked again every 90 s while no line came at all. Never between lines: a public line tells the server the count,
      // and the case is the count lost at the whisper.
      if (ask && result.signed === 0 && Date.now() - asked > 90_000) {
        bot.chat(ask);
        asked = Date.now();
      }
      await sleep(250);
    }
    return result.signed >= n && gone === null;
  };

  /** Does `act`, then watches whether the server keeps the connection. */
  const step = async (what: string, act: () => void, ms = 6000): Promise<boolean> => {
    act();
    const until = Date.now() + ms;
    while (gone === null && Date.now() < until) await sleep(100);
    const stayed = gone === null;
    result.steps.push({ what, stayed, note: stayed ? `connected ${ms / 1000} s later` : gone! });
    say(`  ${what}: ${stayed ? "the bot stays" : gone}`);
    return stayed;
  };

  const ask = `Chat check, ${title}. Please type ${o.lines} lines into the chat${hook ? "" : " (the bot is expected to be kicked then)"}.`;
  if (!(await lines(o.lines, ask))) {
    result.steps.push({ what: `${o.lines} signed lines`, stayed: null, note: gone ?? `${result.signed} signed and ${result.unsigned} unsigned lines came in ${Math.round(o.waitMs / 60_000)} minutes` });
    say(`  ${result.steps.at(-1)!.note}`);
  } else {
    if (writer) await step("a whisper to the lines' writer", () => bot.whisper(writer!, "chat check: a whisper"), 1500);
    else result.steps.push({ what: "a whisper to the lines' writer", stayed: null, note: "the writer's name is not known: no whisper" });
    let stayed = gone === null && (await step("a public line after the whisper", () => bot.chat("chat check: a public line after the whisper")));
    if (stayed && hook && o.ring) {
      const most = SEEN_WINDOW + 1;
      const what = `a public line after ${most} signed lines`;
      stayed = await step("a public line that asks for more", () => bot.chat(`Still here. Now ${most - result.signed} more lines please, any text: the list of ${SEEN_WINDOW} has to wrap.`), 1500);
      if (stayed && (await lines(most, ""))) await step(what, () => bot.chat("chat check: a public line past the list of 20"));
      else if (stayed) result.steps.push({ what, stayed: null, note: gone ?? `${result.signed} of ${most} signed lines came` });
    }
  }
  if (gone === null) {
    if (result.steps.every((s) => s.stayed !== false)) bot.chat(`Chat check, ${title}: done, the bot leaves.`);
    await sleep(500);
    bot.quit();
    await sleep(500);
  }
  return result;
}

async function main(): Promise<void> {
  const o = parse(process.argv.slice(2));
  const lock = tryAcquire({ host: o.host, port: o.port, server: serverForGamePort(o.port) }, `series chatSeen as ${o.name}`);
  if (lock instanceof ServerBusyError) {
    console.error(lock.message);
    process.exit(3);
  }
  const hooks = o.only === "off" ? [false] : o.only === "on" ? [true] : [false, true];
  const results: PartResult[] = [];
  try {
    for (const [i, hook] of hooks.entries()) {
      // A moment after a kick: the server takes the name again once the old connection is gone.
      if (i > 0) await sleep(3000);
      const result = await part(o, hook, `part ${i + 1} of ${hooks.length} (the hook ${hook ? "on" : "off"})`);
      results.push(result);
      // Nobody typed: the next part would only wait as long again.
      if (result.signed < o.lines) break;
    }
  } finally {
    lock.release();
  }

  console.log("");
  let code = 0;
  for (const r of results) {
    console.log(`the hook ${r.hook ? "on" : "off"}: ${r.signed} signed lines, ${r.unsigned} unsigned`);
    for (const s of r.steps) console.log(`  ${s.what}: ${s.stayed === null ? "not reached" : s.stayed ? "the bot stayed" : "REFUSED"} (${s.note})`);
    const said = r.steps.filter((s) => s.what.startsWith("a public line after"));
    if (r.signed < o.lines) code = 2;
    else if (r.hook ? r.steps.some((s) => s.stayed === false) || said.length === 0 : !said.some((s) => s.stayed === false)) code ||= 1;
  }
  console.log(code === 0 ? "as expected" : code === 2 ? "no signed line came: is the world's player in the game, with an account's chat key?" : "NOT as expected");
  process.exit(code);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
