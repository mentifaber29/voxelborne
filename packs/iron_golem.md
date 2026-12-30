---
id: iron_golem
title: The iron golem: one built with your own hands, one fought and beaten with no health lost
for: a task that asks to build (spawn) an iron golem or to fight or kill one. What it is built of and how, the skill that builds and kills one, and what differs for a golem no player built (a village's)
names: iron_golem, golem, iron_golems, carved_pumpkin
when: iron_golem
scenarios: ig1-golem-built, ig2-golem-met
---
- One call does it all, a skill of this task only: await mc.fightGolem({ at, golem, fight = true }) -> { killed, own, golem, stand, healthLost, seconds, collected }. With neither option it takes the golem you built that is near, else it builds one; then it kills it and picks up what it drops. Leave `at` out unless the task names a place: the call finds the ground itself. `at`: {x, y, z}, the block the golem that is built is to stand in. `golem` (never together with `at`): the entity id (mc.nearbyEntities({ name: "iron_golem" })) of one that is there already.
- Building takes 4 iron_block and a carved_pumpkin (or a jack_o_lantern). Carry those, or 36 iron_ingot with a crafting_table carried or near, and a pumpkin with shears: the call crafts the blocks and carves the pumpkin itself. A pumpkin grows wild on grass and in villages' fields; shears are 2 iron_ingot. missing_item says what is short, and nothing is placed then.
- It needs level ground of full blocks, 4 long and 3 wide, with 3 of air over it, within 10 blocks: the call lays the four blocks and the head flat on the ground, the head last, and the golem stands up out of them. Plants and snow there are dug away. A call that was cut goes on with the blocks that stand.
- A task that asks only for a golem to be built: { fight: false }. The call builds one and leaves it alone.
- Carry a sword (iron or better) or an axe: a golem has 100 health, 16 blows of an iron sword, 12 s. It drops 3 to 5 iron_ingot and up to 2 poppy.
- A golem you built never strikes you, whatever you do to it: the skill beats it down on open ground, with armour or without.
- A golem no player built, a village's, strikes back when you strike it. Measured on easy with an iron sword: on open ground it killed a player without armour in 3 to 7 s and one in full iron armour in two fights of three. For it (`golem`: its id) the skill first digs a hole one wide and two deep about 7 blocks from it, strikes it once, runs back into the hole and beats it from there: its blow does not reach down into it. Measured: no health lost in any fight, without armour too, about 17 s in all. It needs level ground of full blocks within 12 blocks of you for the hole; a shovel (a pickaxe in stone) makes it faster.
- Never fight such a golem with mc.attack on open ground. Three blocks up on a pillar are safe only where all the ground round the pillar is level: a golem walks up one block, and from there it struck the player off the pillar every time.
- Run the call as a program of its own with timeout_seconds 300. Another mob's attack can still cut it: deal with that one, then call again. Cut while you stand in the hole: stay in it, the golem's blows do not reach you there, and call again with the same `golem`; the call goes on from the hole.
