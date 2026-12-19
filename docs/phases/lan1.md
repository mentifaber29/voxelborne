# lan1: a bot stays in a singleplayer world opened to LAN: the signed chat lines it has seen, told as the game's client tells them

2026-12-11. The owner, after doc3 had written "not tried" into the guide: "yes, opened on 25566, I had already
tested it before. joining works and a few chats briefly too, but then it fails because the server somehow checks
every message in the chat for whether it's a valid account or something, and the bot is then thrown out again
shortly after joining. check that".

## The case

The owner's game kept the log of that earlier try (`logs/2026-12-07-1.log.gz` of the client, the built-in server's
lines in it):

```text
[User Authenticator #1/WARN]: Failed to verify username but will let them in anyway!
[User Authenticator #2/WARN]: Failed to verify username but will let them in anyway!
[Netty Kqueue IO #2/ERROR]: Failed to validate message acknowledgements from AgentBot_1: Last seen update acknowledged unknown or previously ignored message at index 17
[Server thread/INFO]: AgentBot_1 lost connection: Chat message validation failure
```

The first two lines are doc3's finding come true: the built-in server lets a player in whose account it could not
check. The last two are the kick, 44 seconds after the second join.

**No account is checked there.** Since 1.19.3 a client tells the server, with every chat line it sends, which of
the last 20 *signed* lines it has seen: how many came since it last said so (the offset), one bit for each of the
20, and since 1.21.5 a checksum over their signatures. The server keeps the same list for each player and ends the
connection when the two differ. A line is signed when its writer has a chat key, which belongs to an account.

- On the project's own servers (offline mode) nobody has a key, no line is signed, both lists stay empty, and
  nothing can differ. That is why no run ever showed this.
- In a singleplayer world opened to LAN the owner is a player with an account: every line they type is signed, and
  from the first one on the bot has to keep its list right.

**The server's rule**, as the 1.21.11 game behaves:

- The list of one player: 20 empty places at first (the connection makes it with 20). A signed line sent to the
  player is added as pending unless it is the signature added last. The window moves on by an offset, which may be
  at most the list's length less 20 ("Advanced last seen window by N messages, but expected at most M"). An update
  applies the offset, then for each of the 20 places a set bit on an empty place is refused ("Last seen update
  acknowledged unknown or previously ignored message at index N"), an unset bit on a place acknowledged before is
  refused, an unset bit on a pending place empties it; then the checksum.
- The checksum starts at 1 and folds in each acknowledged signature's bytes the way Java hashes a list; its low
  byte is the checksum, 1 in place of 0. A checksum of 0 in the packet is not checked.
- The connection uses the list in three places: an update at a chat line and at a signed command, an offset at the
  acknowledgement that goes alone, an add wherever a signed line is sent to the player. A command without
  signatures does not touch it.
- A singleplayer world's built-in server does not ask its players to sign: an unsigned line and an unsigned
  `/tell` are taken there.

**The bot's library** (minecraft-protocol 1.68.0, the newest on the registry, of 2026-08-27; mineflayer 4.39.0)
keeps the list in `src/client/chat.js` and keeps it wrong in three places:

1. **A whisper loses the count.** `bot.whisper` is the command `/tell`. A client without a key sends it as
   `chat_command`, a packet that carries the command and no list, and the library sets its count of lines not yet
   told to 0 all the same (`client._lastSeenMessages.pending = 0`, line 426). The next public line names an
   offset that is too small, while its bits name lines the server's window has not moved to. After three signed
   lines that is index 17: the owner's log.
2. **The checksum follows the ring, not the window.** `computeChatChecksum` (`src/datatypes/checksums.js`) walks
   the array of 20 in the order it is stored, `getAcknowledgements` sets the bits in the order the lines came.
   The two are the same until the ring wraps at the 21st signed line. After that the checksum is another
   order's; whether its byte differs depends on the signatures (31 has the order 8 modulo 256, so part of a
   rotation cancels out: of two talks tried, one was refused and one passed by an even count of odd hashes).
3. **A signature twice in a row is counted twice**, by the server once. Not seen in a game; a refusal by the rule.

Its handler of `hide_message` also rebuilds the list with `map`, which loses the count and the ring's place; the
game's own server never sends that packet.

## The change

- **`src/body/chatSeen.ts`**, new. `SeenMessages` is the list as the game's client keeps it: a ring of 20, the
  count of lines not yet told, the signature that came last counted once. `installChatSeen(client)` listens for
  `player_chat` and wraps the client's `write`: the three fields of a `chat_message` (offset, bits, checksum) are
  written anew from this list, the acknowledgement that goes alone after more than 64 lines is this module's and
  the library's own is held back, a command leaves the count as it is, and nothing else of any packet is touched.
  A client that signs what it says is left to the library whole (its signatures cover the library's list; no bot
  of the project signs). `chatSeenKnobs.enabled` off: every packet as the library wrote it.
- **`connectBot`** (`src/eval/runner.ts`) installs it at the join, so every agent's bot has it: `npm run agent`,
  a team, sub-agents in worker processes, an eval's bots.
- **`src/body/chatSeen.test.ts`**, new: the server's rule written out (`ServerWindow`), the library's own chat
  code run against it with the hook off, absent and on, every packet read back through the library's serializer.
