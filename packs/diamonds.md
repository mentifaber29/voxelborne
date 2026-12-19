---
id: diamonds
title: Diamonds deep underground
for: finding and mining diamonds (needs an iron pickaxe), the levels to dig to, lava down there; not needed on the way to the dragon (the Nether portal is cast, iron armour and an iron sword are the kit)
names: diamond, diamonds, diamond_ore, deepslate_diamond_ore
goals: diamond, diamonds, diamond_ore, deepslate_diamond_ore
scenarios: t4-diamond, k4-diamond-with-iron-kit
---
- Diamonds: diamond_ore and deepslate_diamond_ore need an iron pickaxe. They never generate above y 16 and get more common the deeper you go. Below y -54 underground lakes are lava, so a good level is y -53: mc.stripMine({ want: { diamond: 3 } }) digs there and a tunnel with shafts in one call, the lava it opens sealed and the tunnel turned (the pack "caves"); not mc.collect of rock round you nor your own mc.mine loops (a one-wide tunnel sees only its walls). Call it again to go on. Bring food.
- Found by mining, as all ore: at the level in your own shafts and tunnels, not by looking for caves or by far guessed walks (a cave your tunnel opens, in full gear only: mc.exploreCave({ want: { diamond: 3 } }), the pack "caves"). It is only a matter of time: mine on at the level until you have them, with no new plan and no give-up because nothing turned up yet; up only for food or from danger.
