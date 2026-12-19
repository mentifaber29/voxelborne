<script lang="ts">
  /* The overlay alone, on a transparent page of fixed layout: the activity card
     at the top left, the hotbar at the bottom centre and the chat's last lines
     at the bottom left (ov3), where the game's own HUD would be. Live from a
     control service, or a trace file replayed.

     Parameters (the query string):
       agent=<name>     live: this agent (default: the first of the process)
       process=<id>     live: another process of the registry, through this one
       trace=<url>      replay this trace file instead (e.g. /control/agents/<name>/trace)
       t=<ms>           replay: start at this t (ms since the trace began)
       play=1, speed=2  replay: play from there at that speed
       gear=0           leave out the armour in a row left of the hotbar (drawn by default since
                        ov5, the owner's word: the overlay always shows what the bot wears)
       boss=0           leave out the boss bars at the top (ov6: a trace has them only where the
                        overlay command laid them in from a recording)
       hud=0, card=0    leave out the hotbar or the card
       chat=0           leave out the chat lines; chatSeconds=10 how long one is shown;
                        chatFont=0 the system's font, not the game's (ov3b); chatUnit=2
                        the px of a pixel of the game's font
       slot=40          the hotbar slot's size in px; width=420 the card's width;
                        chatWidth=380 the chat's in the system's font
       bg=1             a checkered background, to look at it outside a recorder

     For a renderer: window.overlay.seek(t) sets the replay's time and resolves
     when the page has drawn it; window.overlay.info() tells the trace's start,
     end and clock anchor (docs/phases/ov1.md says how a video aligns with it),
     and with `chat` that this page draws the chat, with `font` whether in
     the game's font (the control service's client jar has it). */
  import { tick } from "svelte";
  import ActivityCard from "./ActivityCard.svelte";
  import BossBars from "./BossBars.svelte";
  import ChatLines from "./ChatLines.svelte";
  import HotbarView from "./HotbarView.svelte";
  import { emptyOverlay, ICONS, LiveOverlays, type OverlayState } from "./overlay";
  import { loadGameFont, type LoadedFont } from "./gameFontDraw";
  import { Replay } from "./replay.svelte";
  import type { AgentView, ControlState, TraceEventView } from "../agents/types";

  const q = new URLSearchParams(location.search);
  const flag = (name: string, fallback: boolean) => (q.has(name) ? q.get(name) !== "0" && q.get(name) !== "false" : fallback);
  const traceUrl = q.get("trace");
  const process = q.get("process");
  const base = process ? `/control/peers/${encodeURIComponent(process)}` : "/control";
  const showHud = flag("hud", true);
  const showCard = flag("card", true);
  const gear = flag("gear", true);
  const showBoss = flag("boss", true);
  const showChat = flag("chat", true);
  const chatMs = (Number(q.get("chatSeconds")) || 10) * 1000;
  const chatWidth = Number(q.get("chatWidth")) || 380;
  const chatUnit = Number(q.get("chatUnit")) || 2;
  const checkered = flag("bg", false);
  const slot = Number(q.get("slot")) || 40;
  const width = Number(q.get("width")) || 420;

  const replay = new Replay();
  const live = new LiveOverlays();
  let agent = $state<string | null>(q.get("agent"));
  let liveState = $state.raw<OverlayState | null>(null);
  let now = $state(Date.now());
  let problem = $state("");
  let font = $state.raw<LoadedFont | null>(null);

  const shown = $derived<OverlayState>((traceUrl ? replay.state : liveState) ?? emptyOverlay());
  const cardNow = $derived(traceUrl ? replay.t : now);

  function take(views: AgentView[]) {
    agent ??= views[0]?.name ?? null;
    for (const v of views) live.takeView(v);
    liveState = live.of(agent);
  }

  async function startLive() {
    try {
      const response = await fetch(`${base}/state`);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      take(((await response.json()) as ControlState).agents);
    } catch (error) {
      problem = `no control service at ${base} (${error instanceof Error ? error.message : String(error)})`;
    }
    const source = new EventSource(`${base}/events`);
    source.addEventListener("state", (e) => take((JSON.parse((e as MessageEvent<string>).data) as ControlState).agents));
    source.addEventListener("agent", (e) => take([JSON.parse((e as MessageEvent<string>).data) as AgentView]));
    source.addEventListener("trace", (e) => {
      const record = JSON.parse((e as MessageEvent<string>).data) as TraceEventView;
      if (live.takeRecord(record) && record.agent === agent) liveState = live.of(agent);
    });
    const timer = setInterval(() => (now = Date.now()), 250);
    return () => {
      source.close();
      clearInterval(timer);
    };
  }

  const ready = (async () => {
    // ov3b: the game's font before the first picture, so that no line is ever drawn in two fonts.
    if ((showChat || showBoss) && flag("chatFont", true)) font = await loadGameFont(ICONS);
    if (!traceUrl) return;
    if (!(await replay.loadUrl(traceUrl))) {
      problem = replay.error;
      return;
    }
    const t = Number(q.get("t"));
    if (Number.isFinite(t) && q.has("t")) replay.seek(t);
    replay.speed = Number(q.get("speed")) || 1;
    if (flag("play", false)) replay.play();
  })();

  (window as unknown as { overlay: unknown }).overlay = {
    ready,
    async seek(t: number) {
      await ready;
      replay.stop();
      replay.seek(t);
      await tick();
      await new Promise((resolve) => requestAnimationFrame(() => resolve(null)));
    },
    info: () => (replay.timeline ? { start: replay.timeline.start, end: replay.timeline.end, clock: replay.timeline.clock, chat: true, font: font !== null } : null),
    state: () => $state.snapshot(shown),
  };

  $effect(() => {
    if (traceUrl) return;
    let stop: (() => void) | null = null;
    let gone = false;
    void startLive().then((s) => (gone ? s() : (stop = s)));
    return () => {
      gone = true;
      stop?.();
    };
  });
</script>

<div class="ov-page" class:ov-checkered={checkered}>
  {#if showCard}
    <div class="ov-card-at"><ActivityCard state={shown} now={cardNow} {width} /></div>
  {/if}
  {#if showHud}
    <div class="ov-hud-at"><HotbarView state={shown} {slot} {gear} gearAside /></div>
  {/if}
  {#if showChat}
    <div class="ov-chat-at"><ChatLines state={shown} now={cardNow} width={chatWidth} visibleMs={chatMs} {font} unit={chatUnit} /></div>
  {/if}
  {#if showBoss}
    <div class="ov-boss-at"><BossBars state={shown} {font} unit={slot / 20} /></div>
  {/if}
  {#if problem}<p class="ov-problem">{problem}</p>{/if}
</div>

<style>
  .ov-page { position: fixed; inset: 0; }
  .ov-checkered { background: repeating-conic-gradient(#556 0% 25%, #445 0% 50%) 0 0 / 32px 32px; }
  .ov-card-at { position: absolute; top: 16px; left: 16px; }
  .ov-boss-at { position: absolute; top: 0; left: 50%; transform: translateX(-50%); }
  .ov-hud-at { position: absolute; bottom: 8px; left: 50%; transform: translateX(-50%); }
  /* Over the hotbar's height, so that a narrow picture's hotbar is not under it. */
  .ov-chat-at { position: absolute; bottom: 92px; left: 16px; }
  .ov-problem { position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%); margin: 0; padding: 8px 12px; border-radius: 6px; background: rgba(120, 20, 20, 0.85); color: #fff; font: 13px "Segoe UI", Arial, sans-serif; }
</style>
