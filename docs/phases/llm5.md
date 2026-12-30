# llm5: the spending budget counts a long prompt at its own price

Round of 2026-12-30. The owner (translated), of the check before a publication (`docs/phases/pub18.md`), which had found that
the dashboard's dollar count came to about seven tenths of the cost with Claude Haiku 5.5: "Haiku should count correctly."

## The case

The spending budget (`src/control/budget.ts`) counts each call in dollars at the model's prices in the dashboard's settings,
and a dollar limit ends a task when the count reaches it. A price was four numbers: input, cached input, a cache write, output.
Claude Haiku 5.5 has two sets of them. Its provider's price page (read on 30 December 2026):

| A call whose prompt is | Input | Cache write (5 min) | Cache read | Output |
| --- | --- | --- | --- | --- |
| up to 100,000 tokens | $0.10 | $0.125 | $0.01 | $0.50 |
| over 100,000 tokens | $0.50 | $0.625 | $0.05 | $2.50 |

A call's prompt is all its input tokens, the ones read from the cache and written to it too, and each call is priced on its
own. The agent's loop compacts a conversation once a call's prompt has reached 100,000 tokens, so such calls are made in
every long task: in the 203 published whole runs with that model they are 7 % of the calls and 13 % of the input tokens.
Reckoned over those runs' tokens both ways (pub18): $43.64 at one price for every call, as the budget counted, and $62.09 at
the provider's prices. A dollar limit set for that model was passed by about four tenths before it ended a task.

The Benchmarks pages have reckoned with both sets since bench1 (`long` in a series file's `prices`); the budget had not.

## The change

- **A price can have the prices of a long prompt** (`ModelPrice.long` in `src/control/types.ts`: the same four, for a call
  whose prompt is over `LONG_PROMPT_TOKENS`, the 100,000 of `src/stats/types.ts`). `costOf` (`src/control/price.ts`) reckons
  one call: with a prompt over the threshold at the model's `long` prices where it has them, else as before. What a provider
  says a call cost still counts first (llm2).
- **Claude Haiku 5.5 has them in the list** (`DEFAULT_PRICES` in `src/control/settings.ts`). It is the only one of its
  provider's models with such prices; the page says of the others that the whole context is at the standard price.
- **A settings file of before the round** has no `long` for that model. Read, it gets the list's (`parseSettings`), whatever
  its other prices say, and the dashboard's next save writes it. A model that is to count one price for every call is given
  `long` with the same prices as the others.
- **The same for an own provider's prices** (`llm-providers.json`): `parseModelPrice` reads `long` there too.
- **The Benchmarks' reckoning** adds up a run's tokens by tier, so it has the plain sum at one set of prices (`tierCost`); it
  is what `costOf` was, without the look at one call's length. The export takes a model's long prices from the list now, where
  it had a table of its own with the same numbers.
- **Three models got a price**: claude-fable-5-2, claude-opus-5-6 and claude-sonnet-5-6, at that page's prices. The list had
  none, so a dollar limit counted their tokens only; the Benchmarks' series files had the prices by hand.

Nothing else of the budget changes: the limits, the ledger's form, what a call without a price counts as.

## Checks

- Unit tests (`src/control/budget.test.ts`, `src/control/settings.test.ts`): a call of 100,001 prompt tokens at the long
  prices and one of 100,000 at the short ones, reckoned by hand; a model without `long` as before; the provider's own cost
  first; the ledger with one call of each kind; `long` checked as the other prices are; a file of before the round read, and
  written and read again; the three models counted under a dollar limit.
- The Benchmarks pages' figures are the same: the cost of every run of the 27 series files was reckoned with the code of
  before and of after, and the 27 sums agree to the sixth decimal ($316.13 in all).
- The typecheck and the unit tests of the repository (`docs/phases/pub18.md` has the counts).
- With the real model (`src/control/llm5.series.ts`, claude-haiku-5-5 on 30 December 2026, on the owner's word; no
  Minecraft server): five calls of the agent's own client with the agent's system prompt and tools, the provider's usage
  kept as it came. For each call the budget's ledger, `costOf` and a reckoning by hand from the provider's own four token
  counts agree to the sixth decimal, and the client's prompt length is the sum of the provider's three input counts:

  | Call | Prompt tokens | Read from the cache | Written to it | Counted | At the short prompt's prices |
  | --- | --- | --- | --- | --- | --- |
  | no filler | 16,471 | 0 | 16,467 | $0.002149 | the same |
  | short, first | 45,473 | 16,361 | 29,108 | $0.003871 | the same |
  | short, again | 45,622 | 45,469 | 149 | $0.000476 | the same |
  | long, first | 130,506 | 16,361 | 114,141 | $0.072893 | $0.014579 |
  | long, again | 130,812 | 130,502 | 306 | $0.006728 | $0.001346 |

  The two long calls are counted at the long prices, the three others at the short ones; the series cost $0.086 by this
  count, where the count of before the round would have said $0.022.

## Open

- No bill was compared: the count follows the price page and the tokens the API reports. The series above shows that
  the count is what the list says for the tokens the provider reported; no answer of the provider names the price a call
  was billed at (its usage has the token counts and `service_tier: "standard"`), so only the account's own bill can show
  that the list is right.
- The threshold is 100,000 tokens for every model. A model of another provider with other steps (more than one, or at
  another length) is counted at its one price, or at two with the step in the wrong place.
- The dashboard's Settings page shows and edits a model's input, cached and output price. The cache write's price and the long
  prompt's are kept as the file has them and are edited in `memory/settings.json`.
- A settings file that was saved before the round has its own list of models: the three new prices are in a new file and in
  one whose prices were never saved, and are added by hand to another.
- `src/brain/testing/seriesCost.ts` keeps its own reckoning of that model for the series files' COST lines (the same
  prices; a test of the series, not the budget).
