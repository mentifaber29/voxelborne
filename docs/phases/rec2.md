# Round rec2: a piece of a recording that begins in a boss fight gets the boss bar it lacks

The owner, 2026-12-16, while recording the sound of tobycm9's run 13 (the run that killed the dragon) in
ReplayMod's viewer: the replay of the last piece "crashed just as he wanted to attack the dragon".

## The case

Run `vb-tobycm9-13-toby` was recorded in six pieces of 30 minutes (`EVAL_RECORD=players`,
`EVAL_RECORD_PIECE=30m`; the owner's copies of all six pieces). The client's log
(`logs/latest.log`; the same again after a jump on the timeline) says that the client failed to handle a
boss event packet and disconnected: setting a bar's progress failed with a null pointer, because the bar
was not in the client's map of bars, and the client ended the replay with "Network Protocol Error". The
pieces read with minecraft-protocol's deserializer (no failure in either):

- Piece 5: the respawn into `minecraft:the_end` at 18:48.26 and at 18:48.38 the add (action 0) of bar
  `7be28437-48cb-42af-a2bb-f6e3eba2a3d7`, title `entity.minecraft.ender_dragon`, health 1, colour 0,
  dividers 0, flags 6; health changes between 0.95 and 1 later in the piece.
- Piece 6: its login in the End at 0:00.02, no add of that bar, and its first health change (0.97) at
  13:06.10, then 0.91 to 0 until 20:12.80, the remove at 20:22.75. The replay broke thirteen minutes
  into the piece.

## The cause

ServerReplay 3.3.1 (with its library arcade-replay 0.8.1-beta.37, the versions the pool's servers run)
begins every piece after the first as a new join of the player it records: the login, the world's info
(time, weather, the world border), the scoreboard, the effects, the player list, and of the boss bars only
the ones `/bossbar` makes. The game's own boss bars (the dragon's fight, a wither, a raid) are not sent
again; the mod's own handling of boss bars is for its chunk recordings. The client keeps its bars in a map by id: an add puts a
bar in, a remove takes it out (nothing happens for one it does not know), and every other change looks it up
and throws for one it does not know. So any piece that begins while such a bar is shown breaks at the bar's
first change after: in the viewer and in a render alike.

## The change

`src/server/replayPieces.ts`:

- Reads a piece's `recording.tmcpr` record by record (time, length, packet), following the state from the
  configuration to play; only boss bar packets are read whole (minecraft-protocol, the version the piece's
  `metaData.json` names), the rest by their packet id alone.
- A piece's end: the bars it added and did not remove, each with its last title, health, colour, style and
  flags.
- The pieces of a player's recording are ordered by their start (`metaData.json`'s `date`); a piece that
  follows the one before within 30 s of its end (`FOLLOWS_WITHIN_MS`: a restart; a new join is answered by
  the server's own adds) gets, right after its login and at the login's time, an add for each bar the piece
  before ended with that it does not add itself before any other packet of that bar. The add is written by
  minecraft-protocol's serializer; for the dragon's bar it is byte for byte the 70 bytes the server sent in
  piece 5.
- The zip is written again with its entries in their order, the others as they were stored, the recording
  deflated anew with its CRC. ArcadeReplay's `recording.tmcpr.crc32` says `invalid` and stays so; the
  metadata stays as it was. A piece that needs nothing is not written, and a second mending writes nothing.
- `tidyTestServer` (`src/server/testServers.ts`) mends the recordings it keeps beside a run's world, after
  keeping them. On a cloud VM the eval's release runs before `run.sh` copies the run's directory to the
  bucket for the last time; that copy (`gcloud storage rsync`) replaces the pieces the VM copied while it
  ran. A failed mending is the release's problem in words and keeps everything.
- For a recording of before: `npx tsx src/server/replayPieces.ts [--dry-run] [--out <dir>] <piece.mcpr |
  directory>...`; with `--out` the mended pieces are written there under their own names and the files given
  stay as they are.

## Tests and checks

- `src/server/replayPieces.test.ts` (9 tests): the add written as the server sent it; a piece's end with
  title, style, flags and a removed bar; the add right after the login and nothing else changed; nothing for
  a bar the piece adds itself; whole files mended in place in the order of their start, read again with the
  overlay's own zip reader; a new join not mended; `--out` and `--dry-run`; a file that is no zip left as it
  is; the release that keeps a world mends the recordings beside it.
- `npm run typecheck`, `npm test`.
- Run 13's six pieces: pieces 1 to 5 nothing to add, piece 6 the dragon's bar at 100 % (its last health at the
  end of piece 5). The mended piece passes `unzip -t`; read again it has the add right after its login and no
  change of a bar the client is not told of; its recording differs from the original by those 78 bytes
  alone; a second mending of pieces 5 and 6 adds nothing. 1.8 s for the six pieces on the Mac.
- The mended piece was given to the owner as a copy beside the original; whether ReplayMod
  plays it past 13:06 is the owner's test, not seen by this round.

## Open

- A wither's or a raid's bar was not seen in a recording: the same code reads them, no run had one.
- A cloud run taken away keeps the pieces its VM copied, unmended; `npm run cloud -- fetch` mends nothing.
  Such a run is started again from nothing and its recording is seldom wanted; the command above mends it.
- A return to the configuration phase inside a piece is taken as keeping the client's bars (never seen in a
  run; a bar wrongly carried shows until the server removes it, a bar wrongly dropped would end the replay).
- Upstream: the mod could send again, at a piece's start, every boss bar the player sees; not
  asked of its author.
