<script lang="ts">
  /* Launch (stages 4 and 5): a run put together from the description of
     every option that the supervisor sends (GET /runs/options), in cards. Its
     kind first: an agent or a team (`npm run agent`), an eval run
     (`npm run eval`, a scenario of the eval's registry) or an arena run
     (`npm run arena`, a level or a drill); the scenarios, the eval's agents
     and the arena's levels are read from the checkout's code by the
     supervisor. Then the server, the bots or the scenario, the model,
     sub-agents, behaviour, what happens before the start (an eval's CPU gate
     and difficulty), the run, and a review with what it is to the owner's
     money and the command that does the same. Each change is checked by the
     supervisor (POST /runs/preview, which starts nothing); Launch asks first.
     Only servers that are up and free can be chosen; the others say why not.
     The form can be kept as a preset (stage 5), with the chosen server's
     settings if wanted. ag1: an agent's run may start on a server where an
     agent process plays already, as one more agent beside it (`--beside`,
     the supervisor's refuseServer): never beside an eval or an arena run. */
  import Badge from "../ui/Badge.svelte";
  import Card from "../ui/Card.svelte";
  import EmptyState from "../ui/EmptyState.svelte";
  import Field from "../ui/Field.svelte";
  import Icon from "../ui/Icon.svelte";
  import { ask } from "../ui/confirm.svelte";
  import { toast } from "../ui/toast.svelte";
  import OptionField from "./OptionField.svelte";
  import { isUp, seedText, typeText } from "./describe";
  import { KIND_NAMES, inNewWorld, launchQuestion, modelText, ofKind, requestOf, scenarioFacts, scenarioOf } from "./runText";
  import { supervisor } from "./supervisor.svelte";
  import type { OptionCard, OptionSpec, PoolView, RunDescription, RunKey, RunKind, RunPreview, RunsView } from "./types";

  let { pool, runs, readOnly, onlaunched }: {
    pool: PoolView;
    runs: RunsView | null;
    readOnly: boolean;
    onlaunched: (id: string) => void;
  } = $props();

  const view = $derived(supervisor.runOptions);
  let loadProblem = $state<string | null>(null);
  let d = $state<RunDescription | null>(null);
  let preview = $state.raw<RunPreview | null>(null);
  let problem = $state<string | null>(null);
  let checking = $state(false);
  let launching = $state(false);

  $effect(() => {
    void supervisor.options().then((answer) => {
      loadProblem = answer.ok ? null : answer.detail;
    });
  });

  /* ctl7: the job whose lock a killed run of the box left on server n, or null. Nobody plays there, and the supervisor
     clears that lock at the start: the server is free, and no agent is beside anyone. */
  const leftOf = (n: number): string | null => runs?.boxLocks.find((l) => l.server === n && l.startClears)?.job ?? null;

  /* ag1: the agent's job an agent's run on server n would sit beside ("npm run agent (Toby)"), or null. */
  function besideOf(n: number): string | null {
    if ((d?.kind ?? "agent") !== "agent") return null;
    if (leftOf(n) !== null) return null;
    const s = pool.servers.find((x) => x.n === n);
    return s && s.lock.state === "held" && (s.lock.job ?? "").startsWith("npm run agent") ? (s.lock.job as string) : null;
  }

  /* ag1: the names playing in that job (src/supervisor/runs.ts agentNamesOfJob). */
  const namesOfJob = (job: string): string[] => (/^npm run agent \(([^)]*)\)/.exec(job)?.[1] ?? "").split(",").map((x) => x.trim()).filter((x) => x !== "");

  /* Why a run cannot start on a server now, or null: the same rules the supervisor holds. */
  function whyNot(n: number): string | null {
    const s = pool.servers.find((x) => x.n === n);
    if (!s) return "not in the pool";
    if (!isUp(s)) return s.phase === "starting" ? "still starting" : s.phase === "out-of-memory" ? "out of memory" : s.phase === "unhealthy" ? "unhealthy" : "not up: start it on Servers";
    const run = runs?.runs.find((r) => r.server === n && (r.state === "running" || r.state === "starting" || r.state === "stopping"));
    // An agent's run beside the agent that holds the server: not while a run there starts or stops, never beside an eval's or an arena's.
    if (besideOf(n) !== null && (!run || (run.state === "running" && run.kind !== "eval" && run.kind !== "arena"))) return null;
    if (leftOf(n) !== null) return null;
    if (s.lock.state === "held") return `in use by ${s.lock.job ?? "a job"}`;
    if (s.lock.state === "unreadable") return "its lock cannot be read";
    if (run) return run.ours ? `run ${run.id} plays on it` : "another's run plays on it";
    return null;
  }

  const free = $derived(pool.servers.filter((s) => whyNot(s.n) === null).map((s) => s.n));

  /* The form starts from the description's first values for its kind, on the first free server. */
  $effect(() => {
    if (!view || d) return;
    d = { ...structuredClone(view.byKind?.agent ?? view.defaults), server: free[0] ?? 1 };
  });

  /* Another kind: its own first values, the server kept. */
  function setKind(kind: RunKind): void {
    if (!view || !d || d.kind === kind) return;
    d = { ...structuredClone(view.byKind[kind]), server: d.server };
  }

  const specs = $derived(view?.options ?? []);
  const sent = (): Record<string, unknown> => requestOf($state.snapshot(d) as RunDescription, specs);

  /* Every change is checked by the supervisor a moment after it is made. */
  let timer: ReturnType<typeof setTimeout> | null = null;
  let asked = 0;
  $effect(() => {
    if (!d) return;
    const body = requestOf($state.snapshot(d) as RunDescription, specs);
    void JSON.stringify(body);
    if (timer) clearTimeout(timer);
    checking = true;
    timer = setTimeout(async () => {
      const mine = ++asked;
      const answer = await supervisor.preview(body as unknown as RunDescription);
      if (mine !== asked) return;
      checking = false;
      preview = answer.ok ? answer.value : null;
      problem = answer.ok ? null : answer.detail;
    }, 250);
    return () => {
      if (timer) clearTimeout(timer);
    };
  });

  const kind = $derived(d?.kind ?? "agent");
  /* Stage 6: a run is recorded only on a server that runs ServerReplay (the supervisor refuses it elsewhere). */
  const replayOnChosen = $derived(!!pool.servers.find((s) => s.n === d?.server)?.running?.replay);
  const inCard = (card: OptionCard): OptionSpec[] => specs.filter((s) => s.card === card && s.key !== "server" && s.key !== "bots" && ofKind(s, kind));
  // bmod1: `not` shows a field while the other has any value but that one (the build services' models while Build tools is not off).
  const whenHolds = (w: NonNullable<OptionSpec["when"]>): boolean => d !== null && ("not" in w && w.not !== undefined ? d[w.key] !== w.not : d[w.key] === w.is);
  const shown = (spec: OptionSpec): boolean => (!spec.when || whenHolds(spec.when)) && !(newWorld && (spec.key === "record" || spec.key === "recordAround" || spec.key === "recordRadius"));
  const spec = (key: RunKey): OptionSpec | undefined => specs.find((s) => s.key === key);

  /* The supervisor's refusal names the field by its label: it is shown there, and in the review. */
  function errorOf(s: OptionSpec): string | null {
    if (!problem) return null;
    // No name typed yet, no scenario chosen yet, is no mistake: the review says what is missing.
    if (s.key === "bots" && d?.bots.length === 0) return null;
    if (/is needed: choose/.test(problem)) return null;
    return problem.startsWith(`${s.label} (`) || problem.startsWith(`${s.label}:`) || problem.startsWith(`${s.key} is needed`) ? problem : null;
  }

  const provider = $derived(view && d ? (view.providers.find((p) => p.name === d?.provider) ?? null) : null);

  function providerText(choice: string): string {
    const p = view?.providers.find((x) => x.name === choice);
    if (!p) return choice;
    const where = p.builtIn ? "" : " (llm-providers.json)";
    const key = p.keyVariable && !p.keySet ? ` — ${p.keyVariable} not set in .env` : "";
    return `${p.name}${where}${key}`;
  }

  const modelNote = $derived(provider?.model ? `Empty: ${provider.model}, the provider's default.` : "This provider has no default: name the model.");
  /* The variables the form started from .env, by name: said once, since the run gets every value anyway. */
  const fromEnv = $derived(view?.fromEnv ?? []);

  /* The eval's closed sets, as the supervisor read them from the code. */
  const scenarioChoices = $derived(["", ...(view?.catalog.scenarios.map((s) => s.id) ?? [])]);
  const arenaChoices = $derived(["", ...(view?.catalog.arena.map((a) => a.name) ?? [])]);
  const agentChoices = $derived(view?.catalog.agents.map((a) => a.name) ?? []);
  const scenario = $derived(view && d ? scenarioOf(d, view) : null);
  const evalAgent = $derived(view && d ? (view.catalog.agents.find((a) => a.name === d?.evalAgent) ?? null) : null);
  /* The Model card means something for an agent run, and for an eval whose agent is the brain's. */
  const modelShown = $derived(kind === "agent" || evalAgent?.model === true);

  function scenarioText(choice: string): string {
    if (choice === "") return "choose a scenario";
    const s = view?.catalog.scenarios.find((x) => x.id === choice);
    return s ? `${s.id} — ${s.title.length > 80 ? `${s.title.slice(0, 80)}…` : s.title}` : choice;
  }

  function arenaText(choice: string): string {
    if (choice === "") return "choose a level or a drill";
    const a = view?.catalog.arena.find((x) => x.name === choice);
    return a ? `${a.name} (${a.kind}, ${a.scenario})` : choice;
  }

  function agentText(choice: string): string {
    const a = view?.catalog.agents.find((x) => x.name === choice);
    return a ? `${a.name} — ${a.description.length > 70 ? `${a.description.slice(0, 70)}…` : a.description}` : choice;
  }

  /* fw3: an eval in a new world gets a server made for it: no pool server is chosen, and none of a pool server's rules is asked. */
  const newWorld = $derived(d !== null && inNewWorld(d));
  const serverWhy = $derived(d && !newWorld ? whyNot(d.server) : null);
  const besideJob = $derived(d && !newWorld ? besideOf(d.server) : null);
  const leftJob = $derived(d && !newWorld ? leftOf(d.server) : null);
  /* A recording is a pool server's (ServerReplay there): not an option in a new world. */
  $effect(() => {
    if (d && newWorld && d.record) d.record = false;
  });
  const blocked = $derived.by((): string | null => {
    if (readOnly) return "This page is read-only.";
    if (!view) return "The form is not loaded.";
    if (!view.envFile) return `${view.checkout} has no .env: copy .env.example to .env and fill it in.`;
    if (runs && !runs.box.up) return runs.box.problem ?? "The box is not up: npm run box:up on this PC.";
    const gated = d !== null && d.kind !== "agent" && d.gate;
    if (runs && !gated && runs.starting >= runs.maxStarting) return `${runs.starting} runs are starting: wait until one is up.`;
    if (serverWhy) return `Server ${d?.server}: ${serverWhy}.`;
    if (d && d.kind === "agent" && d.bots.length === 0) return "Name at least one bot.";
    if (d && besideJob) {
      const twice = d.bots.filter((b) => namesOfJob(besideJob).some((x) => x.toLowerCase() === b.toLowerCase()));
      if (twice.length > 0) return `${twice.join(", ")} ${twice.length === 1 ? "plays" : "play"} on server ${d.server} already: an agent beside it needs a name of its own.`;
      if (d.record) return `An agent beside ${besideJob} starts without "Record this run": a recording's start takes the server's lock.`;
    }
    if (d && d.kind === "eval" && d.scenario === "") return "Choose a scenario.";
    if (d && d.kind === "arena" && d.arena === "") return "Choose a level or a drill.";
    if (problem) return problem;
    if (!preview || checking) return "Checking…";
    return null;
  });

  const shownModel = $derived(view && d ? modelText(d, view) : null);

  async function launch(): Promise<void> {
    if (!d || !preview || blocked || !view) return;
    const body = sent();
    const yes = await ask(launchQuestion($state.snapshot(d) as RunDescription, preview, view));
    if (!yes) return;
    launching = true;
    const answer = await supervisor.launch(body as unknown as RunDescription);
    launching = false;
    if (answer.ok && answer.value) {
      toast(answer.value.message.replace(/^run/, "Run"), "ok");
      onlaunched(answer.value.id);
    } else toast(`Not launched: ${answer.detail}`, "error");
  }

  function reset(): void {
    if (!view || !d) return;
    d = { ...structuredClone(view.byKind[d.kind]), server: free[0] ?? 1 };
  }

  /* Kept as a preset: the run as the form says it, and the chosen server's saved settings if wanted. */
  let presetName = $state("");
  let withServer = $state(false);
  let saving = $state(false);
  const chosenServer = $derived(d ? (pool.servers.find((s) => s.n === d?.server) ?? null) : null);
  const presetBlocked = $derived.by((): string | null => {
    if (readOnly) return "This page is read-only.";
    if (supervisor.presets && !supervisor.presets.writable) return "The presets' file cannot be read now.";
    if (!/^[A-Za-z0-9_-](?:[A-Za-z0-9 _-]{0,38}[A-Za-z0-9_-])?$/.test(presetName.trim())) return 'A name of 1 to 40 letters, digits, spaces, "-" and "_".';
    if (problem) return "The form does not check yet.";
    if (newWorld) return "An eval in a new world names no pool server: a preset starts a run on a pool server. Start it from here.";
    return null;
  });

  async function savePreset(): Promise<void> {
    if (!d || presetBlocked) return;
    const name = presetName.trim();
    const settings = withServer && chosenServer ? { ...chosenServer.wanted } : null;
    const exists = supervisor.presets?.presets.some((p) => p.name?.toLowerCase() === name.toLowerCase()) ?? false;
    if (exists) {
      const yes = await ask({ title: `Replace the preset ${name}?`, body: "A preset of that name exists; it is replaced by this form's run, under its id.", confirm: "Replace it" });
      if (!yes) return;
    }
    saving = true;
    const answer = await supervisor.savePreset(name, sent() as unknown as RunDescription, settings, exists);
    saving = false;
    if (answer.ok && answer.value) {
      toast(`${answer.value.message.replace(/^preset/, "Preset")}: it is on Presets`, "ok");
      presetName = "";
    } else toast(`Preset not saved: ${answer.detail}`, "error");
  }
