# sea1: a stronghold's start under open sea: down at its column through a hole dug from a door's air and roofed

Round of 2026-12-17, on `main` at 736fe9da, a session started by the coordinating session while the cloud batch tobycm12 ran
(its runs, VMs and watcher were not touched; run 92's trace was read from a copy). Measured on two test servers of this round's
own, made without the internet (section 7).

Files: `src/body/seaStart.ts` (new: the plan, `seaStartKnobs`), `src/body/seaHole.ts` (new: the acts), `src/body/strongholdSearch.ts`
(the header's paragraph; `descend`'s way, `downAtSea`, `seaTunnel`, the memory's `seaFails` and `sea`), `src/body/underwater.ts`
(`airFromDoor`'s `cell` and `across`, `panelAlong`, `swimInto` exported), `src/body/doorWalk.ts` (`doorWalkKnobs.underWater`,
`doorUnderWater`), the unit tests `src/body/seaStart.test.ts` and `src/body/doorWalkSea1.test.ts` (new), the server test
`src/body/seaStartSea1.itest.ts` (new), the measuring tool `tools/sea1/realSea.ts` (new; not in the published repository), this record, the roadmap's entry, the
Stronghold row of `AGENTS.md`.

## 1. The owner's word

2026-12-17, in full: "you'll probably have to measure which tactic is best; without a door on the bottom it probably won't
work. if he has none, he has to place a crafting table on the bottom and craft himself one and place it right away, so that he
can take the crafting table back and dig the hole. it's probably best, standing in the door, to dig a hole 2 blocks deep one
block beside it, then dig away the door and swim into the hole and then set a block over the hole as a roof, and a helper block
also has to go at the side of the hole so that you can place this roof there. that way the bot is then standing in it still
dry and can breathe. then build this as itests etc. too and measure it in a real world as well"

## 2. The case

**tobycm12, run 92** (VM `vb-tobycm12-92-toby`, code 736fe9da, Haiku 5.5, the vanilla profile, seed 1634438060470693731). Minutes
of the trace:

- 130: 10 blaze rods and 14 eyes. 139.5: the eyes' lines crossed at (-1600, -160): the start's column (-1596, -156).
- 173.9 (turn 225): `mc.findStronghold({ maxSeconds: 540 })` over the column, in deep ocean: water from y 48 to 62, a bed of
  gravel at 47, stone under it, no land within 160 (`mc.nearestLand({ maxDistance: 160 })` null at 174.2). old5b's way
  (`pondStart.ts`) needs dry ground within 16 of the column, mon1's dive is only beside an ocean monument, so the search tried
  its stair at each of the start's four 2 by 2 spots, each stopped 4 times ("every direction is blocked here: north: water at
  ...; it is in water the stair opened into, with no dry step on it to go back to"). The call came back after 109.7 s with
  `found: false`, stage `descending`.
- The model's own tries then: `mc.goTo({ x: -1596, y: 30, z: -156 }, { underWater: "dive" })` "no way across the water to its
  column" (2.7 s); the dive again with `range: 1` cut by the air reflex at 6/20 after 37.2 s; `mc.digDown(30)` refused ("every
  direction is blocked"); a third dive after 34.1 s "tunnel down to y 40: no path from (-1595.5, 45, -152.3)"; cobblestone set
  into the water round the column, 0 of 10 placed; `mc.mine` of water. At 178.2 min it saved the place and notes; the run ended
  at its three hours (180.2 min, outcome `timeout`, no death), with 7 rods and 12 pearls long since.

## 3. The tactics measured

`tools/sea1/realSea.ts ways`, in the case's own world (the seed above) on test server 2: each trial at a column of its own on
the sea bed (bed at y 47, 10 to 190 blocks from the start's column, never the start's column itself), the bot set at the surface
2 east of it; peaceful, day, the reflexes off; the case's kit (2 stone pickaxes, a stone sword, a shield, 128 cobblestone, 6
planks, 5 logs, a crafting table, a water bucket, 32 cooked porkchops, iron armour, 3 oak doors but in the no-door arm). Done when
the bot is dry in the column at the way's depth (y 43, 4 under the bed: old5b's and mon1's depth). Measured: the seconds, the
seconds with the eyes in water, the least air, the health lost, when the bot first stood dry in its hole.

| Tactic | Trials | Reached | Seconds | Dry in the hole at | Eyes in water | Least air | Health lost |
| --- | --- | --- | --- | --- | --- | --- | --- |
| dive (4o: `goTo(..., { underWater: "dive" })`, door breaths at its stops, the hole sealed over the head) | 4 | 3 | 35.9 to 36.2 (fail: 51.2) | none | 18.3 to 18.6 (fail: 38.5) | 6 (fail: -1) | 0 (fail: 2) |
| hole 2 deep, the owner's (door carried) | 10 | 10 | 17.6 to 18.4 | 14.7 to 15.7 | 6.2 to 7.2 | 13 to 14 | 0 |
| hole 3 deep, roof in the bed's top, no helper | 4 | 4 | 17.4 to 17.8 | 15.5 to 15.9 | 6.4 to 6.8 | 14 | 0 |
| hole 2 deep, no door carried (made at a table on the bed) | 7 | 7 | 21.4 to 22.9 | 18.6 to 20.2 | 6.3 to 7.4 | 13 to 14 | 0 |

The no-door row is after this round's two fixes of it (section 5); before them 4 of 7 (two "no cell beside the bot to set a
crafting table into", one whose tunnel met water under its column: the hole was dry at 19.4 s, the ground under it wet). Three of
the hole 2 trials and three of the no-door ones had seagrass set by command at all four door cells and kelp over the hole
(`SEA1_WEEDS=1`): all six reached, the plants dug out first (18.2, 17.9, 18.4 s; 22.5, 22.9, 22.9 s).

The dive's fourth trial is the case's own end: "tunnel down to y 43: no path from (-1616.4, 47, -131.5)", the bot in water from
its last stop at the bed, the air at -1 and 2 health lost before the harness's cap. A "shaft straight down with a door at every
stop" is the dive: it is not a tactic of its own here.

**The choice.** The holes take half the dive's time and a third of its time with the eyes in water, and their air never fell
under 13 (the dive's under 7 in every trial). The two holes are alike (17.4 to 18.4 s; 2 deep dry 0.6 s sooner, 3 deep 0.4 s
done sooner, one block less). The default is the owner's (`seaStartKnobs.depth` 2), and where it has no plan (no block beside
the hole's top to set the roof against and no cell for a helper) the other depth (`SEA1_DEPTH=3` the other way round). No door
carried costs 4 s more: the door is made (0.7 to 1.0 s) at the table set on the bed, and the table is dug back from the door's air.

## 4. The change

`strongholdSearch.ts descend`, over the start's column (within 1.6 of its middle): with `seaStartKnobs.on`, the scan not begun,
no monument's way (`outside === null`) and fewer than 2 failures, where old5b's `pondWay` finds no dry stand, the plan
(`seaStart.ts seaHolePlan`):

- the bed under the bot (`seaBedTop`: the first full block under water), the bot over it;
- the hole: the column's cells from the bed down (2 or 3), each diggable by a stone pickaxe (hardness 3 at most, no bedrock or
  obsidian), with full blocks on its four sides and a full block under it (no water comes in from aside);
