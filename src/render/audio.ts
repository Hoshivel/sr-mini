// Zero-asset procedural Web Audio API synthesizer.

export type SfxKind =
  | "select"
  | "step"
  | "flame"
  | "burst"
  | "frost"
  | "freeze"
  | "shatter"
  | "wall"
  | "vine"
  | "steam"
  | "splash"
  | "void"
  | "slam"
  | "blocked"
  | "hit"
  | "victory"
  | "defeat";

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  public muted = false;

  constructor(muted = false) {
    this.muted = muted;
  }

  public unlock(): void {
    if (this.muted) return;
    try {
      const AudioCtor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtor) return;
      if (!this.ctx) {
        this.ctx = new AudioCtor();
      }
      if (this.ctx.state === "suspended") {
        void this.ctx.resume().catch(() => undefined);
      }
      if (!this.noiseBuffer && this.ctx) {
        const len = Math.floor(this.ctx.sampleRate * 0.45);
        const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < len; i += 1) {
          data[i] = (i * 1103515245 + 12345 & 0x7fffffff) / 0x7fffffff * 2 - 1;
        }
        this.noiseBuffer = buf;
      }
    } catch {
      // Silently ignore audio unavailability.
    }
  }

  public play(kind: SfxKind): void {
    if (this.muted) return;
    try {
      this.unlock();
      const ctx = this.ctx;
      if (!ctx) return;
      const now = ctx.currentTime;

      switch (kind) {
        case "select":
          this.tone(ctx, now, "triangle", 520, 680, 0.06, 0.06);
          break;
        case "step":
          this.tone(ctx, now, "sine", 210, 140, 0.07, 0.07);
          break;
        case "flame":
          this.noise(ctx, now, 620, 180, 0.24, 0.14);
          this.tone(ctx, now, "sawtooth", 190, 95, 0.2, 0.05);
          break;
        case "burst":
          this.noise(ctx, now, 900, 120, 0.34, 0.2);
          this.tone(ctx, now, "sawtooth", 240, 58, 0.3, 0.14);
          this.tone(ctx, now + 0.04, "triangle", 520, 190, 0.18, 0.08);
          break;
        case "frost":
          this.tone(ctx, now, "sine", 980, 1320, 0.14, 0.08);
          this.tone(ctx, now + 0.03, "triangle", 1480, 1180, 0.12, 0.05);
          break;
        case "freeze":
          this.tone(ctx, now, "sine", 1120, 1760, 0.16, 0.09);
          this.tone(ctx, now + 0.05, "sine", 1680, 2240, 0.18, 0.07);
          break;
        case "shatter":
          this.noise(ctx, now, 2800, 700, 0.18, 0.15);
          this.tone(ctx, now, "triangle", 1500, 320, 0.16, 0.11);
          break;
        case "wall":
          this.tone(ctx, now, "triangle", 150, 52, 0.22, 0.18);
          this.noise(ctx, now, 420, 120, 0.12, 0.09);
          break;
        case "vine":
          this.noise(ctx, now, 1600, 500, 0.14, 0.08);
          this.tone(ctx, now, "sine", 340, 520, 0.12, 0.07);
          break;
        case "steam":
          this.noise(ctx, now, 2400, 1100, 0.28, 0.1);
          break;
        case "splash":
          this.noise(ctx, now, 1400, 320, 0.24, 0.12);
          this.tone(ctx, now, "sine", 420, 140, 0.2, 0.09);
          break;
        case "void":
          this.tone(ctx, now, "sine", 540, 90, 0.42, 0.13);
          this.tone(ctx, now + 0.05, "triangle", 380, 65, 0.36, 0.08);
          break;
        case "slam":
          this.tone(ctx, now, "square", 125, 42, 0.16, 0.12);
          this.noise(ctx, now, 680, 160, 0.14, 0.12);
          break;
        case "blocked":
          this.tone(ctx, now, "triangle", 480, 300, 0.09, 0.09);
          break;
        case "hit":
          this.tone(ctx, now, "sawtooth", 180, 72, 0.14, 0.12);
          break;
        case "victory":
          this.tone(ctx, now, "triangle", 523.25, 523.25, 0.14, 0.09);
          this.tone(ctx, now + 0.09, "triangle", 659.25, 659.25, 0.14, 0.09);
          this.tone(ctx, now + 0.18, "triangle", 783.99, 783.99, 0.2, 0.1);
          this.tone(ctx, now + 0.27, "sine", 1046.5, 1046.5, 0.38, 0.1);
          break;
        case "defeat":
          this.tone(ctx, now, "triangle", 261.63, 220, 0.24, 0.1);
          this.tone(ctx, now + 0.2, "triangle", 196, 130.81, 0.42, 0.11);
          break;
      }
    } catch {
      // Ignore Web Audio errors on locked contexts.
    }
  }

  private tone(
    ctx: AudioContext,
    start: number,
    type: OscillatorType,
    f0: number,
    f1: number,
    dur: number,
    gainPeak: number,
  ): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, start);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), start + dur);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(gainPeak, start + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + dur + 0.02);
  }

  private noise(
    ctx: AudioContext,
    start: number,
    f0: number,
    f1: number,
    dur: number,
    gainPeak: number,
  ): void {
    if (!this.noiseBuffer) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.Q.setValueAtTime(1.1, start);
    filter.frequency.setValueAtTime(f0, start);
    filter.frequency.exponentialRampToValueAtTime(Math.max(60, f1), start + dur);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(gainPeak, start + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(start);
    src.stop(start + dur + 0.02);
  }
}
