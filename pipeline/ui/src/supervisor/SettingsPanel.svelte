<script lang="ts">
  /* A server's settings (stage 3): Fabric or vanilla, ServerReplay (Fabric
     only), seed, difficulty. Each change is saved at once and is what the
     server gets at its next start; one that runs is restarted to apply it,
     which is asked first. The supervisor checks every value again: these
     checks only say early what it would refuse. */
  import Card from "../ui/Card.svelte";
  import Field from "../ui/Field.svelte";
  import Switch from "../ui/Switch.svelte";
  import { toast } from "../ui/toast.svelte";
  import { isUp, modName, pendingText, seedKept } from "./describe";
  import { supervisor } from "./supervisor.svelte";
  import type { Difficulty, PoolView, ServerSettings, ServerView } from "./types";

  let { server, pool, readOnly, onapply, onclose }: {
    server: ServerView;
    pool: PoolView;
    readOnly: boolean;
    onapply: () => void;
    onclose: () => void;
  } = $props();

  /* The supervisor's closed set (src/supervisor/settings.ts), typed by its own types. */
  const DIFFICULTIES: Difficulty[] = ["peaceful", "easy", "normal", "hard"];
  /* 21h: empty is no seed, a new world of a random one (settings.ts isSeedSetting). */
  const SEED = /^([A-Za-z0-9_.+-]{1,64})?$/;

  let seed = $state("");
  let shownFor = 0;
  let saving = $state(false);

  /* The field follows the server shown, not every look at the pool. */
  $effect.pre(() => {
    if (server.n !== shownFor) {
      shownFor = server.n;
      seed = server.wanted.seed;
    }
  });

  const seedError = $derived(SEED.test(seed) ? null : 'Empty (a random world), or letters, digits and "-_.+", 1 to 64 of them');
  const pending = $derived(pendingText(server));
  const disabled = $derived(readOnly || saving);

  async function save(change: Partial<ServerSettings>): Promise<void> {
    const next: ServerSettings = { ...server.wanted, ...change };
    if (next.type === "VANILLA") next.replay = false;
    saving = true;
    const answer = await supervisor.save(server.n, next);
    saving = false;
    if (!answer.ok) {
      toast(`Server ${server.n}: not saved. ${answer.detail}`, "error");
      return;
    }
    toast(isUp(server) ? `Server ${server.n}: saved; restart it to apply` : server.foreignWorld ? `Server ${server.n}: saved; a start leaves its container as it is` : `Server ${server.n}: saved for its next start`, "ok");
  }

  function saveSeed(): void {
    if (seedError || seed === server.wanted.seed) return;
    void save({ seed });
  }
</script>

<Card title="Server {server.n}: settings" note="Saved at once; a server that runs gets them when it is restarted">
  {#snippet actions()}
    {#if pending && server.container && isUp(server)}
      <button type="button" class="primary" disabled={readOnly || !!server.busy} onclick={onapply}>Restart to apply</button>
    {/if}
    <button type="button" class="ghost" onclick={onclose}>Close</button>
  {/snippet}

  <div class="form">
    <div class="switches">
      <Switch
        label="Fabric"
        note={server.wanted.type === "FABRIC" ? `with ${pool.mods.base.map(modName).join(", ")}` : "off: the vanilla server"}
        checked={server.wanted.type === "FABRIC"}
        {disabled}
        onchange={(on) => void save({ type: on ? "FABRIC" : "VANILLA" })}
      />
      <Switch
        label="ServerReplay"
        note={server.wanted.type === "FABRIC" ? `installed with ${pool.mods.replay.map(modName).filter((m) => m !== "server-replay").join(", ")}; records nothing until told to` : "a Fabric mod: needs Fabric"}
        checked={server.wanted.replay}
        disabled={disabled || server.wanted.type !== "FABRIC"}
        onchange={(on) => void save({ replay: on })}
      />
    </div>
    <div class="fields">
      <Field label="Seed" note={server.worldExists ? "Used for a new world only: this server's world keeps its own. Empty: a random one" : "The world is made from it at the first start; empty: a random one"} error={seedError}>
        <input
          type="text"
          bind:value={seed}
          maxlength="64"
          placeholder="none: a random world"
          spellcheck="false"
          autocomplete="off"
          {disabled}
          onchange={saveSeed}
          onkeydown={(event) => event.key === "Enter" && saveSeed()}
        />
      </Field>
      <Field label="Difficulty" note="Set again at every start of the server">
        <select value={server.wanted.difficulty} {disabled} onchange={(event) => void save({ difficulty: (event.currentTarget as HTMLSelectElement).value as Difficulty })}>
          {#each DIFFICULTIES as difficulty (difficulty)}
            <option value={difficulty}>{difficulty}</option>
          {/each}
        </select>
      </Field>
    </div>
    {#if seedKept(server)}
      <p class="quiet">The saved seed differs from the world's: it is used once the world is reset (not offered yet).</p>
    {/if}
    {#if readOnly}
      <p class="quiet">This control service is read-only (CONTROL_READONLY=on): nothing can be changed from here.</p>
    {/if}
  </div>
</Card>

<style>
  .form { display: flex; flex-direction: column; gap: var(--space-4); }
  .switches { display: flex; flex-wrap: wrap; gap: var(--space-2) var(--space-6); }
  .fields { display: grid; grid-template-columns: repeat(auto-fit, minmax(var(--col-left), 1fr)); gap: var(--space-4); }
  .quiet { margin: 0; color: var(--muted); font-size: var(--text-sm); }
</style>
