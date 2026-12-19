# Test profiles for runs in the cloud

Three personalities to compare over many whole runs, in the format of [`profiles/`](../../profiles/README.md)
(a title, then at most 2000 characters; who the agent is and how it writes, not in which language):

| Bot | Personality |
| --- | --- |
| `Clara` | professional: methodical, matter-of-fact, whole sentences |
| `Benny` | as relaxed as it gets: improvises, lower case, slang, jokes |
| `Nora` | neutral: no particular manner, plain short sentences |

They are not in `profiles/` because that directory is the list of the sub-agents' default names. A run takes
them by the bot's name:

```bash
npm run cloud -- run --bots Clara,Benny,Nora --profiles cloud/profiles
```

To compare them, let each play the same worlds. A batch gives every run a world of a new seed and keeps the
seeds; `--seeds-of` gives the next batch the same worlds, run by run, each made new:

```bash
npm run cloud -- run --bots Clara,Clara,Clara,Clara --profiles cloud/profiles --label clara1
npm run cloud -- run --bots Benny,Benny,Benny,Benny --profiles cloud/profiles --label benny1 --seeds-of clara1 --code-of clara1
npm run cloud -- run --bots Nora,Nora,Nora,Nora --profiles cloud/profiles --label nora1 --seeds-of clara1 --code-of clara1
```

`--code-of` runs the commit the first batch ran, so that only the profile differs.

The run `vb-clara1-03-clara` and the run `vb-benny1-03-benny` then played the same world from the same spawn;
`npm run cloud -- status <batch>` says each run's seed. `--seed <n>` instead puts every run of a batch into
the one world of that seed.

A name may stand several times (`--bots Clara,Clara,Benny,Benny,Nora,Nora`): each is a run on a VM of its
own in a new world of its own. The VM's name (`vb-<batch>-<nn>-<bot>`) carries the bot's name in lower case,
and `npm run cloud -- status <batch>` names each run's bot.
