# pub9: the public copy in English and without clock times

2026-12-19, for the public copy (pub1.md). The owner's words (translated): "Yes, times and limit notes out." and "Nothing
German should appear."

## The rule

- **English only.** Every German line is translated faithfully. An owner's quote is translated whole and marked as
  translated; where the language of a line was the point (a chat line the agent had to read, a task given in German), it
  says "in German" beside the English. German test data that tested nothing German became English, with the expectations
  that echo it. The series' German cases became French and Spanish in en1 (en1.md), so that they still test that the
  agent does not depend on the language it is spoken to in.
- **No clock times.** The time of day of an owner's word, a run's start or death, a test, a pause is out; so are the
  words for when people worked ("late at night", "this morning"), the notes about usage limits and a session's id. Dates,
  lengths, run labels and the game's own times (a day's ticks, a position in a recording) stay.
- **The time script's mistakes** (pub8.md) were mended here, each against the text before the script.

## The parts

| Part | Commit | German | Clock times | Script rows read again |
| --- | --- | --- | --- | --- |
| the code outside `src/body`, `tools/`, `packs/`, `cloud/` | pub9 | the owner's quotes, chat lines, test data | a few in comments | the script's slips there |
| `docs/DEVELOPMENT.md` and the plans | pub9b | the quotes | out | lengths given twice, a replay position |
| `src/body`, files a to l | pub9c | the owner's quotes | out | |
| `src/body`, files m to z, and `testing/` | pub9d | quotes in 59 files | 20 files | |
| the records 10a to 19g2 | pub9e | about 450 lines in about 108 records | 107 in 55 records | 219 |
| the records 19g3 to chat5 | pub9h | about 67 records | 378 in 91 records | about 660 |
| the records chat6 to zone1 | pub9f | 489 lines in 120 records | 133 in 47 records | 177 |
| what the whole tree's scans still found | pub9g | four quotes, two test strings, a record's task words | | |

The pipeline's German and reflexes.ts's owner quotes went with pub7's commit. Where one owner quote stands in several
files, it has the same English everywhere.

## What is not English on purpose

- The French, Spanish, Italian and Portuguese lines of the series and their tests (en1.md): they test that the agent
  reads a line whatever its language.
- chat6's Turkish chat line: the record's evidence that a short line was read as Turkish.
- `runDescription.test.ts`'s `ünïcödé`: letters outside ASCII that the test needs, no words.
- Names: of players, bots and places.

## Checked

Three scans over every published file, each hit read: umlauts and the sharp s; German function words and German-only words, two
of them on a line; and every quoted span with one such word (the net that found pub9g's short quotes). What they still
find is the above, English words that are also German ones (`stall`, `hole`, `such`), base64 data and error codes. A
scan for clock times in the added lines finds only positions inside runs and replays. Every commit ran the typecheck and
the unit tests of the files it changed (the commits name them). Run labels made of a run's start time are mapped at the
end of the round (pub8.md).