- the door's cell beside the column at the bed's top + 1 and the one over it: water, air or a plant (seagrass, kelp) to dig out
  first; a sturdy top under the door; the side with no plant first, then the nearest to the bot;
- the roof: 2 deep, over the hole at the bed's top + 1, against a full block beside it or else a helper set on the bed beside it
  (not the door's side); 3 deep, in the bed's top, against the hole's wall across from the door;
- the way's depth `bed - SEA_UNDER_BED` (4), not under the world's floor + 2.

`seaHole.ts holeAtSeaBed` then: the air reflex held to its last points; a breath at the surface; down to the door's cell
(`goUnderWater`, its own air stops); the plants of the door's cells and over the hole dug out (and their water waited for); with
no door carried, `doorAir.ts makeDoorForAir` (a table set in the water beside the bot, 3 doors made) and the table's cell noted;
the door set in the bot's own cell with its panel on an edge along the way to the hole (`underwater.ts airFromDoor` with `cell`,
`across`; `panelAlong`), left standing; the eyes checked in its air; the table dug back; the hole's cells dug top first from the
door's air (the dry speed: gravel 0.9 s, stone with a stone pickaxe 0.6 s); the helper set; the door dug (with an axe if carried)
and taken back; into the hole (`swimInto`), the roof set, and the water under it runs off (no source over it any more). Each step
that fails throws with the words of what was done before; the search counts it (`seaFails`, 2 at most) and goes on with the stair
as before. Then `seaTunnel`: `goTo` to the column at the way's depth with `underWater: "tunnel"` (dry digging), watching for a
stronghold block on the way; a call cut in the hole goes on with the tunnel from there (`m.sea`). From the depth the scan as
ever (14x).

