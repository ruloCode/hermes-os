/** Cajita de música y efectos, hechos con osciladores. «Noche de paz» es de dominio público. */
const NOTES: [number, number][] = [[67, 1.5], [69, .5], [67, 1], [64, 3], [67, 1.5], [69, .5], [67, 1], [64, 3], [74, 2], [74, 1], [71, 3], [72, 2], [72, 1], [67, 3],
  [69, 2], [69, 1], [72, 1.5], [71, .5], [69, 1], [67, 1.5], [69, .5], [67, 1], [64, 3], [69, 2], [69, 1], [72, 1.5], [71, .5], [69, 1], [67, 1.5], [69, .5], [67, 1], [64, 3],
  [74, 2], [74, 1], [77, 1.5], [74, .5], [71, 1], [72, 3], [76, 3], [72, 1.5], [67, .5], [64, 1], [67, 1.5], [65, .5], [62, 1], [60, 6]];
const CHORDS = "CCCCGGCCFFCCFFCCGGCCCGCC";
const TRIAD: Record<string, number[]> = { C: [48, 55, 64], F: [53, 57, 60], G: [43, 55, 59] };
const BEAT = 0.52;

export class Music {
  private ctx: AudioContext;
  private out: GainNode | null = null;
  private timer = 0;
  constructor(ctx: AudioContext) { this.ctx = ctx; }

  private note(midi: number, at: number, long: number, gain: number, to: AudioNode) {
    for (const [mult, g] of [[1, 1], [2, 0.28], [4, 0.1]]) {
      const o = this.ctx.createOscillator(), v = this.ctx.createGain();
      o.frequency.value = 440 * 2 ** ((midi - 69) / 12) * mult;
      v.gain.setValueAtTime(0, at);
      v.gain.linearRampToValueAtTime(gain * g, at + 0.008);
      v.gain.exponentialRampToValueAtTime(0.0001, at + long);
      o.connect(v).connect(to);
      o.start(at);
      o.stop(at + long + 0.02);
    }
  }
  /** Suena bajito, en ciclo, hasta `stop`. */
  start(volume = 0.5) {
    if (this.out) return;
    const out = this.out = this.ctx.createGain();
    out.gain.value = volume;
    out.connect(this.ctx.destination);
    let i = 0, bar = 0, next = this.ctx.currentTime + 0.2, chord = next;
    const fill = () => {
      while (next < this.ctx.currentTime + 1.5) { const [m, b] = NOTES[i++ % NOTES.length]; this.note(m + 12, next, 1.6, 0.09, out); next += b * BEAT; }
      while (chord < this.ctx.currentTime + 1.5) { TRIAD[CHORDS[bar++ % CHORDS.length]].forEach((m, k) => this.note(m + 12, chord + k * BEAT, 1.3, 0.035, out)); chord += 3 * BEAT; }
    };
    fill();
    this.timer = window.setInterval(fill, 400);
  }
  stop() {
    if (!this.out) return;
    clearInterval(this.timer);
    const out = this.out;
    this.out = null;
    out.gain.setTargetAtTime(0, this.ctx.currentTime, 0.12);
    setTimeout(() => out.disconnect(), 900);
  }
  /** Una luz que se prende. */
  chime() { [72, 76, 79, 84, 88].forEach((m, i) => this.note(m, this.ctx.currentTime + 0.02 + i * 0.09, 1.2, 0.11, this.ctx.destination)); }
  /** Aparece algo inventado. */
  pop() { [79, 86].forEach((m, i) => this.note(m, this.ctx.currentTime + 0.02 + i * 0.07, 0.4, 0.1, this.ctx.destination)); }
}
