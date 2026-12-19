<script lang="ts">
  /* The page's own building blocks, all on one page (ui1): `#/kit`, in no
     menu. What is built from here on is put together from these, and this is
     where a change to one of them is looked at before it is used anywhere.
     Loaded only when the address names it. */
  import Badge from "./Badge.svelte";
  import Card from "./Card.svelte";
  import EmptyState from "./EmptyState.svelte";
  import Field from "./Field.svelte";
  import Icon, { ICON_NAMES } from "./Icon.svelte";
  import PageHeader from "./PageHeader.svelte";
  import StatTile from "./StatTile.svelte";
  import Switch from "./Switch.svelte";
  import Tabs from "./Tabs.svelte";
  import { ask } from "./confirm.svelte";
  import { toast } from "./toast.svelte";

  const SURFACES = ["--bg", "--panel", "--panel-2", "--panel-3", "--line", "--line-strong"];
  const INKS = ["--text", "--muted", "--faint", "--accent", "--warn", "--danger", "--info"];
  const SIZES = ["--text-xs", "--text-sm", "--text-md", "--text-lg", "--text-xl", "--text-2xl", "--text-3xl"];

  type Part = "servers" | "launch" | "running";
  let part = $state<Part>("servers");
  let fabric = $state(true);
  let replay = $state(false);
  let name = $state("Alex");
  let agents = $state(4);
  let build = $state("on");
  let answer = $state("not asked yet");

  const agentsError = $derived(Number.isInteger(agents) && agents >= 2 && agents <= 16 ? null : "A whole number from 2 to 16");

  async function askToStop() {
    const yes = await ask({
      title: "Stop server 3?",
      body: "Its world stays on the disk. A run that holds the server loses its connection.",
      confirm: "Stop server",
      danger: true,
    });
    answer = yes ? "confirmed" : "cancelled";
  }
</script>

<PageHeader title="UI kit" note="The building blocks of this page, as they are drawn now">
  <Badge tone="info">in no menu</Badge>
</PageHeader>