`STRONGHOLD_SEA=off` is the line (the stair at the column, as before).

## 5. Faults found on the way

1. **The door's panel between the eyes and the hole.** The first trial: "cannot dig gravel ... oak_door ... is in the way". A
   door's closed panel lies on the edge its facing says; set from where the bot stood, it lay on the hole's side, and
   `vanilla.ts blockSight` stops a dig's ray at the panel. Now `airFromDoor` takes `across` (the direction to the hole) and tries
   only the facings whose panel lies along it (`panelAlong`): the panel on an edge parallel to the way to the hole.
2. **The bot opened its own air door** (since w16). Trials 2 to 4 found the door open 0.3 s after it stood. A trace of the
   packets (`SEA1_TRACE=1`) showed a second `block_place` on the door from mineflayer's `activateBlock`, called by
   `doorWalk.ts openDoorsOnTheWay`: `centreOn` steers into the door's cell with the forward key, which read as a walk, and the
   cell ahead held a closed door. An open door holds its air all the same (`underwater.ts`), but its panel swings to the side the
   hinge gives, and there it was in the way again. Now a door with water two cells over its lower half is no way of a walk
   (`doorUnderWater`; `doorWalkKnobs.underWater`, `SEA1_DOOR_WALK=off` the line). Measured with the knob off: 2 of 3 doors opened,
   one of those trials failed ("oak_door at (-1660, 48, -179) is in the way"); with it on 0 of 26 opened in all the trials above.
   This was true of every door set for air under water since w16, not only here (4o's dive, the air reflex's doors): harmless
   where nothing is dug past it.
3. **A roof set against the last trial's door.** `solid` took a door for a full block, and a click on a door opens it. Now
   only a full cube counts for the roof's support, the hole's walls and the floor.
4. **No cell for the table.** Without a door the table goes into plain water beside the bot (`doorAir.ts tableCells`). Tall
   seagrass over the hole (series 1) and kelp there (series 2) left no such cell. The plan now digs a plant over the hole too, and
   after each dug plant the cell's water is waited for: mineflayer ends a dig by its own clock and puts air in its world's cell
   (`digConfirm.ts`), and the server's water comes ticks later; till then the cell was no water to `tableCells`.

## 6. Tests and measurements

- `npm run typecheck`: clean. `npm test`: 6228 tests, 6218 passed, 6 failed, none of this round: four fail the same at 736fe9da
  in an untouched copy (`offLoop28c4`, `boxControl`'s Windows path, `programs`' taskkill path, `supervisor`'s stop and remake),
  two only under the machine's load of that hour (`lavaHandover10z`'s 150 ms and `vines19f5` pass alone, 3 of 3).
- Unit tests (`seaStart.test.ts`, 9; `doorWalkSea1.test.ts`, 1): the bed; the owner's plan in the case's cells (door at
  (-1595, 48, -156), hole at 47 and 46, roof at 48 against a helper at (-1597, 48, -156), depth 43); no helper where the bed is
  higher beside the roof; depth 3; kelp at a door's cell (another side), seagrass on every side (dug out, the helper's and the
  cell over the hole's too); no plan on dry ground, for a bot under the bed, with bedrock in the hole, with water beside it; the
  world's floor; the panel's facings; a door is no roof's support; `doorUnderWater`.
- Server test `seaStartSea1.itest.ts` (a sea of the case's heights built in the tests' world at (12404, 12404), 24 round within
  barrier walls, a room of stone bricks under the column at y 28 to 36; easy, the reflexes on, the vanilla profile, the case's
  kit, the point preset by the lines): `npm run test:file -- src/body/seaStartSea1.itest.ts`, `SEA1_REPS=2`:

  | Arm | Reps | The room seen | Seconds | Least air |
  | --- | --- | --- | --- | --- |
  | line (`seaStartKnobs.on` off) | 2 | 0 | 3 calls each, every one its four spots' stops (12.1, 18.3 s) | 20, 17 |
  | fix | 2 | 2 | 44.1, 43.6 | 16, 16 |
  | no door carried | 2 | 2 | 48.6, 48.6 | 15, 15 |

  A first run had the line's loop go on for 240 s and 517 calls, all the same stop, before its cap.
- The real world: section 8.

## 7. Test servers without the internet