- **`src/body/chatSeen.series.ts`**, new: the try in a real game, by hand. A bot joins a world opened to LAN
  twice and asks its player for lines: with the hook off it whispers and speaks after 3 signed lines and is
  expected to be kicked; with the hook on it is expected to stay, also after 21 signed lines.
- **The guide.** `guide/worlds-and-servers.md` has a section on a singleplayer world opened to LAN (the port, the
  settings for other players, the command); the note in `guide/getting-started.md` that doc3 wrote points to it
  instead of "was not tried". `AGENTS.md`: the body's topic table, the tests' table, the known gaps.

## Decided on the way

- **A hook in the project's code, not a patch of the library.** The repository has no patch mechanism, and a
  changed `node_modules` would be gone at the next install. The body already wraps the client's `write` for the
  bot's looks (`cosmetics.ts`) and reads packets anew where the library reads them wrong (`motionFix.ts`).
- **The list kept anew, not the library's count mended.** Putting the count back after a command would have
  fixed the first fault alone; the checksum needs the window's order, and the repeat its own rule. One list, the
  one the game's client keeps, is less than three mends.
- **The test fails when the library is fixed.** The first two cases assert the refusals of the library alone. A
  library that keeps its list right fails them, and the comment there says that the module may go then.
- **Narrow.** Only `connectBot`. The scripted player of the evals, the builder of admin mode, the arena's bots and
  the tools make their bots themselves; they play on the project's servers, where no line is signed.
- **The series needs a person.** No server test can make a signed line: the key is signed by the account's
  service, and a test server has no account. So the game's part is a series for a world with its player in it.

## Checked

- `src/body/chatSeen.test.ts`: 10 of 10. With the hook off and with nothing installed the owner's case is
  refused at index 17 and the 25 lines at the checksum; with it on nothing is refused, a drawn talk of 4,000
  steps included (lines, repeats, whispers, public lines, silences of 70 lines), and after every public line the
  server holds as seen the last 20 lines heard. On a server where no line is signed a chat line goes out byte for
  byte as before.
- **Checked against the game.** For the round the same talks were checked against the 1.21.11 game's own handling
  of the list (a scratch program, nothing of it kept). Library alone and hook off: "Last seen update acknowledged unknown or
  previously ignored message at index 17" for the owner's case, "Checksum mismatch on last seen update: the
  client and server must have desynced" after 25 lines, "Advanced last seen window by 2 messages, but expected at
  most 1" for a repeat. Hook on: every update taken and read to its last byte: 846 public lines and 82 counts
  alone in the drawn talk. `ServerWindow` refused and took the same.
- **In the owner's world**, open to LAN at 25566 on macOS, with `src/body/chatSeen.series.ts`. A first start
  found nobody at the game: the bot joined (the game: "Failed to verify username but will let them in anyway!",
  "SeenCheck joined the game"), said three unsigned lines in four minutes and stayed; no signed line came, exit
  code 2. The second start, the owner typing (24 signed lines in all), exit code 0:
  - **Part 1, the hook off.** Joined; three signed lines; a whisper to the owner, the bot stays; a
    public line, and the server ends the connection at once (`multiplayer.disconnect.chat_validation_failed`),
    19 seconds after the join. The game's log: "Failed to validate message acknowledgements from SeenCheck: Last
    seen update acknowledged unknown or previously ignored message at index 17", then "SeenCheck lost
    connection: Chat message validation failure". The log of 2026-12-07 again, line for line.
  - **Part 2, the hook on.** Joined again four seconds after that; three signed lines; the whisper; the public line, and the bot is
    connected six seconds later; a public line that asks for more; 18 more signed lines, 21 in all, so the list
    of 20 has wrapped; a public line, and the bot stays; it says that it leaves and leaves by itself ("lost
    connection: Disconnected"). No refusal in the game's log, and five public lines of the bot in it, four of
    them said after signed lines had come.
  - Not seen in the game: the checksum's refusal without the hook (part 1 ends at the first fault). That one
    stands on the check against the game's own handling (above).
- `npm run typecheck`: clean. `npm test`: 5,305 tests, 5,298 pass, 4 skipped, 3 fail: the supervisor's three
  known ones on macOS (`supervisor.test.ts`, `programs.test.ts`, `boxControl.test.ts`); none names anything of this
  round. `src/core/guide.test.ts` and `src/core/setupSkill.test.ts`: 16 of 16. `npm run build` in `guide/`:
  passes, the new section and the note's link to it are in the built pages.

## Open

- **The agent itself.** Within this round no agent was started in such a world: not with a model, not through
  `npm run up` and the box. What was read, not run: `npm run up` uses what answers at the port, the box's forwarder
  passes 25565 and 25566 on. A LAN world has no console (no build aids), is there only while its player has it
  open, and has to be opened to LAN again at each start of the world; an agent whose connection ended does not
  join again. The same day the owner and then round lan2 started agents there, through `npm run up` and the
  box: four starts, none kicked ([`lan2.md`](lan2.md)).
- **The library.** Its three faults are not reported to its project; that is the owner's to say.
- **Other versions.** The rule is 1.21.11's. The module writes the same three fields for every version that has
  them and was run on none but this one.
- The series' bot left a player named `SeenCheck` in the owner's world (a file of the world's player data).
