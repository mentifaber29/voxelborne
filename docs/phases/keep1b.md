# Round keep1b: a kept batch stops adding runs when the model cannot be reached

## The case

tobycm1 (2026-12-13, 24 runs of Toby kept going for six and a half hours, `z1-complete-minecraft`, three hours a
run): about six hours in, the model's key reached the spend limit set on it ("429 Your API key has reached its
configured spend limit"). Every run then going ended `agent_error` (22 of them after 12 to 164 minutes of
play), and the watch went on adding runs, as each of those is "done": 42 more runs that ended `agent_error`
four minutes after their start, with no model call, until the batch's end. The VMs' cost of it is small (about five
VM hours); the runs it cut are not.

## The change

`tools/cloud/watch_batch.py --keep`: three runs in a row that end `agent_error`, as the watch sees them end,
stop the adding with an ALERT (the watch ends; whoever started it reads one run's eval.log). Any other end
counts the row from nothing again. Without `--keep` nothing changes.

With this rule the watch of tobycm1 would have stopped at its pass about seven minutes after the limit was reached (the
first three runs cut by the limit were seen there), before the first run it added after the limit.

## Tests

None but a read of the script and Python's parse: the rule is three lines of the watch, which has no tests
of its own (a tool beside `npm run cloud`).

## The batch tobycm1

136 tries in all, 69 runs that asked the model; 24 tries lost to Spot and started again in their worlds.
26 died, 1 gave up, 20 ended at three hours, 22 were cut by the spend limit, 42 started after it. No dragon.
The furthest: run 09 (third try), 12 pearls at 90 and 7 rods at 139 minutes, cut by the limit at 164;
run 21 (third try) rods at 87, pearls at 143, at three hours. The Nether in 29 runs (first at 46 minutes,
median 84), a fortress in 13. A stone pickaxe, axe and sword in nearly every run at a median of 2.4 to 2.5
minutes (stone1; the statistics count only the pickaxe). The model's cost about $10.90 for 122 hours of play.
Toby's lines in chat begin "I'm" or "I am" in 13 % of 6,167 (tobyclara2: 26 % of 5,131).
