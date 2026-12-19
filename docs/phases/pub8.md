# pub8: no clock times in the public copy

2026-12-19, for the public copy (pub1.md). The owner (translated): "Yes, times and limit notes out." The records and the
code's comments told the time of day of nearly everything: when the owner said something, when a run began or died,
when a test passed, when a session paused. Dates stay, and so do lengths, the game's own times and run labels made of
a run and its server (`z11j-s4`); run labels made of a start time became numbers (pub8e).

## The change, by script

- **pub8**: a run folder's name (`<date>_<hh-mm-ss>_<scenario>_<agent>`) and an ISO time (`<date>T<hh:mm:ss>Z`) in
  the records cut to their date: 698 in 268 files.
- **pub8b**: the same in the code's comments, 30 in 25 files. Test data keeps its stamps: the tests order runs by them.
- **pub8c** (the records) and **pub8d** (the code's comments; comment lines only): a span of two times became its length
  ("from <time> to <time>" became "for 37 minutes"); a time after a date, alone in brackets or after "at" went. 1,251
  changes in 386 records and 291 in 208 source files.
- **pub8e**: a run label made of the run's start time (`hh-mm-ss`) became `R` and a number, the same number for the
  same label everywhere: 479 labels, 840 places in 91 files. In the records everywhere, in the code on comment lines
  and in test titles only. The numbers follow the labels' order, so that of two runs of one day the earlier has the
  lower number. Seven early records (4e, 4f, 5i, 5j, 5p, 5u, 5x) name runs by `hh-mm` alone; those labels were listed
  by hand, and where the record names the same run by its long label too, the short one has the long one's number.
  A recording's piece is named by its start (`<date>--<hh-mm-ss>.mcpr`): in the eight records that name one the time
  became `<time>` (9 places), and sec2's one run folder with a time was cut to its date.

Test data keeps its stamps throughout: the tests order runs and pieces by them.

## What the script got wrong

A counter-review of the records' privacy and an audit of every change the script made (1,675) found its mistakes:

- two separate times joined by "and" read as one span: "(<date>, about <time> and <time>)" became a length of 15
  minutes (37 places);
- a span whose length the text gave already: the length twice;
- times that were no clock times: positions in a recording's piece ("at 18:48.26"), elapsed times of a run or a trace
  ("a stone pickaxe at 1:42"; a table of "the trace's own minutes", where five minutes became 304), a format example
  in a comment;
- a few sentences the cut left broken.

They were mended by hand in pub9, each against the text before the script, with the times the script had left.
