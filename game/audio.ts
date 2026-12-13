type Cue = "launch" | "star" | "shield" | "break" | "crash" | "success";
type Note = [pitch: number, delay: number, length: number, end?: number];

const cues: Record<Cue, Note[]> = {
  launch: [[330, 0, .13], [495, .09, .17]],
  star: [[680, 0, .10], [1020, .07, .16]],
  shield: [[450, 0, .12], [700, .06, .14], [988, .13, .18]],
  break: [[260, 0, .16, 80]],
  crash: [[155, 0, .36, 32], [92, .03, .25, 34]],
  success: [[392, 0, .16], [523, .09, .17], [659, .18, .2], [784, .27, .28]],
};

export class FlightAudio {
  private context?: AudioContext;

  constructor(private readonly enabled: boolean) {}

  unlock() {
    if (!this.enabled || typeof window.AudioContext !== "function") return;
    try {
      this.context ??= new AudioContext();
      if (this.context.state !== "running") void this.context.resume().catch(() => {});
    } catch {
      // Audio support is optional in embedded browsers.
    }
  }

  play(cue: Cue, multiplier = 1) {
    const context = this.context;
    if (context?.state !== "running") return;
    for (const [pitch, delay, length, end] of cues[cue]) {
      const start = context.currentTime + delay;
      const tone = context.createOscillator();
      const envelope = context.createGain();
      tone.type = end ? "triangle" : "sine";
      tone.frequency.setValueAtTime(pitch * multiplier, start);
      if (end) tone.frequency.exponentialRampToValueAtTime(end, start + length);
      envelope.gain.setValueAtTime(.001, start);
      envelope.gain.linearRampToValueAtTime(.095, start + .017);
      envelope.gain.exponentialRampToValueAtTime(.001, start + length);
      tone.connect(envelope).connect(context.destination);
      tone.start(start);
      tone.stop(start + length);
      tone.onended = () => { tone.disconnect(); envelope.disconnect(); };
    }
  }

  close() {
    if (this.context) void this.context.close().catch(() => {});
  }
}
