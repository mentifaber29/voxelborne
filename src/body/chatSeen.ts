// lan1 (docs/phases/lan1.md), the owner on 2026-12-11, of the agent in a singleplayer world opened to LAN: "joining
// works and a few chats too, briefly, but then it fails because the server somehow checks every message in the chat for
// whether it is a valid account or something, and the bot then gets thrown out again shortly after joining".
// The game's own log of such a try (2026-12-07): "Failed to validate message acknowledgements from AgentBot_1: Last seen
// update acknowledged unknown or previously ignored message at index 17", then "lost connection: Chat message validation
// failure".
//
// No account is checked there. Since 1.19.3 a client tells the server with every chat line which of the last 20 SIGNED
// lines it has seen: how many came since it last said so (the offset), one bit for each of the 20, and since 1.21.5 a
// checksum over their signatures. The server keeps the same list for each player and ends the connection when the two
// differ. A line is signed when its writer has a Minecraft account's chat key. On the project's own servers (offline mode)
// nobody has one, the list stays empty and nothing can differ: that is why this never showed in a run. In a singleplayer
// world opened to LAN the owner is a player with an account, every line they type is signed, and the bot has to keep the
// list right.
//
// The bot's protocol library (minecraft-protocol 1.68.0, the newest; its src/client/chat.js) keeps it wrong in two places:
//   - A whisper is a command (`/tell`), and a client without a key sends it in the packet that carries no list
//     (chat_command). The library zeroes its count of lines not yet told all the same. The next public line then names an
//     offset that is too small, and its bits name lines the server's window does not hold: the refusal above, at index 17
//     after three signed lines.
//   - Its checksum walks the ring of 20 in the order they are stored, the bits in the order the lines came. The two are the
//     same until the ring wraps. From the 21st signed line on the checksum is taken over another order, and unless the two
//     bytes happen to agree the server ends the connection ("Checksum mismatch on last seen update: the client and server
//     must have desynced").
//   - It counts a signature that comes twice in a row twice, the server once (not seen in a game: named for the list).
//
// The rule here: the list is kept in this module as the game's client keeps it (SeenMessages), and what leaves the client
// carries this list. The three fields of a chat line are written anew, the acknowledgement that goes alone (after more than
// 64 lines) is this module's, and the library's own is held back. A command that carries no list leaves the count as it is.
// Nothing else of a packet is touched. A client that signs what it says (an account's key: never this project's bots, which
// join with auth "offline") is left to the library whole, since its signatures cover the library's list.
//
// The server's side of the rule is the 1.21.11 game's, as its built-in server (the one a LAN world runs on) keeps it. It is
// written out in chatSeen.test.ts, which runs the library's own chat code against it with this module off and on. For the
// round the same talks were also checked against the game, and the owner's case was played in the owner's world with
// chatSeen.series.ts (docs/phases/lan1.md): refused at index 17 with the module off, taken with it on.
//
// Known limits: a line the server takes back (hide_message) stays in the list and is acknowledged, which the server's rule
// allows; the game's own client leaves one out that it had not told yet.
import type { Bot } from "mineflayer";

export const chatSeenKnobs = {
  /** Off: what the library wrote goes out as it is (the line before lan1). */
  enabled: true
};

/** The lines a client acknowledges at once: the server's window. */
export const SEEN_WINDOW = 20;
/** More lines than this not yet told, and the count goes alone, as the game's client sends it. */
export const ACK_AFTER = 64;

export interface SeenUpdate {
  /** Signed lines that came since the server was last told. */
  offset: number;
  /** One bit for each line of the window, the oldest first, as the packet's three bytes. */
  acknowledged: Buffer;
  /** The low byte of the hash over the acknowledged signatures. Never 0: that would tell the server not to check. */
  checksum: number;
}

/**
 * The checksum of a list of signatures as the game computes it: Java's Arrays.hashCode over each signature's bytes (signed,
 * in 32-bit arithmetic), the same sum over those, its low byte, and 1 where that is 0.
 */
