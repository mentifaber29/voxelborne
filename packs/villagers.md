---
id: villagers
title: Villages and trading: a fletcher's arrows for sticks
for: finding a village, making an unemployed villager a fletcher with a fletching table, trading sticks for emeralds and emeralds for arrows
names: villagers, villager, village, villages, trade, trades, trading, fletcher, fletchers, fletching_table, emerald, emeralds, workstation, bell
goals: villager, villagers, village, villages, trade, trading, fletcher, emerald, emeralds
scenarios: t1-arrows-by-trade
---
- For a task that asks to trade (6h: a fletcher's arrows for sticks; a fletcher needs no feathers: 64 arrows are 4 emeralds, the 4 emeralds 128 sticks, the sticks 64 planks, 16 logs). Not on the way to the End: it needs no count of arrows, and none are traded for it (the owner's word, 11k).
- A village: houses round a bell, beds, workstations, dirt paths, villagers. The body watches for them the whole time in the overworld and names one once in a VILLAGE line (memory keeps it as a place, with the villagers seen by profession), for a task that wants one.
- Professions show on the robe: mc.nearbyEntities({ name: "villager" }) lists each with profession ("none" unemployed, "fletcher", "nitwit", ...) and level. A villager takes the profession of a free workstation near it; a fletching table (2 flint over 4 planks at a crafting table) makes a fletcher. A nitwit (green robe) and a child never take one.
- mc.trade("arrow", 64) does all of it: with a fletcher in sight it trades with it; else it places your fletching table by an unemployed villager in sight and waits until it takes it (some seconds). A new fletcher has 2 of the 3 novice offers (32 stick -> 1 emerald, 1 emerald -> 16 arrow, 1 emerald + 10 gravel -> 10 flint); one that lacks what is needed is tried again (the table mined and placed anew, which a villager never traded with gives up its profession for). Then it sells sticks for emeralds and buys the arrows, making the sticks from planks and logs first and keeping the wood reserve (20 planks' worth). Give timeout_seconds 360. It returns { trades, gave, got, have, made?, short? }; short says what was missing (more logs, an offer's uses).
- mc.trade() with no item reads the offers of the nearest villager in sight with a profession (mc.trade({ villager: id }) of that one) without trading: { villager, offers: [{ give, get, usesLeft }], text }.
- Uses: an offer has a number of trades (the arrows 12, the sticks 16) and then shows out of stock until the villager restocks at its workstation (up to twice a day). Trade by day: at night villagers sleep and open no screen, and zombies come into villages.
- Never hit a villager: its village's iron golem fights you. The wood for the sticks comes from trees, not from the houses: a plains village's houses stand on oak log posts, and mc.collect("oak_log") near them takes those (measured: a wall's logs, its torches and stairs dropped).
