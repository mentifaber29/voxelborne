<script lang="ts">
  /* Checks (stage 7): the server tests, `npm run test:body` on one server and
     `npm run test:shards` spread over the servers chosen, started by the
     supervisor on this PC. One check at a time. A server is offered only when it
     is up and its lock is free; the tools take their locks themselves and speak
     to the servers by their own rules (test:shards asks each over RCON and sets
     its difficulty); the supervisor adds nothing. A start asks first: bots
     join the server and the tests change its world. */
  import Badge from "../ui/Badge.svelte";
  import Card from "../ui/Card.svelte";
  import EmptyState from "../ui/EmptyState.svelte";
  import { ask } from "../ui/confirm.svelte";
  import { toast } from "../ui/toast.svelte";
  import ProgramCard from "./ProgramCard.svelte";
  import { supervisor } from "./supervisor.svelte";

  let { readOnly = false }: { readOnly?: boolean } = $props();
  $effect(() => supervisor.need("programs"));

  const view = $derived(supervisor.programs);
  const body = $derived(view?.programs.find((p) => p.id === "test-body") ?? null);
  const shards = $derived(view?.programs.find((p) => p.id === "test-shards") ?? null);
  const free = $derived(view?.servers.filter((s) => s.up && s.lock === "free").map((s) => s.n) ?? []);
  let chosen = $state<number[]>([]);
  /* A server that is no longer free leaves the choice. */
  const picked = $derived(chosen.filter((n) => free.includes(n)));

  function toggle(n: number): void {
    chosen = chosen.includes(n) ? chosen.filter((x) => x !== n) : [...chosen, n].sort((a, b) => a - b);
  }

  async function startBody(): Promise<void> {
    if (picked.length !== 1) {
      toast("Choose one server for the server tests on one server", "warn");
      return;
    }
    const n = picked[0];
    const yes = await ask({
      title: `Run the server tests on server ${n}?`,
      body: `Every *.itest.ts file, one after the other, on server ${n}: the tool takes its lock until the last file, its bots join, and the tests set blocks, items and the difficulty there. It takes a long time (hours for all files). Nothing else starts on server ${n} meanwhile.`,
      confirm: `Run on server ${n}`,
    });
    if (!yes) return;
    const answer = await supervisor.startProgram("test-body", { server: n });
    toast(answer.ok ? (answer.value?.message ?? "Started") : `Not started: ${answer.detail}`, answer.ok ? "ok" : "error");
  }

  async function startShards(): Promise<void> {
    if (picked.length === 0) {
      toast("Choose at least one server", "warn");
      return;
    }
    const list = picked.join(", ");
    const yes = await ask({
      title: `Spread the server tests over server${picked.length === 1 ? "" : "s"} ${list}?`,
      body: `The tool takes the lock of each server ${list}, asks each over RCON whether it answers, and sets its difficulty to the pool's before each file; bots join and the tests change the worlds. Each server is free again once its share is done. Logs go to runs/itest_<time>/.`,
      confirm: "Run spread",
    });
    if (!yes) return;
    const answer = await supervisor.startProgram("test-shards", { servers: picked });
    toast(answer.ok ? (answer.value?.message ?? "Started") : `Not started: ${answer.detail}`, answer.ok ? "ok" : "error");
  }
</script>

{#if !view}
  {#if supervisor.programsProblem}
    <EmptyState icon="alert" title="The checks could not be read"><p>{supervisor.programsProblem}</p></EmptyState>
  {:else}
    <p class="quiet">Asking the supervisor…</p>
  {/if}
{:else}
  <Card title="Servers for a check" note="Up, with a free lock: the others are not offered">
    <div class="servers">
      {#each view.servers as s (s.n)}
        {@const usable = s.up && s.lock === "free"}
        <label class="server" class:off={!usable} title={usable ? "" : s.lock === "held" ? `in use by ${s.holder ?? "a job"}` : s.lock === "unreadable" ? "its lock cannot be read" : "not up"}>
          <input type="checkbox" disabled={!usable || readOnly} checked={picked.includes(s.n)} onchange={() => toggle(s.n)} />
          <strong>{s.n}</strong>
          <Badge tone={usable ? "ok" : s.lock === "held" ? "warn" : "neutral"}>{usable ? "free" : s.lock === "held" ? "in use" : s.lock === "unreadable" ? "lock?" : "not up"}</Badge>
        </label>
      {/each}
    </div>
  </Card>
  <section class="grid" aria-label="Checks">
    {#if body}<ProgramCard program={body} {readOnly} startLabel={picked.length === 1 ? `Run on server ${picked[0]}` : "Run on one server"} onstart={startBody} />{/if}
    {#if shards}<ProgramCard program={shards} {readOnly} startLabel={picked.length > 0 ? `Run spread over ${picked.join(", ")}` : "Run spread"} onstart={startShards} />{/if}
  </section>
{/if}

<style>
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 420px), 1fr)); gap: var(--space-4); align-items: start; }
  .servers { display: flex; flex-wrap: wrap; gap: var(--space-2); }
  .server { display: inline-flex; align-items: center; gap: var(--space-2); padding: var(--space-2) var(--space-3); border: 1px solid var(--line); border-radius: var(--radius-md); background: var(--panel-2); cursor: pointer; }
  .server.off { opacity: 0.55; cursor: not-allowed; }
  .quiet { margin: 0; color: var(--muted); font-size: var(--text-sm); }
</style>
