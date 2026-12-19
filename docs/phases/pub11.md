# pub11: a checkout has LF line ends on every system

## The case

The repository's files are stored with LF line ends. Git for Windows with its usual setting (`core.autocrlf` true)
checks text files out with CRLF, and some unit tests compare a file's text with what the code writes: in such a
checkout nine tests fail that pass with LF (`climbRule`'s 5l, `agentTrace28c2`, `blockStatesExport`, three of
`runDescription` and three of `runDescriptionEval`). The owner's yes of 2026-12-19 to the open point of pub1's report.

## The change

`.gitattributes` gets `* text=auto eol=lf` before stats1's line. What git takes for text is checked out with LF
whatever the system's setting says; what it takes for binary (319 files: the recorded world pieces, the structures
and one array file) is as before. No file was stored with CRLF or mixed line ends, so nothing in the index changes.

## Checked

A clone of the branch on Windows 11 with `core.autocrlf` true: without the rule 3,685 text files have CRLF, with it
all 3,685 have LF, the 319 binary ones are untouched and git shows nothing as changed. The six test files named above:
10 of 52 tests fail in a checkout with CRLF, 1 of 52 in the clone with the rule (`runDescription`'s PowerShell line,
which fails on that machine with LF too).

## Open

- A checkout made before the rule keeps its CRLF files until they are checked out again (a new clone, or
  `git rm -r --cached .` and `git reset --hard` in a clean checkout).
- The whole suite was not run in a checkout made with the rule: the six files only. The public copy, whose files have
  LF, ran it (pub1.md).
