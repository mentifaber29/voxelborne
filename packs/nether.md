---
id: nether
title: The Nether: the portal, fortresses, blazes, wither skeletons
for: building and lighting a Nether portal (cast with a water bucket at a lava lake, mc.castPortal: no obsidian mined, no diamonds needed), going into the Nether and back, finding a nether fortress, blazes and blaze rods, wither skeletons
names: nether, the_nether, nether_portal, fortress, fortresses, blaze, blazes, blaze_rod, blaze_rods, wither_skeleton, nether_bricks
goals: nether, the_nether, nether_portal, fortress, fortresses, blaze, blazes, blaze_rod, blaze_rods, wither_skeleton, wither_skeletons
dimension: the_nether
scenarios: n0-enter-nether, n2-blaze-rod, n3-blaze-rods, k5-blaze-rods-and-back, d4-death-at-the-spawner, r1-six-rods-and-back, n5-boat-down, p1-portal-from-iron-age, r2-pearls-after-rods
---
- Nether portal, the standard way (the owner's word): the bucket-cast portal, mc.castPortal() at a lava lake (still lava, not a fall or a stream), no obsidian mined and no diamond pickaxe needed; the pack "obsidian" says where and how (a lake seen before goes first: the LAVA LAKE line). The portal then stands at that lake, not at your start: memory keeps it; after a death come back to it by the way you know. The frame of 10 obsidian below is the other way, for when no lake for it is found.
- Nether portal: an obsidian frame 4 wide and 5 high around an empty opening 2 wide and 3 high, all in one vertical plane, on solid ground; 10 obsidian, the 4 corners not needed. Build it on the surface, within sight of your start: carry the obsidian up from the lava pool where you made it (5i: a portal left down by its lava pool at y 20 made every way back after a death a walk through caves, at night, unarmed). Build it with helpers.buildNetherPortal() (below), standing where it should be: it picks the spot (or takes at and axis), places in an order where every block has a face to go against, lights it and says whether the portal formed. By hand mind the trap: a block cannot be placed in the air, and without corner blocks the side columns and the top row have nothing to go against: put a block in each corner first (obsidian with 14, else cobblestone or dirt; leave them: mining one digs the frame block in the way first). Light with mc.useOn("flint_and_steel", the cell at the bottom of the opening); mc.enterPortal() goes through. To come back, mc.enterPortal() again near the arrival portal; memory keeps both portals. Obsidian for it: the pack "obsidian".
- The Nether: no day or night, water evaporates, beds explode. Lava lakes everywhere: the pathfinder never walks over lava, but stay off edges. Wear armour (mc.wearArmor()) before going in. Nether fortresses are built of nether_bricks; blazes spawn around a spawner inside them and drop blaze_rod (about every second one). Their fireballs set the bot on fire, which costs more health than the hits: fight a blaze with a full health bar, then back off and let the bot eat and heal (mc.wait) before the next one. Do not stand in the open next to the spawner: wait round a corner near it, out of the blazes' sight, and let them come within reach. Wither skeletons (black, in fortress corridors) hit hard and their wither effect keeps hurting after the fight: keep away from them or fight one only at full health. mc.findBlocks("nether_bricks" or "spawner", { maxDistance: 96 }) finds them (in the vanilla profile only when in sight, and the Nether's fog ends at about 80 blocks: look from high ground or a pillar out in the open; the F3 line's pie chart points to a spawner's or a chest's direction within 64 blocks through walls; blazes and wither skeletons are heard within 16). A death in the Nether respawns the bot at its spawn point: at a charged respawn anchor when one holds it, else in the overworld, far from its things.
- The golden helmet (piglins other than brutes leave its wearer alone) is no part of the way in, and no gold is mined or searched for it in the overworld (the owner's word): gold met there goes along (the body takes gold ore in reach on its way, smelts it and makes the helmet of 5 ingots' worth, 9 nuggets an ingot). In the Nether without one it is the first job, before the fortress or the pearls: nether_gold_ore near the arrival (in the netherrack; any pickaxe, 2 to 6 gold_nugget a block, mc.mine takes its vein; far ore up in a roof is not preferred: look near the floor and in tunnels, as mc.mine refuses ore in a roof more than 12 blocks off (right overhead: up to 14, with no lava about), and nearer the body builds up to it, walking under it first where a floor is) until 45 nuggets' worth; the body makes the ingots and the helmet (a crafting table carried, or wood for one) and puts it on; keep away from piglins till then. The body wears it in the Nether only: it puts it on at the portal (mc.enterPortal, or standing in one) and wears an iron helmet in the overworld and the End (it makes one of 5 iron ingots itself, after the leggings), swapping them on each trip. It has 77 uses (iron 165): a long stay wears it out. Worn out or gone in the Nether, make a new one there of nether gold only before the pearl hunt in the warped forest (mc.craft("gold_ingot", 5) of 45 nuggets, then mc.craft("golden_helmet") at a crafting table; the body wears it); already in the forest for pearls, no new one (the owner's rule): finish the pearls and go back (9g: or, with the rods still to get, make it then, before the search goes on). And make 3 shields, more for a long stay (each 6 planks and 1 iron ingot at a crafting table: mc.craft("shield")): the blazes' fireballs wear one out in a long fight, and when the one in the off hand breaks the body puts the next one there at once: standard Nether gear.
- No bow and arrows are needed here (the owner's choice: getting them first only holds the run up): no looking for string, feathers or gravel for them. With 3 string carried (before the Nether or in it) the body makes the bow by itself, and arrows of the feathers and flint carried (the owner's word, 13o and room1): they go in, and in a run for the dragon the bow shoots only ghasts there (below). Blazes are fought with the sword, at a stand or in the blaze cage (without a bow it skips its thinning from range), the shield taking their fireballs; a bow carried is used as below. The End needs no count of arrows: the feathers are made into arrows on the way to the stronghold (the pack "stronghold"); leave the feathers, string and flint left over in the chest by the overworld portal with the spares, and take them along when you come out.
- The way in and out (5i: the trouble of a whole run lies here, not at the rods). Go in with a sword, a pickaxe, armour, 3 shields, food, 32 or more cobblestone or netherrack, flint and steel and 2 boats (the way down a drop, below). The body holds you to the full set (6a, the owner's rule; after a death too): without an iron (or better) chestplate, leggings and boots worn, a stone or better sword, a pickaxe, a shield, 16 food (40 on the first way in of a run for the dragon; meat cooked in a furnace, raw meat does not count) and a boat of overworld wood, mc.enterPortal() into the Nether throws missing_kit and a bot standing in a portal steps out. Make what it names first, in this order: a stone sword and pickaxe (cobblestone and sticks), food, all of it in one go at the surface before you go down to cast or to the portal, never a piece at a time between trips to it (mc.gatherFood(), the pack "food"; the body cooks the raw meat you carry itself when it has fuel and a furnace or 8 cobblestone, the COOKING line says how it goes), iron for the shield and the armour (20 ingots: chestplate 8, leggings 7, boots 4, shield 1), a boat (5 planks), then put the armour on (mc.equip); first put a spare sword, food beyond the gate's and some blocks in a chest by the overworld portal (a death in the Nether takes the kit; the respawn is in the overworld, unarmed and hungry). In the Nether keep off cliff edges on long walks: a hoglin's or a ghast's hit throws the bot off (5i: two of five early deaths were falls of 23 and 46 blocks at full health). mc.enterPortal() into the Nether covers lava next to the way out with carried blocks and says in `arrival` what waits there (lava left, piglins, hoglins): read it before the first step. Water evaporates there, so blocks are the way over lava. Carry a furnace (or smoker) and some coal too: food can be had in the Nether (below). Piglins attack without gold worn; hoglins attack anyone: one at a time in the full kit by the shield rule, or a way round; at low health eat first. A portal that kills you at its arrival: come back only armed and armoured, or build a new portal in the overworld 200 blocks or more from it (it leads elsewhere). A portal can go out (a ghast's fireball): relight it with flint and steel at the bottom of the opening.
- Wood in the kit (the owner's rule, 6c): 8 logs of one overworld kind, restocked at the trees before going in (mc.collect("*_log", n)): planks for a crafting table, sticks, the shields that break and a boat of 5. Crimson and warped stems make planks for a table, sticks and shields, never a boat; the WOOD line says when the reserve is short.
- Obsidian for the portal: the pack "obsidian" (where the lava is, mc.obsidian(n) at the pool).
- Finding the fortress (5p): fortresses stand at y 48 to 80 in the open caverns, above the lava sea (y 31), a few hundred blocks apart; the Nether's fog hides all beyond about 80, and from the open within 80 to 120 of a fortress's middle it is in sight from about half the spots. Search with mc.findFortress: it walks from one vantage in sight to the next (a floor it sees, best at y 50 to 96, never down to the lava sea or the bedrock floor) in hops of up to 24 with a look round after each, looks out from a pillar of up to 8 where the view is poor, keeps its direction through a ridge when nothing ahead is in sight, in long legs that turn right after 320, 320, 640, 640 ... blocks, or toward the way searched least when the ground that way was searched already (a fortress 500 or more off needs the far ones: call it again and again), remembers for the whole stay in the Nether where it has been and what it saw (across calls, reflex cuts and fresh) so no ground is searched twice, follows a blaze or wither skeleton heard (they live only in fortresses, heard within about 16) and the pie chart, and stops at the first nether bricks in sight. Give it the program's time: run_program with timeout_seconds 600 and `return await mc.findFortress({ maxSeconds: 560 })` (default 110 s). It returns { found, block, at, distance, direction, seenFrom, stoppedBecause, signs, seconds, walked, leg, heading, lowestY }. Not found ("time"): call it again, it goes on where it stopped (also after a reflex cut it off); its leastSearchedWays name the ways from where it stands searched least; { direction: "east", fresh: true } starts its legs again from here that way (one of leastSearchedWays), keeping what was searched. A warped forest it sees is named in its signs and kept for mc.pearlHunt. Every fortress the eyes see is kept too, whatever runs then (a walk, the pearl hunt, a fight; 10a): the FORTRESS line names the nearest of this visit while the rods are short, and mc.findFortress walks back there first instead of searching anew ({ fresh: true } searches for another). Found: save_place the fortress (at), then go up to it with mc.goTo(at, { range: 12 }) with the full kit only; its spawner then by mc.blazeCage (it finds one itself) or mc.findSpawner (below). Do not search with long goTo({x, z}) walks: without a y the way goes down to the bedrock floor and tunnels through the netherrack, where nothing is seen (5p: r1's searches so spent 70 to 96 % of their time in their own tunnels, with fortresses 3 to 100 blocks off unseen). helpers.searchFortress(direction) is the same search. It keeps to the open caverns (5v): a vantage with open space over it (a ledge over a cavern) before a floor in a passage, from one open area to the next, across lava by a bridge or through a rock wall by a short tunnel where the ground between gives no way; at its decision points (the start, a leg's end, the pie chart's lead, a dead end) the model chooses the way from images of what the bot sees in the vanilla profile (the sketch shows all the ground searched in this stay), its result's open says how much of its time and way were in the open, in between and in tunnels.
- Reading the views (5v; the fortress search's decisions and the look tool): a view is rendered from the bot's eyes, about 100 degrees wide, a little downward, captioned with its direction; each block a flat colour by kind (netherrack dark red, nether bricks very dark purple-brown, lava bright orange, basalt grey, blackstone near black, soul sand brown, crimson nylium red, warped nylium teal, glowstone pale yellow), the tops of floors brighter than walls, mobs as boxes (hostile red); the Nether's fog fades all beyond about 10 blocks, half at 45, all at 80, into the biome's colour (wastes dark red, soul sand valley teal, basalt deltas grey-violet, the forests red or purple); dark outlines where the distance jumps: a ledge's edge, a wall against what lies behind it, a bridge, a tower. Open space looks like haze across the middle of the view with floors far off; a pocket or a passage like rock close and sharp all round. The lettered boxes are the options, each above its floor. The sketch is the search's memory from above, north up: the bot cyan with a stroke toward its heading, its way white, the options lettered with yellow lines from the bot, floors by height (blue low by the lava sea at 31, green at a fortress's heights 48 to 80, pale up high), lava orange, walls and cliffs grey, never seen black; black beside seen ground is ground not looked at yet. Choose as a player looks for a fortress: where the view is open and long, at y 48 to 80, into ground not seen yet and away from the way walked; the far side of a big cavern before a pocket near by; a ledge over a cavern before a passage's floor. Lava between: a bridge when it is short (20 or less) and the ground gives no way round; rock between two open areas: a tunnel of a few blocks, never on and on through the rock. Black on the sketch is ground not looked at, not open ground: a tunnel only toward open ground seen beyond the rock (an option, the sketch's floors), and from a pocket with nothing open in sight first R (back to the last open place on the way, from where the search turns its leg); a tunnel from low down is dug up to y 48. A blaze or a wither skeleton heard is a fortress within about 16; the pie chart's chests are a fortress's, a bastion's (blackstone bricks, piglin brutes: keep away) or a ruined portal's.
- How many rods: 7 for the run, the least too (14 blaze powder, 14 eyes of ender: the pack "stronghold"); mc.blazeCage's rods are 7 by itself. The pearls come in the same visit (the owner's word, 2026-11-22), and what is found first comes first (2026-11-24). On entering the Nether the task is the fortress search. A fortress found first (seen by the eyes first counts): its rods first (10b, the owner: a fortress seen always has a spawner; mc.findSpawner gets onto its walkways and goes on until one is in sight: call it again, never off to the pearls before), then the pearls: the plan's step after the rods, still in the Nether, done_when ender_pearl 14, is mc.pearlHunt() (the pack "endermen"): it goes to a warped forest (teal nylium, blue-green stems) seen on the way, or searches outward for one, hunts its endermen and walks back to the portal; only then out. A warped forest met in the fortress search first, the pearls short: its pearls at once, rods or not (walking on past it makes no sense): mc.findFortress stops for it once (stoppedBecause "warped forest", next the hunt's call) and the WARPED FOREST line says so while it is at hand; mc.pearlHunt() there, then the search goes on from there (mc.findFortress()). Nothing goes looking for a forest before the rods; a plan step for the fortress or the rods never holds you from one met in the search. In a run for the dragon mc.enterPortal() out of the Nether is refused (missing_kit, each time; 13h, the owner's word) while the rods or pearls are short and the kit and food are fine, its words say what to do instead; otherwise, with the rods and under 14 pearls, it says so once and a second call goes through.
- Danger is no reason to leave the Nether (the owner's word): lava, a fall, mobs, a basalt delta's magma cubes, a ghast. Leave the dangerous area on foot and search on; do not go back through the portal because it is dangerous: it and any new portal within about 128 blocks of its overworld side lead back into the same place (12o: twice out "for a safer entry" from a delta, twice back into it; walked out of it, the fortress was found 6 minutes later). A basalt delta (basalt and blackstone floors, magma blocks, lava pools, magma cubes; the fog grey-violet) is walked out of, not searched through: mc.findFortress turns its legs toward the ground beyond it in sight, and its decisions name the ways out. Out of the Nether only for what the KIT line says is missing, or with the rods and pearls.
- The way back: with the rods, go back to the arrival portal (memory has it: "portal to overworld at ...") and mc.enterPortal() next to it, then on to the overworld goal.
- mc.enterPortal() through a nether portal: about 4 s in the portal, then it waits for the ground there and steps out of the arrival portal. Into the Nether it puts a golden helmet carried on before it goes in, covers lava within 3 blocks with carried plain blocks, wears a carried golden piece with piglins near, and says in arrival what is left; back in the overworld (or in the End) the body puts the iron helmet on again.
- Over lava: mc.bridge({x, z}) bridges across the lava (or a deadly drop) on the straight way toward the target, along x or z at the feet's level, the gap within 48: from the near shore it sneaks back to the edge and places block after block, as a player does (land up to 3 long with lava after it is crossed within the same bridge; 64 blocks at most). Only when it is safe: no dangerous mob within 16 (zombified piglins and piglins not counted unless angry at the bot; hoglins and magma cubes count, but not 8 or more below the feet), blocks for it and 8 more (16 at least), health 16 or more, and not within a minute of a bridge given up. It gives up and sprints straight back to the shore when something is fired at the bot, a hostile comes close or it is hurt. mc.goTo does the same by itself when the way round is twice as long or there is none, and crosses lava or a deadly drop only so: with no way on land it plans one with bridges (a basalt delta over the lava sea) and builds each as here; "not now: a magma_cube 12 off" in its error is the mob to shoot first (mc.shoot), then goTo again. Throws not_found (no gap there) or failed (why not now).
- Down a drop in a boat (5t): a water bucket does not work in the Nether, and the way down is often ledge under ledge, where neither walking nor building gets you down. mc.boatDown() does what players do: at an edge within 10 blocks it places a carried boat, gets in, drives off the edge, falls in it and gets out at the bottom, then breaks the boat and picks it up again (boatBack in the result). In a boat no fall hurts: measured from 5 to 80 blocks onto netherrack, blackstone, soul sand, basalt and magma, no damage and the boat whole. Never over lava: a boat that comes down in lava burns at once and the lava takes 4 health every half second (dead in 3 s). It refuses on its own an edge with lava or fire where the boat would come down or within 1 of it, lava falling across the way, a drop under 4 (walk), a landing more than 6 under the goal's height (toward with a y) or, without one, down at the lava sea's shore (under y 34), and in the vanilla profile any edge whose bottom it cannot see: it leans out over the edge to look, and more than about 80 down is lost in the fog. mc.goTo to a goal 4 or more below takes the boat by itself when no walk leads there (the result says way: "boat"; not in a fight or with a hostile at hand), and mc.findFortress goes down by boat from a ledge with nothing ahead; mc.boatDown({ toward: {x, y, z} }) does it at once, the drop that lands nearest the goal. Boats come from the overworld only (there is no crimson or warped boat; 5 planks of overworld wood at a crafting table make one): bring 2 into the Nether, more for a long stay, and keep them for the way back.
- What the body does by itself against the Nether's mobs: shot at by a blaze that is not within reach it shoots back with a bow and arrows, without them it takes cover out of its sight. A ghast in range it shoots with the bow by itself when the hit is all but sure (13o, the owner's word: in a run for the dragon too, the bow lock leaves ghasts free), from a stand where its burst does not throw it off; otherwise ghasts are not fought (out of reach): one it cannot hit so it ignores and walks on. At health 8 or less a wither skeleton more than 4 off while it carries blocks it climbs away from on a pillar, and a blaze within reach it fights when it has a weapon, a mob that strikes at hand (a wither skeleton, a hoglin, an angry piglin) first. It fights only a mob its sword reaches, or one in sight that walks up to it: a blaze hovering out of reach is the bow's. From a dangerous group (three wither skeletons or other mobs that strike, or two once hurt or alight, or one with blazes once hurt) it runs at once, the quickest way to open ground or back the way it came, through or past them if that is the way, the shield down, and walls in only where the terrain leaves no way out; then it shoots at one that comes on and eats. Do not walk back into such a group: shoot them from range, or take them one at a time as they come. Among two or more shooters in sight, losing health fast (6 in 5 s) or low (8, 12 alight), it breaks off: walls itself in with carried blocks (a mob that strikes at hand fought first, the shield towards it) (back into an earlier break-off's walls within 8 while they stand), the shield up, eats, and waits the fire out; the walls are dug back once nothing is about, away from a spawner. mc.nearbyEntities gives a blaze charging: true while its fireballs come; the shield goes up for a charging blaze's burst (its three fireballs come 3 s into the charge). Big and medium magma cubes it fights in melee (a big one splits into mediums, a medium into smalls): just out of their touch, the sword as they land in reach, a step back from a big one's leap, off the lava and the edges; a big one weighs in a group as a mob that strikes, mediums and smalls do not. The smallest it lets be (the owner's word: one hit of anything kills one, they drop no magma cream; a blow of theirs takes 1.1 in iron, 2.5 bare, and pushes 1.4 blocks as any mob's): no fight, no chase, no cut of your program for them; one that strikes the bot is struck once where it stands and the program goes on; one at hand whose push would carry the bot over a deadly edge is fought as before. Do not hunt them yourself: walk on. mc.attack on a magma cube fights it and all its splits; a plan step after magma cream or magma cubes has the reflexes fight the small ones too.
- Food in the Nether (6o, the owner's fallback; 64 meals go in (at least 16, the first time in a run for the dragon 40): a meal heals about 10 health, the blaze cage's fights cost 35 to 51, a stand at a spawner up to 24 meals a life): when the meals run low, hoglins in the crimson forests (red nylium, crimson fungus trees) drop 2 to 4 raw porkchops. mc.gatherFood() in the Nether hunts a lone grown hoglin in sight within 24 (the body's fight: the shield up until its blow lands, then the sword; on the server 6 to 9 s, 2 or 3 hits, 4 to 7 health with the kit, half a meal) and cooks the porkchops at the end beside you, in a smoker or furnace you carry (or one made of 8 cobblestone or blackstone at a carried crafting table) with coal (Nether wood does not burn); it aims at 16. It never hunts with another hoglin, zoglin or brute within 16 (a group: the reflexes flee from it first), within 5 of a drop of 4 or more or of lava (its hit throws you some 5 blocks), under health 16 (it waits to heal), without armour, and it walks nowhere to look for one: go to a crimson forest yourself, then call it. Never hit a piglin: the golden helmet keeps them peaceful, and a hit sets them all on you. 14h: the body always picks up a killed hoglin's porkchops, and under 16 meals it takes the Nether food at hand itself, between programs and into the hunt or a search: a lone hoglin in sight by these rules, the raw meat carried cooked, or a stew of a brown and a red mushroom at hand. Under the mark of the way back (6 meals for the surface and one for each 80 blocks to the portal, at most 16; the FOOD OUT line) the pearl hunt and the searches stop and the way out opens: go out then for food, not at 0. Mushroom stew is the Nether's other food (8x, the owner's word): brown and red mushrooms grow on its floor in every biome, often; a stew is a brown and a red mushroom and a bowl, mc.craft("mushroom_stew", n) (the inventory's own grid), the bowls mc.craft("bowl", n) at a crafting table from planks (mc.craft("crimson_planks") from a crimson stem: 1 stem makes 4 planks, 3 planks 4 bowls; warped the same; a bowl comes back from every stew eaten). Gather the mushrooms (mc.collect("brown_mushroom", n), mc.collect("red_mushroom", n)) in two stacks of up to 64 and a stem or two; stews do not stack (each takes a slot): mc.craft("mushroom_stew", n) makes room for them as far as it goes (the model says what can go) and makes what the room allows, 3 slots kept. The owner's rule: the reserve of 6 is kept as meat, the stews are the extra food for fights and the cage (the cage eats its stews first); when they are eaten, out again to make more from the mushrooms carried: no new trip while they last.
- After a death in the Nether, get back in the overworld what you died with (a sword, armour, food, blocks; the KIT line says what is missing; the golden helmet is the Nether's, above) before you go back through the portal: what killed you there kills you again with less.
- Blazes and ghasts stay out of reach: shoot them with the bow (mc.shoot, or mc.attack with a bow and arrows carried), but only one in sight: the observation marks a mob out of sight ("out of sight: no line for an arrow"); a shot through rock waits and fails (5i: 30 times in one n3 run).
- The blaze spawner (5j). Never into a fortress nor within a spawner's 16 blocks without the full set: armour on, a stone or better sword, a pickaxe, a shield and food (the FORTRESS and SPAWNER lines in the observation say so when it does not hold; 5i and 5j: most deaths there came bare, after a respawn). After a death in or by a fortress what you carried is lost: do not go back for it (too dangerous with less than the full set); get the full set new away from it (make it, or the spare kit by the overworld portal), then come back. With the full set again too (a kit handed back at the respawn): the DIED line names what stood round the spot, and they wait there; come back at full health and food, another way than the one you died on, and take them from range or one at a time (a corner, the bow), never straight back into them. Craft shields before you go to the fortress whenever iron is to hand, 3 of them (more for a long stay): mc.craft("shield") with a crafting table by you, each from 6 planks and 1 iron ingot (an iron ingot from iron ore smelted, or from a fortress chest, which often holds some); the whole way from the overworld has no other source of one. In the off hand the body uses it by the mob's kind, wherever it fights: up while an arrow or fireball comes at it or a bow is drawn at it (blazes, skeletons, ghasts; on the server 0 hits of 9 blaze fireballs with it, 4 without), up against a wither skeleton or a hoglin until its blow lands, then the sword, again and again; not against a zombie and the like (a few hits do it), and not relied on against an axe (a piglin brute: its hit disables a shield for 5 s). Fight from a stand, not in the open: helpers.blazeStand({ spawner }) walks to a cell 5 to 9 blocks from the spawner, walls it in at feet and head height except towards the spawner, and fights from there for some minutes (sword for a blaze within reach, arrows for one in sight, rods picked up between); call it again after an interruption. Keep 12 or more cobblestone or netherrack for cover (mc.collect("netherrack", 32) when low). No pillar at a fortress: there mc.pillar goes up 3 at most (out of a wither skeleton's reach), and not at all while a blaze, ghast or skeleton sees you. A pillar's top is a dead end in every blaze's sight (5l: shot down from 8 up), and the next walk from it digs it down again (5n: up 20, dug down, up 20, dug down, up 18 in one run, every time off the fortress). To get up onto the fortress, back to the start or to any spot, mc.goTo it: the way goes along the fortress's own stairs and bridges and builds only where none leads. A line of sight on the blazes is the stand's (helpers.blazeStand) or a corner's, never a pillar's or a high ledge's. Come down a pillar with the pickaxe (mc.pillar(-n)); the reflexes climb 3 at most and come down once the mob is gone.
- The blaze cage (5w, 5y), the way to the rods at a spawner: mc.blazeCage({ spawner, rods }) in run_program with timeout_seconds 600, standing where the spawner is in sight (it walks up to it, then onto its floor, no digging). With none in sight (in the vanilla profile a fortress's spawner is rarely in sight where the fortress is found) it searches for one first, up to 150 s (6b), as mc.findSpawner({ maxSeconds }) does: on the fortress every corridor, stair and bridge walked from inside, the nearest part not walked first, where it has been never again but to pass through, a part its floors do not lead to dug, built or bridged to where that is safe; with every part seen walked, the pie chart read at every stop (a sector with nothing drawn rules out the ground that way within 64; chests in sight are taken off) and the blazes seen and heard weighed, the reflexes as ever; it returns { found, spawner, distance, lead, stoppedBecause } (not found: lead says where the readings point; call it again, it goes on from what it learnt). Do not look for the spawner with mc.findBlocks or long goTo walks yourself. First, with the bow, it shoots a few of the spawner's blazes from range (from a spot outside the spawner's 16 in sight of it where there is one: no new blazes come then). It closes the room round the spawner into a cage of blocks from inside, 5 by 5 round the spawner with its roof 3 above the floor (2 where 3 cannot be closed from inside or the blocks do not reach): the roof first, then the walls and the gaps (over the fences too, and the slits beside the top row's fence posts), the way in last, behind it; then, from inside, a wall through its middle (9r, the owner's: through the spawner, an opening 2 high on the floor beside it), so that its blazes come in two halves and fewer share the room with you; at an open spawner platform about 62 blocks with that wall, under the rock fewer (13l: with too few carried it digs the wall's blocks out of the room's own rock roof from inside once the room is closed; else the wall is left out): carry 128 cobblestone or netherrack. Until the cage is closed the usual rules hold: a dangerous group is run from (the call ends: call it again once they are gone), one mob that strikes at hand is fought with the shield, the shield goes up to a shot, and it places its blocks between. Closed, it kills every blaze the spawner puts inside with the sword, the shield down (those in its own half first, then through the opening to the other's), picks up the rods, eats, puts out the fires in the room (a fire's light stops the spawner), and only when its health falls fast or to 8 walls itself into a corner, heals and takes that wall down again; the reflexes stand back then but for lava, a wall at the head and air. It ends when `rods` are carried and leaves the cage through its wall at once (18m; 9r: hurt with blazes beside it then, or with its health low or falling fast, it first walls itself in and heals to full, the walls between it and them), after `minutes` (7; then call it again), when the cage is broken open and cannot be mended, when the sword runs out, or when the meals are down to 6 (8x, the owner's word: kept for the way out and back to the portal): then it leaves the cage through a wall (no takedown), memory keeps the cage as a place, and its next says what next: food (stews from mushrooms, below; a lone hoglin; or the overworld's), then mc.blazeCage({ spawner }) again: it walks in by the opening, closes it and farms on. With 6 meals or fewer it does not start. Lava in the spawner's room (9x: a basalt delta's pool over a throne pours into it): first it fills the lava's sources that feed the room with blocks, from stands not beside the lava, lets the rest drain, then builds; where it cannot (lava from further off, too much, no such stand, too few blocks) it refuses with the reason: search on for another spawner. It returns { ready, height, clear, built: { placed, seconds, closed }, thinned, killed, rods, emergencies, lowestHealth, stoppedBecause, next, left, log } or { ready: false, why } (no armour, sword or food, 6 meals or fewer; too few blocks; no way onto the floor; cells it could not close). Interrupted, call it again: the cage stays, it closes what is open and farms on. The cage stays when it is done (a farm; { takeDown: true } digs its blocks back, not with the spawner still spawning).
- Rebuilding in the Nether after a death: crimson_stem and warped_stem (the trees of the crimson and warped forests) make planks, sticks and a crafting table as wood does; blackstone stands in for cobblestone in stone tools and a furnace; nether_gold_ore gives gold_nugget. A stone sword is a weapon again: the reflexes fight instead of fleeing. Fortress chests (mc.findBlocks("chest") inside the fortress) often hold iron and gold ingots, diamonds, a golden sword or chestplate, flint and steel, obsidian; but go into the fortress for one only armed (a stone sword at least): bare, its wither skeletons and blazes kill in seconds (5j: two deaths so in one run, the FORTRESS line says it).
- Staying alive in a fortress (5f: in the 7-rod runs most deaths were blazes and wither skeletons fought at low health, and walking back into the same corridor right after a death): start every fight at full health and eat between fights; fight from a spot where one mob at a time can reach or see you (round a corner, in a one-wide corridor), never in the open by the spawner. A wither skeleton only at full health; at low health three blocks up a pillar of cobblestone is out of its reach (the reflexes climb there by themselves when the bot carries blocks). After a death, do not walk back where it happened unarmed: get the kit back from the far side, or rebuild a sword first.
- A death takes the golden helmet with the rest, and piglins attack anyone who wears no gold: get it back first (helpers.pickUpAround), else keep away from piglins until you wear gold again (its gold from nether gold ore, above).
- Before the fortress, prepare: carry a pickaxe always (a stone one from 3 cobblestone or blackstone and 2 sticks; the way down from a pillar, out of a wall), and leave spares (a sword, a pickaxe, food, blocks) in a chest at the start or by the arrival portal, so a death costs a walk instead of the kit. Beds explode in the Nether; a charged respawn anchor holds the spawn point instead.

## Helper buildNetherPortal
Builds and lights a nether portal: helpers.buildNetherPortal({ at, axis, corners }) with at the frame's bottom-left corner cell {x, y, z} (the lowest corner, the smaller x or z end) and axis "x" (the frame runs east-west) or "z" (north-south); without at it picks a spot 3 to 8 blocks off on ground no more than one step uneven, digging the frame's cells free where the ground is higher. It places the 10 obsidian in an order where every block has a face to go against: the 4 corners as well, of obsidian when 14 are carried (or corners: true), else of carried cobblestone, dirt or netherrack, left in place (a portal does not mind what stands in its corners); checks each with mc.blockAt; lights the opening with flint and steel from in front of it. Returns { lit, at, axis, portal, placed, temporary, failed, needs }: lit says whether the portal formed; failed and needs say what went wrong and what is missing.
```js
async ({ at, axis, corners } = {}) => {
  const TEMP = ["cobblestone", "cobbled_deepslate", "dirt", "netherrack", "stone", "andesite", "diorite", "granite", "blackstone", "tuff"];
  const inv = () => mc.inventory();
  const cell = (b, u, v, ax) => (ax === "x" ? { x: b.x + u, y: b.y + v, z: b.z } : { x: b.x, y: b.y + v, z: b.z + u });
  const name = (p) => mc.blockAt(p)?.name ?? "unloaded";
  const solid = (p) => mc.blockAt(p)?.solid === true;
  const frame = [];
  for (let u = 0; u < 4; u++) for (let v = 0; v < 5; v++) frame.push({ u, v, corner: (u === 0 || u === 3) && (v === 0 || v === 4), edge: u === 0 || u === 3 || v === 0 || v === 4 });
  const needsObsidian = 10;
  if ((inv().obsidian ?? 0) < needsObsidian) return { lit: false, failed: [], needs: `${needsObsidian - (inv().obsidian ?? 0)} more obsidian (10 for the frame)` };
  if (!inv().flint_and_steel) return { lit: false, failed: [], needs: "flint_and_steel" };
  const cornerObsidian = corners === true || (corners !== false && (inv().obsidian ?? 0) >= 14);
  // Plain blocks: 4 for temporary corners (unless they are obsidian) and 3 to stand on while placing the upper blocks.
  const plainNeeded = (cornerObsidian ? 0 : 4) + 3;
  const temp = TEMP.find((t) => (inv()[t] ?? 0) >= plainNeeded);
  if (!temp) return { lit: false, failed: [], needs: `${plainNeeded} cobblestone, dirt or netherrack of one kind (${cornerObsidian ? "" : "4 for temporary corners, "}3 to stand on while placing the upper blocks)` };
  // The ground under each of the 4 columns: the highest solid block from 3 above to 4 below `at`.
  const groundTop = (b, u, ax) => {
    for (let dv = 3; dv >= -4; dv--) if (solid(cell(b, u, dv - 1, ax)) && !solid(cell(b, u, dv, ax))) return dv - 1;
    return null;
  };
  const fits = (b, ax) => {
    const tops = [0, 1, 2, 3].map((u) => groundTop(b, u, ax));
    if (tops.some((t) => t === null)) return null;
    const low = Math.min(...tops);
    if (Math.max(...tops) - low > 1) return null;
    const base = { x: b.x, y: b.y + low + 1, z: b.z };
    for (const f of frame) {
      const n = name(cell(base, f.u, f.v, ax));
      if (n === "unloaded" || n === "unseen" || n === "lava" || n === "water" || n === "bedrock" || n.includes("portal") || n === "obsidian") return null;
    }
    return base;
  };
  let base = null;
  let ax = axis === "z" ? "z" : "x";
  if (at) {
    base = { x: Math.floor(at.x), y: Math.floor(at.y), z: Math.floor(at.z) };
  } else {
    const p = mc.observe().position;
    const here = { x: Math.floor(p.x), y: Math.floor(p.y), z: Math.floor(p.z) };
    let best = null;
    for (const a of axis ? [ax] : ["x", "z"]) for (let dx = -8; dx <= 8; dx++) for (let dz = -8; dz <= 8; dz++) {
      const d = Math.hypot(dx + (a === "x" ? 1.5 : 0), dz + (a === "z" ? 1.5 : 0));
      if (d < 3 || d > 8 || (best && d >= best.d)) continue;
      const b = fits({ x: here.x + dx, y: here.y, z: here.z + dz }, a);
      if (b) best = { b, a, d };
    }
    if (!best) return { lit: false, failed: [], needs: "a spot 4 wide and 5 high on ground no more than one step uneven within 8 blocks: give at and axis" };
    base = best.b;
    ax = best.a;
  }
  const failed = [];
  let placed = 0;
  const temporary = [];
  // Clear the frame's and the opening's cells (ground where it is higher, plants): the opening must be air.
  for (const f of frame) {
    const p = cell(base, f.u, f.v, ax);
    const n = name(p);
    if (n === "air" || n === "cave_air") continue;
    try {
      await mc.mine(p);
    } catch (e) {
      failed.push(`clearing ${n} at ${p.x},${p.y},${p.z}: ${e.message}`);
      return { lit: false, at: base, axis: ax, placed, temporary: temporary.length, failed };
    }
  }
  // Under the bottom row: solid ground to place against.
  for (const u of [0, 1, 2, 3]) {
    const p = cell(base, u, -1, ax);
    if (solid(p)) continue;
    const filler = TEMP.find((t) => (inv()[t] ?? 0) > 0);
    if (!filler) return { lit: false, at: base, axis: ax, placed, temporary: temporary.length, failed: [`no ground under ${p.x},${p.y},${p.z}`], needs: "a block to fill the ground under the frame" };
    try {
      await mc.place(filler, p);
    } catch (e) {
      return { lit: false, at: base, axis: ax, placed, temporary: temporary.length, failed: [`filling the ground at ${p.x},${p.y},${p.z}: ${e.message}`] };
    }
  }
  // The order: the bottom row with its corners from the ground; then, from three blocks up a pillar
  // in front of the frame (a top face above the eyes cannot be seen, so not clicked), each column
  // upward, the top corners, the top row. Every block has a face to go against.
  // Never a block into the bot's own body (a player cannot): the digs that cleared the frame's cells, and the drops
  // gathered after them, can leave the bot standing in one (9c: castPortal.itest's measure, the corner refused).
  // Out to a cell in front of the frame first.
  const fronts = ax === "x" ? [{ x: base.x + 1, y: base.y, z: base.z - 2 }, { x: base.x + 1, y: base.y, z: base.z + 2 }] : [{ x: base.x - 2, y: base.y, z: base.z + 1 }, { x: base.x + 2, y: base.y, z: base.z + 1 }];
  const inBody = (p) => {
    const me = mc.observe().position;
    return p.x < me.x + 0.3 && p.x + 1 > me.x - 0.3 && p.z < me.z + 0.3 && p.z + 1 > me.z - 0.3 && p.y < me.y + 1.8 && p.y + 1 > me.y;
  };
  const stepOut = async (p) => {
    for (const f of fronts) {
      if (!inBody(p)) return;
      try {
        await mc.goTo(f, { range: 0, timeoutMs: 15000 });
      } catch (e) {
        if (!["unreachable", "stuck", "timeout"].includes(e.code)) throw e;
      }
    }
  };
  const place = async (u, v) => {
    const corner = (u === 0 || u === 3) && (v === 0 || v === 4);
    const item = corner && !cornerObsidian ? temp : "obsidian";
    const p = cell(base, u, v, ax);
    try {
      await stepOut(p);
      await mc.place(item, p);
    } catch (e) {
      failed.push(`${item} at ${p.x},${p.y},${p.z}: ${e.message}`);
      return false;
    }
    if (name(p) !== item) {
      failed.push(`${item} at ${p.x},${p.y},${p.z}: placed, but the block there is ${name(p)}`);
      return false;
    }
    if (corner && !cornerObsidian) temporary.push(p);
    else placed += 1;
    return true;
  };
  const done = () => ({ lit: false, at: base, axis: ax, placed, temporary: temporary.length, failed });
  for (const [u, v] of [[0, 0], [1, 0], [2, 0], [3, 0]]) if (!(await place(u, v))) return done();
  // The stand: two cells out in front of the frame's middle, on the ground; a pillar of 3 there.
  const stand = ax === "x" ? { x: base.x + 1, y: base.y, z: base.z - 2 } : { x: base.x - 2, y: base.y, z: base.z + 1 };
  let raised = 0;
  try {
    await mc.goTo(stand, { range: 0, timeoutMs: 20000 });
    const up = await mc.pillar(3);
    raised = up.placed ?? 3;
  } catch (e) {
    failed.push(`pillar in front of the frame: ${e.message} (placing from the ground)`);
  }
  for (const [u, v] of [[0, 1], [0, 2], [0, 3], [3, 1], [3, 2], [3, 3], [0, 4], [3, 4], [1, 4], [2, 4]]) if (!(await place(u, v))) break;
  if (raised > 0) {
    // Down the pillar only from its top: a dig under the feet anywhere else would take the frame.
    const now = mc.observe().position;
    if (Math.floor(now.x) === stand.x && Math.floor(now.z) === stand.z && Math.floor(now.y) >= stand.y + 1) {
      try {
        await mc.pillar(-(Math.floor(now.y) - stand.y));
      } catch (e) {
        failed.push(`back down the pillar: ${e.message}`);
      }
    }
  }
  if (placed + temporary.length < 14) return done();
  // The temporary corners stay: a portal does not mind them, and mining one digs whatever frame block
  // stands between the eyes and it first (mc.mine clears the line to a block, 5i on the server: the
  // frame's column and top row went that way). Put back anything of the frame that is missing, bottom up.
  for (let round = 0; round < 2; round++) {
    const missing = frame.filter((f) => f.edge && !f.corner && name(cell(base, f.u, f.v, ax)) !== "obsidian").sort((a, b) => a.v - b.v);
    if (missing.length === 0) break;
    for (const f of missing) {
      const p = cell(base, f.u, f.v, ax);
      try {
        if (name(p) !== "air" && name(p) !== "cave_air") await mc.mine(p);
        await stepOut(p);
        await mc.place("obsidian", p);
      } catch (e) {
        if (round === 1) failed.push(`putting back obsidian at ${p.x},${p.y},${p.z}: ${e.message}`);
      }
    }
  }
  // The opening must be air: the walks may have set a block in it to stand on.
  for (let u = 1; u <= 2; u++) for (let v = 1; v <= 3; v++) {
    const p = cell(base, u, v, ax);
    if (name(p) !== "air" && name(p) !== "cave_air") {
      try {
        await mc.mine(p);
      } catch (e) {
        failed.push(`clearing the opening at ${p.x},${p.y},${p.z}: ${e.message}`);
      }
    }
  }
  // Light it from in front, on the ground.
  const inside = cell(base, 1, 1, ax);
  const front = ax === "x" ? [{ x: base.x + 1, y: base.y, z: base.z - 2 }, { x: base.x + 1, y: base.y, z: base.z + 2 }] : [{ x: base.x - 2, y: base.y, z: base.z + 1 }, { x: base.x + 2, y: base.y, z: base.z + 1 }];
  for (const f of front) {
    try {
      await mc.goTo(f, { range: 1, timeoutMs: 15000 });
      break;
    } catch (e) {
      if (!["unreachable", "stuck", "timeout"].includes(e.code)) throw e;
    }
  }
  try {
    await mc.useOn("flint_and_steel", inside);
  } catch (e) {
    failed.push(`lighting at ${inside.x},${inside.y},${inside.z}: ${e.message}`);
  }
  const lit = name(inside) === "nether_portal";
  if (!lit) {
    // What stands where: the frame's 10 cells that must be obsidian, and the opening's 6 that must be air.
    const wrong = [];
    for (const f of frame) {
      if (f.corner) continue;
      const p = cell(base, f.u, f.v, ax);
      const n = name(p);
      if (f.edge && n !== "obsidian") wrong.push(`frame ${p.x},${p.y},${p.z} is ${n}`);
      if (!f.edge && n !== "air" && n !== "fire") wrong.push(`opening ${p.x},${p.y},${p.z} is ${n}`);
    }
    if (wrong.length > 0) failed.push(`not a portal: ${wrong.join("; ")}`);
  }
  return { lit, at: base, axis: ax, portal: lit ? inside : null, placed, temporary: temporary.length, failed };
}
```

## Helper blazeStand
A stand at a blaze spawner (5j): helpers.blazeStand({ spawner, minutes = 4, keepBlocks = 12 }) with spawner the spawner's position (else the nearest within 48). Refuses without armour and a stone or better sword, or with fewer than keepBlocks + 10 plain blocks. Walks to a cell 5 to 9 blocks from the spawner (it spawns blazes only with a player within 16), one under a 2-high ceiling first (a wither skeleton, 2.4 tall, cannot come in) and one already walled (an earlier call's) before a new one, walls it in at feet and head height on every side but the three cells facing the spawner (far blazes see nothing, the near ones come in front), then for `minutes` fights from there: a blaze within 3.5 with the sword; while a blaze in sight within 10 charges (its three fireballs coming) and a shield is carried it waits behind the shield; else it attacks one in sight within 16 (mc.attack: the sword in reach, arrows beyond), the rods lying near picked up when no blaze is within 10, back on the stand after each. The shield, when carried, is raised by the body while the stand waits and a blaze charges. Returns { ready, stand, spawner, built, failed, killed, rods, blocksLeft } or { ready: false, why }.
```js
async ({ spawner, minutes = 4, keepBlocks = 12 } = {}) => {
  const PLAIN = ["cobblestone", "netherrack", "cobbled_deepslate", "blackstone", "stone", "dirt", "soul_soil", "basalt", "andesite", "diorite", "granite", "tuff"];
  const inv = () => mc.inventory();
  const plain = () => PLAIN.reduce((n, b) => n + (inv()[b] ?? 0), 0);
  const kind = () => PLAIN.find((b) => (inv()[b] ?? 0) > 0);
  const name = (p) => (mc.blockAt(p) || {}).name ?? "air";
  const open = (p) => ["air", "cave_air", "void_air"].includes(name(p));
  const solid = (p) => { const b = mc.blockAt(p); return !!b && !!b.solid; };
  const found = spawner ? null : mc.findBlocks("spawner", { maxDistance: 48, count: 1 })[0];
  const sp = spawner ?? (found ? found.position : null);
  if (!sp) return { ready: false, why: "no spawner within 48 blocks" };
  const kit = inv();
  const armour = Object.keys(kit).filter((k) => /_(helmet|chestplate|leggings|boots)$/.test(k)).length;
  const sword = Object.keys(kit).find((k) => /^(stone|iron|diamond|netherite)_sword$/.test(k));
  if (armour < 2 || !sword) return { ready: false, why: "no stand at a spawner without armour and a stone or better sword: get them first" };
  if (plain() < keepBlocks + 10) return { ready: false, why: `${plain()} plain blocks carried; a stand needs ${keepBlocks + 10} (10 for its walls, ${keepBlocks} kept for cover)`, needs: "blocks" };
  const here = mc.observe().position;
  // The stand: 5 to 9 from the spawner, 2 up or down at most, a floor under it and room for the body; the nearest to the bot.
  let stand = null;
  let best = Infinity;
  for (let dx = -9; dx <= 9; dx++) for (let dz = -9; dz <= 9; dz++) for (let dy = -2; dy <= 2; dy++) {
    const d = Math.hypot(dx, dz);
    if (d < 5 || d > 9) continue;
    const c = { x: sp.x + dx, y: sp.y + dy, z: sp.z + dz };
    if (!open(c) || !open({ x: c.x, y: c.y + 1, z: c.z }) || !solid({ x: c.x, y: c.y - 1, z: c.z })) continue;
    // Under a 2-high ceiling first: a wither skeleton (2.4 tall) cannot come in, only to the opening.
    const ceiling = solid({ x: c.x, y: c.y + 2, z: c.z });
    // Walled already at head height (an earlier call's stand, cut by a reflex) before a new one: the
    // server test's third call stood on a wall of the first and could place no wall there.
    const walled = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]].filter(([a, b]) => solid({ x: c.x + a, y: c.y + 1, z: c.z + b })).length;
    const far = Math.hypot(c.x + 0.5 - here.x, c.y - here.y, c.z + 0.5 - here.z) + (ceiling ? 0 : 20) - 4 * walled;
    if (far < best) {
      best = far;
      stand = c;
    }
  }
  if (!stand) return { ready: false, why: `no cell to stand on 5 to 9 blocks from the spawner at ${sp.x},${sp.y},${sp.z}` };
  await mc.goTo(stand, { range: 0, timeoutMs: 60000 });
  // Walls at feet and head height round the stand, open on the three cells facing the spawner.
  const ax = Math.abs(sp.x - stand.x) >= Math.abs(sp.z - stand.z);
  const fx = Math.sign(sp.x - stand.x) || 1;
  const fz = Math.sign(sp.z - stand.z) || 1;
  const front = ax ? [[fx, -1], [fx, 0], [fx, 1]] : [[-1, fz], [0, fz], [1, fz]];
  const facing = (dx, dz) => front.some(([a, b]) => a === dx && b === dz);
  let built = 0;
  const failed = [];
  for (const dy of [0, 1]) {
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      if (facing(dx, dz)) continue;
      const c = { x: stand.x + dx, y: stand.y + dy, z: stand.z + dz };
      if (!open(c)) continue;
      const k = kind();
      if (!k) break;
      try {
        await mc.place(k, c);
        built += 1;
      } catch (e) {
        failed.push(`${c.x},${c.y},${c.z}: ${e.code ?? e.message}`);
      }
    }
  }
  // The watch.
  const until = Date.now() + minutes * 60000;
  const rods0 = inv().blaze_rod ?? 0;
  let killed = 0;
  const back = async () => {
    const p = mc.observe().position;
    if (Math.hypot(p.x - (stand.x + 0.5), p.z - (stand.z + 0.5)) > 1 || Math.abs(p.y - stand.y) > 0.6) {
      try {
        await mc.goTo(stand, { range: 0, timeoutMs: 15000 });
      } catch (e) {
        // stay where it is
      }
    }
  };
  while (Date.now() < until) {
    await back();
    if (mc.observe().health < 10) {
      await mc.wait(1000);
      continue;
    }
    const blazes = mc.nearbyEntities({ name: "blaze", maxDistance: 20 });
    const close = blazes.find((b) => b.distance <= 3.5);
    if (close) {
      try {
        const r = await mc.attack(close.id, { timeoutMs: 6000 });
        if (r.killed) killed += 1;
      } catch (e) {
        // gone or out of reach
      }
      continue;
    }
    // A blaze charging in sight within 10, a shield carried: its burst is coming; wait behind the
    // shield (the body raises it while the stand waits). Waiting for every charge kept the stand
    // from fighting at all on the server (two blazes take turns).
    const shield = !!inv().shield;
    if (shield && blazes.some((b) => b.charging && b.inSight !== false && b.distance <= 10)) {
      await mc.wait(500);
      continue;
    }
    const seen = blazes.find((b) => b.inSight !== false && b.distance <= 16);
    if (seen) {
      // mc.attack: the sword in reach (with the shield, through its bursts), arrows beyond; then back on the stand.
      try {
        const r = await mc.attack(seen.id, { timeoutMs: 10000 });
        if (r.killed) killed += 1;
      } catch (e) {
        // gone or out of reach
      }
      continue;
    }
    const rods = mc.nearbyEntities({ kind: "item", maxDistance: 12 }).filter((e) => e.item && e.item.name === "blaze_rod");
    if (rods.length > 0 && !blazes.some((b) => b.distance <= 10)) {
      for (const r of rods) {
        try {
          await mc.goTo(r.position, { range: 0, timeoutMs: 8000 });
        } catch (e) {
          // next one
        }
      }
      continue;
    }
    await mc.wait(1000);
  }
  await back();
  return { ready: true, stand, spawner: sp, built, failed, killed, rods: (inv().blaze_rod ?? 0) - rods0, blocksLeft: plain() };
}
```