The Mac was on a phone's hotspot with IPv6 only: no IPv4 out (`curl -4` and `ping 1.1.1.1` fail). The servers' image
(itzg/minecraft-server) fetches Fabric and the Modrinth mods over IPv4 at a new server's first start, so `npm run test:file` could
make no server. The round's servers were made by hand from the scratchpad (not in the repository): `compose.yaml` with an override
(`TYPE=CUSTOM`, `CUSTOM_SERVER` the cached Fabric launcher, no `MODRINTH_PROJECTS`), the data directory filled first from
`server-data`'s libraries, versions, mods, config and jars, slot 1 with the tests' seed and slot 2 with the case's; the runners
then took them as servers left up by a run with `--keep` (`claimTestServer`'s reuse: up, healthy, the seed the same). The pool's
own servers were not touched.

## 8. The real world

`tools/sea1/realSea.ts run fix` on test server 2 made anew with the case's seed (a world nobody had loaded): the bot set at the
surface 1.5 east and south of the start's column (-1596, -156), the case's kit and 12 eyes, the vanilla profile, the reflexes on,
easy, day; the point preset by the lines; `mc.findStronghold({ maxSeconds })` programs until the portal room.

The plan was the unit test's own: the door at (-1595, 48, -156), the hole at 47 and 46, the helper at (-1597, 48, -156), the way's
depth 43. Seconds of the search:

| s | What |
| --- | --- |
| 0 | the plan said ("the start's column (-1596, -156) lies under open water ...") |
| 3.7 | down to the bed at the door's cell; the air from the door 14/20 to 20/20 in 1.8 s, its panel along the way ("faces south") |
| 15.5 | dry in the hole under its roof (2.0 s in the water on the way in, the air 19/20) |
| 18.3 | at y 43 in the column; the scan down (14x) from there |
| 73 to 254 | the scan's stair met the water under the stone at y 36 to 37 (the scout's: water at 36, air at 33 and 34): three stops "no step" and walks round it, then on at y 33 |
| 308.7 | the first call ended "digging stone did not finish within 6 s" (y 23); the second went on |
| 384.5 | `stone_bricks` in sight at (-1597, 6, -157): the stronghold |
| 389.6 | in the stronghold at (-1597, 4, -157) (its floor under the feet, its ceiling over the head) |
| 400 to 628 | the explorer's pie chart, a creeper's flight twice, a skeleton fought three times, doors broken on the way |
| 816 to 1500 | out of the stronghold at (-1582, -16, -172), 10 under its lowest floor, for 683 s: every "way into it" a goTo that did not finish within 25 to 27 s |

At the cap (1518 s, 9 calls): the portal room not found, no death, the least air 14, 1.4 health lost (the skeleton), 12 eyes,
the bot dry. **The way down at the sea was what sea1 is for: from the surface to the stronghold's first block in 6.4 minutes,
where the case's search came back after 110 s with nothing and the run's last 6 minutes got the bot 4 blocks into the stone.**
The portal room was not reached for a reason of the explorer's own (section 9); the world as it was left is kept in
`runs/sea1/real-world/` (the server's `world` directory, 23 MB; the seed above, 1.21.11).

The line in this world is the case itself (section 2): its stair at the column with the same stops, no block of the stronghold in
the call's 110 s.

## 9. Open

- **The explorer stuck under the stronghold** (the real run, section 8): at (-1582, -16, -172), in a cave 10 under the
  stronghold's lowest floor, the search's "way into it" timed out 25 times in 683 s. Not this round's: the explorer's
  (`strongholdSearch.ts` `explore`, 14x3, 16e); the world is kept for it.
- tobycm7's run 18 (2026-12-15) had a start's column under open sea too (bed of gravel at 47, the stair's four stops, a dive cut
  at 6/20 air); its search then took an ocean ruin's chiseled bricks for the stronghold (a note of the coordinating session's). The
  way down here would have reached the column there; not replayed.
- Not seen with a model: what the model does with the steps' words and with a hole that failed.
- The hole is planned only when the bot is over the column within 1.6 (as the stair is): a bot that comes by boat ends there; one
  that swims at the surface farther off is walked over it first (`walkTo`), as before.
- The plan wants the bed's top a full block with four full walls round each hole cell; sand that falls, a ravine's edge or a
  bed of clay patches with water beside them get no plan and the stair as before. Gravel under water stays put only while the
  cell under it is solid: the hole's cells are dug top first, so the gravel at the bed's top falls into nothing.
- Under the hole the ground may hold water (an aquifer: the one trial in section 3; the case's column has water at y 36 under
  stone): the tunnel's own rules there, as before.
- Drowned at night are not in the measurement (peaceful; the server test and the real run on easy by day).
- `tools/sea1/realSea.ts` claims a test server as the runners do and needs one the offline way where there is no IPv4.