<main class="kit">
  <Card title="Buttons" note="One primary action per view; the rest are plain or ghost. Danger is for what stops or deletes.">
    <div class="kit-row">
      <button type="button" class="primary">Launch</button>
      <button type="button">Save as preset</button>
      <button type="button" class="ghost">Cancel</button>
      <button type="button" class="danger">Stop server</button>
      <button type="button" disabled>Not now</button>
    </div>
    <div class="kit-row">
      <button type="button" class="primary large">Large</button>
      <button type="button">Default</button>
      <button type="button" class="small">Small</button>
      <button type="button"><Icon name="refresh" size={16} /></button>
    </div>
  </Card>

  <Card title="Fields" note="A name above, the control, and below it what the value means or what is wrong with it. A value that starts or costs something beyond the field says so in red under the note (ctl6).">
    <div class="kit-grid">
      <Field label="Bot name" note="1 to 16 letters, digits or _"><input type="text" bind:value={name} /></Field>
      <Field label="Max agents in the game" note="2 to 16, the roots and their sub-agents" error={agentsError}>
        <input type="number" min="2" max="10" step="1" bind:value={agents} />
      </Field>
      <Field label="Server">
        <select>
          <option>Server 1 · Fabric</option>
          <option>Server 4 · Vanilla</option>
        </select>
      </Field>
      <Field label="Build tools" note="off: no build tools. auto: offered to a building task. on: always." danger={build === "off" ? null : "Launching starts the build services on this PC unless they answer already."}>
        <select bind:value={build}>
          <option>off</option>
          <option>auto</option>
          <option>on</option>
        </select>
      </Field>
    </div>
    <Field label="Goal"><textarea rows="2">Get a stone pickaxe</textarea></Field>
    <div class="kit-row">
      <Switch bind:checked={fabric} label="Fabric" note="Off: a plain vanilla server" />
      <Switch bind:checked={replay} label="ServerReplay" note="The recording mod" disabled={!fabric} />
      <label class="field field-check"><input type="checkbox" checked /> <span>urgent</span></label>
    </div>
  </Card>

  <Card title="States" note="A colour is a state's meaning, never decoration.">
    <div class="kit-row">
      <Badge>Stopped</Badge>
      <Badge tone="ok" dot>Running</Badge>
      <Badge tone="warn" dot>In use</Badge>
      <Badge tone="bad" dot>Out of memory</Badge>
      <Badge tone="info">Fabric</Badge>
    </div>
    <div class="kit-tiles">
      <StatTile label="Servers up" value="3 / 9" note="2 held by a run" />
      <StatTile label="Agents in the game" value={agents} tone="ok" note="of at most 16" />
      <StatTile label="Budget" value="82%" tone="warn" note="$4.10 of $5.00" />
      <StatTile label="Deaths" value="95" tone="bad" note="in 112 runs" />
    </div>
  </Card>

  <Card title="Tabs" note="The parts of one page; left and right move along them.">
    <Tabs
      label="Parts of the control page"
      bind:value={part}
      items={[
        { id: "servers", label: "Servers", count: 9 },
        { id: "launch", label: "Launch" },
        { id: "running", label: "Running", count: 2 },
      ]}
    />
    <p class="kit-quiet">Open: {part}</p>
  </Card>

  <Card title="Questions and answers" note="A question before what cannot be taken back; a line in the corner for what an action came to.">
    {#snippet actions()}
      <button type="button" class="small" onclick={() => toast("Server 3 is starting", "ok")}>Toast</button>
      <button type="button" class="small" onclick={() => toast("Server 3 did not answer after 900 s", "error")}>Error toast</button>
    {/snippet}
    <div class="kit-row">
      <button type="button" class="danger" onclick={askToStop}>Stop server 3</button>
      <span class="kit-quiet">The answer: {answer}</span>
    </div>
  </Card>

  <Card title="Nothing here yet">
    <EmptyState icon="server" title="Start your first server">
      <p>A server is a Minecraft world the agents play in. Nine of them fit this pool.</p>
      {#snippet actions()}<button type="button" class="primary">Start server 1</button>{/snippet}
    </EmptyState>
  </Card>

  <Card title="Colours and type" note="The tokens of app.css: nothing on the page writes a colour or a size of its own.">
    <div class="kit-swatches">
      {#each SURFACES as token (token)}
        <div class="swatch-card"><i style:background="var({token})"></i><code>{token}</code></div>
      {/each}
    </div>
    <div class="kit-swatches">
      {#each INKS as token (token)}
        <div class="swatch-card"><i style:background="var({token})"></i><code>{token}</code></div>
      {/each}
    </div>
    <div class="kit-type">
      {#each SIZES as token (token)}
        <p style:font-size="var({token})">Ender dragon <code>{token}</code></p>
      {/each}
    </div>
  </Card>

  <Card title="Icons" note="Drawn in Icon.svelte; an icon takes the colour of the text around it.">
    <div class="kit-icons">
      {#each ICON_NAMES as icon (icon)}
        <div class="icon-card"><Icon name={icon} size={22} /><code>{icon}</code></div>
      {/each}
    </div>
  </Card>
</main>

<style>
  .kit {
    flex: 1 1 auto;
    min-height: 0;
    overflow-y: auto;
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 520px), 1fr));
    align-content: start;
    align-items: start;
    gap: var(--space-4);
    padding: var(--space-5);
  }
  .kit-row { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-3); }
  .kit-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: var(--space-4); align-items: start; }
  .kit-tiles { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: var(--space-3); }
  .kit-tiles :global(.tile) { background: var(--panel-2); }
  .kit-quiet { margin: 0; color: var(--muted); font-size: var(--text-sm); }
  .kit-swatches { display: grid; grid-template-columns: repeat(auto-fill, minmax(120px, 1fr)); gap: var(--space-2); }
  .swatch-card { display: flex; flex-direction: column; gap: 6px; }
  .swatch-card i { height: 40px; border: 1px solid var(--line-strong); border-radius: var(--radius-md); }
  .kit code { color: var(--muted); font-size: var(--text-xs); }
  .kit-type p { margin: 0 0 4px; display: flex; align-items: baseline; gap: var(--space-3); }
  .kit-icons { display: grid; grid-template-columns: repeat(auto-fill, minmax(104px, 1fr)); gap: var(--space-2); }
  .icon-card {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
    padding: var(--space-3) var(--space-2);
    background: var(--panel-2);
    border-radius: var(--radius-md);
  }
</style>