</script>

{#if loadProblem && !view}
  <EmptyState icon="alert" title="The Launch form could not be loaded">
    <p>{loadProblem}</p>
    {#snippet actions()}
      <button type="button" class="primary" onclick={() => void supervisor.options(true).then((a) => (loadProblem = a.ok ? null : a.detail))}>Try again</button>
    {/snippet}
  </EmptyState>
{:else if !view || !d}
  <p class="quiet">Asking the supervisor for the form…</p>
{:else}
  {#each view.problems as p (p)}
    <p class="notice warn"><Icon name="alert" size={16} /> {p}</p>
  {/each}
  {#if runs && !runs.box.up}
    <p class="notice bad"><Icon name="alert" size={16} /> {runs.box.problem}</p>
  {/if}
  {#if !view.envFile}
    <p class="notice bad"><Icon name="alert" size={16} /> {view.checkout} has no .env: a run reads its settings and keys there. Copy .env.example to .env and fill it in.</p>
  {/if}

  <div class="kinds" role="radiogroup" aria-label="What runs">
    {#each ["agent", "eval", "arena"] as const as k (k)}
      <button type="button" role="radio" aria-checked={kind === k} class:primary={kind === k} onclick={() => setKind(k)}>{KIND_NAMES[k]}</button>
    {/each}
    <span class="quiet">{spec("kind")?.help}</span>
  </div>

  <div class="cards">
    <Card title={newWorld ? "World" : "Server"} note={newWorld ? "A server made for this run and removed after it" : "One run per server, but agents beside agents; its lock is the run's while it plays"}>
      {@const s = spec("server")}
      {@const w = spec("world")}
      {#if kind === "eval" && w}<OptionField spec={w} bind:value={d.world} error={errorOf(w)} />{/if}
      {#if newWorld}
        <p class="quiet">
          No pool server is used or changed. The supervisor makes the run's server before its container starts (a minute or two, and only if one more server fits into Docker's memory)
          and removes it when the run has ended.
          {#if scenario?.wholeRun}This scenario is a whole run: its world has a random seed that nobody has loaded, the bot joins it as a player does, and the world is kept beside the run's trace. One run per start.{:else if scenario}This scenario gets a new world of the tests' seed and starts by command at a spot of it, as before.{/if}
        </p>
      {:else}
        <Field label="Pool server" note={serverWhy ? undefined : s?.help} error={serverWhy ? `Server ${d.server}: ${serverWhy}` : null}>
          <select id="run-server" value={String(d.server)} onchange={(e) => d && (d.server = Number(e.currentTarget.value))}>
            {#each pool.servers as server (server.n)}
              {@const why = whyNot(server.n)}
              {@const by = why === null ? besideOf(server.n) : null}
              <option value={String(server.n)} disabled={why !== null}>Server {server.n} — {why ?? (by ? `one more agent beside ${by}` : leftOf(server.n) !== null ? "up and free (a killed run's lock is cleared at the start)" : "up and free")}</option>
            {/each}
          </select>
        </Field>
        {#if free.length === 0}<p class="quiet">No server is up and free: start one on Servers, or wait for a run to end.</p>{/if}
        {#if besideJob}<p class="quiet">{besideJob} plays on server {d.server}: this agent joins as one more player beside it (<code>--beside</code>), with no lock of its own while that one runs, and takes the lock when it has ended. Each agent keeps its own task and memory of the world.</p>{/if}
        {#if leftJob}<p class="quiet">Server {d.server}'s lock was left by a run of the box that was killed ({leftJob}): nobody plays there, and this start clears the lock.</p>{/if}
      {/if}
    </Card>

    {#if kind === "agent"}
      <Card title="Bots" note="One name each; more than one is a team in one process">
        {#snippet actions()}
          {#if d && d.bots.length > 1}<Badge tone="info">team of {d.bots.length}</Badge>{:else if d && d.bots.length === 1}<Badge>one agent</Badge>{/if}
        {/snippet}
        {@const s = spec("bots")}
        {#if s}<OptionField spec={s} bind:value={d.bots} error={errorOf(s)} note="Names of 1 to 16 letters, digits or _, separated by commas. Two or more share the world's memory and the team's board." />{/if}
      </Card>

      <Card title="Task" note="What the agents do first">
        <div class="fields">
          {#each inCard("task") as s (s.key)}<OptionField spec={s} bind:value={d[s.key]} error={errorOf(s)} {kind} />{/each}
        </div>
      </Card>
    {:else}
      <Card title={kind === "eval" ? "Eval" : "Arena"} note={kind === "eval" ? "A scenario of the eval's registry, read from this checkout's code" : "A level or a drill of the arena, run as npm run arena runs it"}>
        {#snippet actions()}
          {#if scenario?.teamOf}<Badge tone="info">team of {scenario.teamOf}</Badge>{/if}
          {#if scenario?.subAgents}<Badge tone="info">sub-agents</Badge>{/if}
        {/snippet}
        <div class="fields">
          {#each inCard("eval") as s (s.key)}
            {#if s.key === "scenario"}
              <OptionField spec={s} bind:value={d[s.key]} error={errorOf(s)} choiceList={scenarioChoices} choiceText={scenarioText} />
              {#if scenario}<p class="line"><Icon name="info" size={16} /> {scenarioFacts(scenario)}</p>{/if}
            {:else if s.key === "arena"}
              <OptionField spec={s} bind:value={d[s.key]} error={errorOf(s)} choiceList={arenaChoices} choiceText={arenaText} />
              {#if scenario}<p class="line"><Icon name="info" size={16} /> {scenario.id}: {scenarioFacts(scenario)}</p>{/if}
            {:else if s.key === "evalAgent"}
              <OptionField spec={s} bind:value={d[s.key]} error={errorOf(s)} choiceList={agentChoices} choiceText={agentText} />
            {:else}
              <OptionField spec={s} bind:value={d[s.key]} error={errorOf(s)} {kind} />
            {/if}
          {/each}
        </div>
      </Card>
    {/if}

    {#if modelShown}
      <Card title="Model" note="Who answers the agents' calls; empty fields take the provider's defaults">
        <div class="fields">
          {#each inCard("model") as s (s.key)}
            {#if s.key === "provider"}
              <OptionField spec={s} bind:value={d[s.key]} error={errorOf(s)} choiceText={providerText} />
            {:else if s.key === "model"}
              <OptionField spec={s} bind:value={d[s.key]} error={errorOf(s)} note={modelNote} />
            {:else}
              <OptionField spec={s} bind:value={d[s.key]} error={errorOf(s)} choiceText={(c) => (c === "" ? "the default" : c)} />
            {/if}
          {/each}
        </div>
      </Card>
    {:else}
      <Card title="Model" note="The agent under test calls no model of this card">
        <p class="quiet">{`The agent ${evalAgent?.name ?? ""} calls no model.`} The card's variables still go to the run as they are, and decide nothing.</p>
      </Card>
    {/if}

    <Card title="Sub-agents" note="Started by the model while it works, each a player of its own">
      <div class="fields">
        {#each inCard("subagents") as s (s.key)}
          {#if shown(s)}<OptionField spec={s} bind:value={d[s.key]} error={errorOf(s)} {kind} />{/if}
        {/each}
      </div>
      {#if preview}<p class="line"><Icon name="info" size={16} /> {preview.agentsLine}</p>{/if}
    </Card>

    <Card title="Behaviour" note="How the agents act and speak">
      <div class="fields">
        {#each inCard("behaviour") as s (s.key)}
          {#if shown(s)}<OptionField spec={s} bind:value={d[s.key]} error={errorOf(s)} {kind} />{/if}
        {/each}
      </div>
    </Card>

    <Card title="Before the start" note={kind !== "agent" ? "As the owner's script does before a long run; each can be cancelled while it waits" : "What the supervisor does on the server before the run takes it"}>
      <div class="fields">
        {#each inCard("before") as s (s.key)}
          {#if shown(s)}<OptionField spec={s} bind:value={d[s.key]} error={errorOf(s)} {kind} />{/if}
        {/each}
      </div>
      {#if newWorld}
        <p class="quiet">In a new world the run's server is made with this difficulty ("as it is": easy), and the run is not recorded (ServerReplay records on a pool server).</p>
      {:else if d.record && !replayOnChosen}
        <p class="quiet">Server {d.server} does not run Fabric with ServerReplay now: a recorded run is refused there. Configure it on Servers and restart it first.</p>
      {/if}
    </Card>

    <Card title="Run" note="Where its traces go, and the code it runs">
      <div class="fields">
        {#each inCard("run") as s (s.key)}<OptionField spec={s} bind:value={d[s.key]} error={errorOf(s)} {kind} />{/each}
      </div>
      <p class="quiet">The image: <code>{view.image}</code>, built from <code>{view.checkout}</code>.</p>
    </Card>
  </div>

  <Card title="Review" note="What Launch starts, what it is to the budget, and the command that does the same">
    {#snippet actions()}
      <button type="button" class="ghost" onclick={reset}>Reset</button>
      <button type="button" class="primary with-icon" disabled={!!blocked || launching} title={blocked ?? undefined} onclick={() => void launch()}><Icon name="play" size={16} /> Launch</button>
    {/snippet}
    {#if problem && !(kind === "agent" && d.bots.length === 0 && /^Bots/.test(problem)) && !(kind !== "agent" && /is needed: choose/.test(problem))}
      <p class="notice bad" role="alert"><Icon name="alert" size={16} /> {problem}</p>
    {:else if blocked && blocked !== "Checking…"}
      <p class="notice warn"><Icon name="alert" size={16} /> {blocked}</p>
    {/if}
    {#if preview}
      <dl class="summary">
        <dt>Starts</dt>
        <dd>
          {#if kind === "agent"}{preview.team ? `a team of ${d.bots.length}: ${d.bots.join(", ")}` : (d.bots[0] ?? "—")}{:else}{preview.what}{/if}{newWorld ? "" : ` on server ${d.server}`}{besideJob ? `, beside ${besideJob} (--beside)` : ""}{shownModel ? `, with ${shownModel}` : ""}
        </dd>
        <dt>Sub-agents</dt>
        <dd>{preview.agentsLine}</dd>
        {#if preview.money}
          <dt>Budget</dt>
          <dd class="warn">{preview.money}</dd>
        {/if}
        <dt>Before it</dt>
        <dd>
          <ol class="steps">{#each preview.before as line (line)}<li>{line}</li>{/each}</ol>
        </dd>
      </dl>
      <p class="quiet">
        Every value below goes to the run, each one on or off, default or not: neither .env's agent settings nor the dashboard's Settings file decide anything for a
        run started here.{#if fromEnv.length > 0} The form started from the checkout's .env for {fromEnv.join(", ")}.{/if} The keys, and nothing else of .env, the run reads
        from .env in the box.
      </p>
      <p class="label">Variables ({preview.env.length}), exactly as the run gets them</p>
      <ul class="words">{#each preview.env as v (v.name)}<li><code>{v.name}={v.value}</code>{#if v.value === ""}<span class="quiet"> (empty: the default)</span>{/if}</li>{/each}</ul>
      <p class="label">Arguments ({preview.args.length}), one word each, after <code>{preview.entry.join(" ")}</code></p>
      <ul class="words">{#each preview.args as a, i (i)}<li><code>{a}</code></li>{/each}</ul>
      <p class="quiet">The supervisor starts it directly in a container of the box with these, no shell and no npm, detached and labelled as its own.</p>
      {#if preview.command && preview.boxCommand}
        <p class="label">The same on this PC (Windows PowerShell 5.1 and PowerShell 7){#if kind !== "agent"}, without the steps before it{/if}</p>
        <pre class="command">{preview.command}</pre>
        <p class="label">The same in the box, from a shell that sets no other MC_ or BRAIN_ variable</p>
        <pre class="command">{preview.boxCommand}</pre>
        <p class="quiet">An empty value is written as one space: PowerShell removes a variable set to '' (and .env would then fill it); the agent reads a space as empty. The $env: lines stay set in that PowerShell window.</p>
      {:else if preview.noCommand}
        <p class="quiet">{preview.noCommand}</p>
      {/if}
    {/if}
  </Card>

  <Card title="Keep as a preset" note="This form's run under a name, started later from Presets or the Overview">
    {#snippet actions()}
      <button type="button" class="with-icon" disabled={!!presetBlocked || saving} title={presetBlocked ?? undefined} onclick={() => void savePreset()}><Icon name="plus" size={16} /> Save preset</button>
    {/snippet}
    <div class="preset-row">
      <Field label="Name" note={'1 to 40 letters, digits, spaces, "-" and "_"; a name that exists asks to be replaced.'}>
        <input id="preset-name" type="text" maxlength="40" spellcheck="false" autocomplete="off" bind:value={presetName} placeholder="z1 long run" />
      </Field>
      <label class="check-row">
        <input type="checkbox" bind:checked={withServer} />
        <span>With server {d.server}'s settings{chosenServer ? ` (${typeText(chosenServer.wanted)}, seed ${seedText(chosenServer.wanted.seed)}, ${chosenServer.wanted.difficulty})` : ""}</span>
      </label>
    </div>
    <p class="quiet">
      A preset keeps what this form sends, checked as Launch checks it, and nothing of .env. Starting it asks the same question as Launch; it saves the server's
      settings only on a server that is not up, starts the server if it is down, and never restarts one that is up.
    </p>
  </Card>
{/if}

<style>
  .cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(var(--col-right), 1fr)); gap: var(--space-4); align-items: start; }
  .kinds { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2); }
  .fields { display: flex; flex-direction: column; gap: var(--space-4); }
  .quiet { margin: 0; color: var(--muted); font-size: var(--text-sm); }
  .line { display: flex; align-items: flex-start; gap: var(--space-2); margin: 0; color: var(--muted); font-size: var(--text-sm); }
  .notice { display: flex; align-items: flex-start; gap: var(--space-2); margin: 0; font-size: var(--text-sm); }
  .notice.warn { color: var(--warn); }
  .notice.bad { color: var(--danger); }
  .summary { display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: var(--space-2) var(--space-4); margin: 0; font-size: var(--text-sm); }
  dt { color: var(--muted); }
  dd { margin: 0; min-width: 0; overflow-wrap: anywhere; }
  dd.warn { color: var(--warn); }
  .steps { margin: 0; padding-left: var(--space-5); }
  .words { margin: 0; padding: 0; list-style: none; display: flex; flex-wrap: wrap; gap: var(--space-1) var(--space-3); }
  .label { margin: var(--space-2) 0 0; color: var(--muted); font-size: var(--text-xs); font-weight: 600; }
  .command {
    margin: 0;
    padding: var(--space-3) var(--space-4);
    background: var(--input-bg);
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    font-size: var(--text-xs);
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  code { font-size: var(--text-xs); }
  .with-icon { display: inline-flex; align-items: center; gap: var(--space-2); }
  .preset-row { display: flex; flex-wrap: wrap; align-items: flex-end; gap: var(--space-4); }
  .preset-row > :global(*) { flex: 1 1 var(--col-right); }
  .check-row { display: inline-flex; align-items: center; gap: var(--space-2); font-size: var(--text-sm); }
  .check-row input { width: auto; margin: 0; }
</style>
