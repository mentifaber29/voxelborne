# doc3: Getting started says where the agent plays; a singleplayer world opened to LAN is "not tried", not "does not work"

2026-12-11. The owner, on 2026-12-10: "and there's no easy way to let my agent run in singleplayer with an
opened port too, without installing any mods?". The coding agent
answered from memory that there is none: a singleplayer world opened to LAN checks every player's account, the bot
has none, and it would be refused. It said that it had not tried. The owner then: "also add a highlighted note to
getting started in the docs that says that a singleplayer world where the port is opened doesn't work, and that
a server is needed, which you then have to join in multiplayer".

## The case

The sentence was looked at before it went into the guide, and it does not hold.

- **The game.** As the 1.21.11 game behaves, a server finishes a login on its own. When the session service knows of
  no join for the name, the server asks one thing: whether the world has a player of its own, which only a
  singleplayer world's built-in server has (from its start). Yes, and the player is let in under an offline profile,
  with the warning "Failed to verify username but will let them in anyway!". No, and the player is disconnected
  (`multiplayer.disconnect.unverified_username`). The same question decides when the session service cannot be
  reached. So a dedicated server in online mode refuses a player without an account, and a singleplayer world lets
  one in.
- **The bot.** It joins with `auth: "offline"` wherever the code makes one. Its protocol library sets
  `haveCredentials` only with an account; at a server's encryption request without one it answers and goes on, with
  a debug line that the login "will probably fail" (`node_modules/minecraft-protocol/src/client/encrypt.js`).
- **Others.** Mindcraft, another agent on Mineflayer, has this as its ordinary way: its README tells the user to
  start a world and open it to LAN at a port, names versions up to 1.21.11, asks for an account only for "online
  servers", and names no mod (read on 2026-12-11 by a sub-agent of the coding agent).
- **The project.** `npm run up` uses whatever takes a connection at the game port (`listening` in
  `src/server/ensureServer.ts`: "a Minecraft server answers at ... and is used as it is"), and the box's forwarder
  passes every pool server's ports on to the PC (`src/container/portForward.ts`). The game's Open to LAN screen has
  a field for the port (1024 to 65535); left empty, the port is a random one.

So, on paper: a singleplayer world opened to LAN **at a pool server's game port** is a server the agent joins:
25565 with the project's server down, or 25566 beside it with `npm run up -- --server 2`. Opened the usual way, at
a random port, it is never looked at: with nothing at the game port `npm run up` starts the project's own server,
and the agent is there. That is what "does not work" looks like to a user, and it is a matter of the port, not of
the account.

Nothing of this was tried in a game.

## The change

- `guide/getting-started.md`, under "Before you start", a note: the agent plays on a Minecraft server, not in a
  singleplayer world; `npm run up` starts that server, and one plays with the agent by joining it under Multiplayer;
  opening a singleplayer world to LAN instead was not tried.
- `AGENTS.md`, known gaps, the paragraph on the server of `npm run up`: what the game does with such a login, and that
  no bot joined such a world.
- The setup skill is unchanged: what a first start needs is the same.

## Decided on the way

- **The note says less than the owner asked for.** "Does not work" would have been a false sentence on the first
  page a user reads, about a way another project of this kind tells its users to go. "Not tried" is what is known.
  What the guide says after a try is the owner's to say.
- **No how-to for the LAN way.** Getting started is the one way that was run; a way nobody tried does not go into
  it on a reading of code.
- **`guide/worlds-and-servers.md` stays.** "A server of your own" names offline mode as what such a server needs.
  That holds for a dedicated server; a world opened to LAN needs none. The sentence waits for the try.

## Checked

- `src/core/guide.test.ts` and `src/core/setupSkill.test.ts`: 16 of 16.
- `npm run build` in `guide/`: passes, and the built page has the note as a note box.
- `npm run typecheck`: clean.
- `npm test`: 5,291 tests, 5,283 pass, 4 skipped, 4 fail: the supervisor's three known ones on macOS and
  `lavaHandover10z`, the timing test that fails inside the whole run, as in toby1's run. None names anything of
  this round.
- Not run: a bot joining a world opened to LAN, the thing itself.

## Open

- **The try.** With the project's server down (`npm run server:down`): the world opened in the 1.21.11 client, Open
  to LAN with the port 25565, then `npm run up`. Before the agent, a bot that only joins and leaves tells whether
  the login goes as described. The owner's one singleplayer world on this Mac was last saved with 1.21.11, so it fits.
- **What a LAN world is not.** It is there only while the game has the world open, and it has no console for the
  build aids. The built-in server is said to hold 8 players (from memory, not checked). The agent's memory knows it as
  a world of its own.
- **The owner's own player.** In a LAN world the owner is the world's own player, with inventory and place. On the
  project's server, the other way that was offered (the world copied to `server-data/world`), the owner is an
  offline player without them.