export function seenChecksum(signatures: readonly Uint8Array[]): number {
  let sum = 1;
  for (const signature of signatures) {
    let hash = 1;
    for (const byte of signature) hash = (Math.imul(31, hash) + ((byte << 24) >> 24)) | 0;
    sum = (Math.imul(31, sum) + hash) | 0;
  }
  const low = sum & 0xff;
  return low === 0 ? 1 : low;
}

/** A client's list of the signed lines it has seen, as the game's own client keeps it. */
export class SeenMessages {
  private readonly ring: (Buffer | null)[] = new Array<Buffer | null>(SEEN_WINDOW).fill(null);
  /** Where the next line goes: the oldest place of the ring. */
  private tail = 0;
  private notTold = 0;
  private last: Buffer | null = null;

  /** A signed line came. False for the signature that came last already: the server counts that one once too. */
  add(signature: Buffer): boolean {
    if (this.last !== null && this.last.equals(signature)) return false;
    this.last = signature;
    this.ring[this.tail] = signature;
    this.tail = (this.tail + 1) % SEEN_WINDOW;
    this.notTold += 1;
    return true;
  }

  /** Lines that came since the server was last told. */
  get owed(): number {
    return this.notTold;
  }

  /** The count for an acknowledgement that goes alone. */
  takeOwed(): number {
    const count = this.notTold;
    this.notTold = 0;
    return count;
  }

  /** What a chat line carries: the count, and every line of the window as seen. */
  update(): SeenUpdate {
    const offset = this.takeOwed();
    let bits = 0;
    const signatures: Buffer[] = [];
    for (let i = 0; i < SEEN_WINDOW; i++) {
      const signature = this.ring[(this.tail + i) % SEEN_WINDOW];
      if (!signature) continue;
      bits |= 1 << i;
      signatures.push(signature);
    }
    return { offset, acknowledged: Buffer.from([bits & 0xff, (bits >> 8) & 0xff, (bits >> 16) & 0xff]), checksum: seenChecksum(signatures) };
  }
}

/** What this module needs of the protocol client: its packets in, its packets out, and whether it has a key to sign with. */
export interface SeenClient {
  write: (name: string, params: Record<string, unknown>) => void;
  on: (event: string, listener: (packet: Record<string, unknown>) => void) => unknown;
  profileKeys?: unknown;
  _session?: unknown;
}

const LISTS = new WeakMap<object, SeenMessages>();

/** A client that signs what it says: the library's own list is inside its signatures, so it stays the library's. */
const signs = (client: SeenClient): boolean => Boolean(client.profileKeys && client._session);

/**
 * Keeps the list for this client from now on and writes it into what the client sends. Once a client: a second call returns
 * the list the first made.
 */
export function installChatSeen(client: SeenClient): SeenMessages {
  const known = LISTS.get(client);
  if (known) return known;
  const seen = new SeenMessages();
  LISTS.set(client, seen);
  const next = client.write.bind(client);
  client.on("player_chat", (packet) => {
    const signature = packet?.signature;
    // A line without a signature (a player without a key: every line on an offline server) is on nobody's list.
    if (!Buffer.isBuffer(signature) || signature.length === 0) return;
    if (!seen.add(signature)) return;
    if (chatSeenKnobs.enabled && !signs(client) && seen.owed > ACK_AFTER) next("message_acknowledgement", { count: seen.takeOwed() });
  });
  client.write = (name, params) => {
    if (!chatSeenKnobs.enabled || signs(client)) {
      next(name, params);
      return;
    }
    // The library's own count, which loses lines at every whisper: this module's went when it was due.
    if (name === "message_acknowledgement") return;
    if (name === "chat_message") {
      const { offset, acknowledged, checksum } = seen.update();
      next(name, { ...params, offset, acknowledged, checksum });
      return;
    }
    next(name, params);
  };
  return seen;
}

/** The same for a bot, from its join on (connectBot). */
export function keepChatSeen(bot: Bot): SeenMessages {
  return installChatSeen(bot._client as unknown as SeenClient);
}
