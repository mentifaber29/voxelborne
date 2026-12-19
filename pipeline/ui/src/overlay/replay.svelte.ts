/* A trace replayed: the timeline folded once from the file, a play head that
   moves at a speed or is set (a scrub, a renderer's frame). The views read
   `state` and `t`; nothing here knows a video, so a renderer can drive `seek`
   frame by frame with the playback off. */
import { OverlayTimeline, type OverlayState } from "./overlay";

export class Replay {
  timeline = $state.raw<OverlayTimeline | null>(null);
  t = $state(0);
  playing = $state(false);
  speed = $state(1);
  source = $state("");
  error = $state("");
  readonly state = $derived<OverlayState | null>(this.timeline ? this.timeline.at(this.t) : null);

  private frame: number | null = null;
  private last = 0;

  load(text: string, source: string): boolean {
    this.stop();
    try {
      const timeline = OverlayTimeline.fromText(text);
      if (timeline.times.length === 0) throw new Error("no record the overlay reads");
      this.timeline = timeline;
      this.t = timeline.start;
      this.source = source;
      this.error = "";
      return true;
    } catch (error) {
      this.timeline = null;
      this.error = `${source}: ${error instanceof Error ? error.message : String(error)}`;
      return false;
    }
  }

  async loadUrl(url: string): Promise<boolean> {
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return this.load(await response.text(), url);
    } catch (error) {
      this.error = `${url}: ${error instanceof Error ? error.message : String(error)}`;
      return false;
    }
  }

  async loadFile(file: File): Promise<boolean> {
    return this.load(await file.text(), file.name);
  }

  seek(t: number): void {
    const tl = this.timeline;
    if (!tl) return;
    this.t = Math.max(tl.start, Math.min(tl.end, t));
  }

  play(): void {
    if (!this.timeline || this.playing) return;
    if (this.t >= this.timeline.end) this.t = this.timeline.start;
    this.playing = true;
    this.last = performance.now();
    const step = (now: number) => {
      if (!this.playing || !this.timeline) return;
      this.seek(this.t + (now - this.last) * this.speed);
      this.last = now;
      if (this.t >= this.timeline.end) {
        this.playing = false;
        return;
      }
      this.frame = requestAnimationFrame(step);
    };
    this.frame = requestAnimationFrame(step);
  }

  stop(): void {
    this.playing = false;
    if (this.frame !== null) cancelAnimationFrame(this.frame);
    this.frame = null;
  }

  toggle(): void {
    if (this.playing) this.stop();
    else this.play();
  }

  /** The next (or previous) mark from the play head: a task, a reflex, a death. */
  jump(direction: 1 | -1): void {
    const marks = this.timeline?.marks ?? [];
    const next = direction > 0 ? marks.find((m) => m.t > this.t + 1) : [...marks].reverse().find((m) => m.t < this.t - 1);
    if (next) this.seek(next.t);
  }
}

/** "1:02:03" or "2:03.4": a time in the trace, from its start. */
export function clockText(ms: number, tenths = false): string {
  const s = Math.max(0, ms) / 1000;
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const secText = tenths ? sec.toFixed(1).padStart(4, "0") : String(Math.floor(sec)).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${secText}` : `${m}:${secText}`;
}
