---
id: building
title: Building a structure with the build tools
for: building a hut, a tower, a wall or another structure of the build library at a place, with the materials carried
names: build, building, structure, hut, house, tower, wall
when: building
scenarios: bw3-hut, bw3-tower-materials, bw4-design-chest, bw6-cottage, bw6-cottage-from-nothing
---
- Build with the tools build_structure, wait_build, build_status and build_stop, not with mc.place in a program. The tool places every block in the state the structure wants: stairs, doors, torches and slabs face the right way. It builds columns of helper blocks to reach high parts and takes every one down again, and it comes down by itself. Its description lists the library's structures with their sizes.
- The place: x and z are the structure's north-west corner (its lowest x and z), and y is the height of its lowest layer, the y of your feet when you stand on the ground there. Give all three as null and it goes right in front of you, two blocks ahead. Pick ground that is flat over the whole box: anything in the box that is not the structure's is dug first, and a hole under its first layer is built over from helpers.
- Carry before you start: what build_structure says under "Missing", 16 to 32 dirt for helper columns (the build never uses its own materials for them), a water bucket for coming down from more than 4 high, and a pickaxe and a shovel. Missing materials do not stop it: it places what it has and says what is left.
- While it builds, wait with wait_build (up to 600 s a call). A program you run pauses the build while it runs (to eat, to answer a player), and the build goes on from where you then are; do not walk off with a program. To stop (night, danger, a player asks), use build_stop: what stands stays, the helpers come down and you come down.
- To go on after a stop, or once you have the missing materials, call build_structure again with the same structure and the same x, y, z. It builds only what is still missing.
- Finish only once wait_build or build_status says "built". If it says "not finished", read why: missing materials to get, or problems at a block.
- Something new, not in the library (a house of a kind, to fit a place): design_structure with what you want and a box (3 to 24 a side), when the tool is there. Stand where you can see the place, since the pipeline gets the world as you see it. It takes minutes; wait_build says when the design is ready and what it needs. Then build_structure with its name (design-1, ...) and x, y, z null builds it where it was designed for: the box and a ring of 2 round it.
- Never fill a bucket at water inside a build's box: it is the build's own, and the build pours it back. The build fills its bucket itself at water that fills again; for one of your own, take water outside the box.
- Materials in chests: the build takes what it needs from the chests and barrels within 24 blocks of the build and of you by itself, before it starts and again whenever it runs short, and puts away first what it does not need so that the inventory has room. Do not withdraw for it. A store further off counts once you name it with use_chests_at (only when you are told of one). What no chest held, the build says at the end. For a design, name in its description the blocks you have or can take, so the designer uses those.
