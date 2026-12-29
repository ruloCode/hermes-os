/** Micrófono y parlante. El audio vive en memoria: se manda a esta misma Mac y se suelta. */
import { lipsFrom, type Lips, type Mouth, type Sound } from "./labios.ts";

export type Voice = { hz: number; sounds: Sound[]; audio: string };
const RATE = 16000;

export class Speaker {
  ctx = new AudioContext();
  private queue: { node: AudioBufferSourceNode; from: number; to: number; lips: Lips }[] = [];
  private end = 0;
  private get heard() { return this.ctx.currentTime - (this.ctx.outputLatency || this.ctx.baseLatency || 0); }

  /** Encola una frase; se cumple cuando termina de sonar (o la callan). */
  play(v: Voice, gap = 0.12): Promise<void> {
    const raw = atob(v.audio);
    const n = raw.length >> 1;
    const buf = this.ctx.createBuffer(1, Math.max(1, n), v.hz);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < n; i++) {
      const x = raw.charCodeAt(i * 2) | (raw.charCodeAt(i * 2 + 1) << 8);
      ch[i] = (x > 32767 ? x - 65536 : x) / 32768;
    }
    const node = this.ctx.createBufferSource();
    node.buffer = buf;
    node.connect(this.ctx.destination);
    const from = Math.max(this.ctx.currentTime + 0.03, this.end + (this.end > this.ctx.currentTime ? gap : 0));
    this.end = from + buf.duration;
    const item = { node, from, to: this.end, lips: lipsFrom(v.sounds) };
    this.queue.push(item);
    return new Promise((done) => {
      node.onended = () => { this.queue = this.queue.filter((q) => q !== item); done(); };
      node.start(from);
    });
  }
  stop() {
    for (const q of this.queue) q.node.stop();
    this.queue = [];
    this.end = 0;
  }
  mouth(): Mouth | null {
    const t = this.heard;
    const q = this.queue.find((x) => t >= x.from - 0.06 && t < x.to);
    return q ? q.lips.at(t - q.from) : null;
  }
}

const WORKLET = `registerProcessor("mic", class extends AudioWorkletProcessor {
  process(i) { if (i[0][0]) this.port.postMessage(i[0][0].slice()); return true; }
});`;

function wav(chunks: Float32Array[]): Blob {
  const n = chunks.reduce((a, c) => a + c.length, 0);
  const v = new DataView(new ArrayBuffer(44 + n * 2));
  const str = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, "RIFF"); v.setUint32(4, 36 + n * 2, true); str(8, "WAVEfmt "); v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, RATE, true); v.setUint32(28, RATE * 2, true);
  v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, "data"); v.setUint32(40, n * 2, true);
  let o = 44;
  for (const c of chunks) for (const x of c) { v.setInt16(o, Math.max(-1, Math.min(1, x)) * 32767, true); o += 2; }
  return new Blob([v.buffer], { type: "audio/wav" });
}

/** "silence" = nadie habló; "noise" = sonó algo, pero no eran palabras (o era el eco de Bobul). */
export type Heard<T> = { got: T } | { nothing: "silence" | "noise" };
type Transcribe<T> = (audio: Blob, signal: AbortSignal) => Promise<T>;

/**
 * Escucha un turno. A los 0,45 s de silencio ya manda a transcribir; si el niño sigue hablando, eso se
 * descarta. Cuando el silencio se confirma, el texto casi siempre está listo. Si lo oído ya es una
 * respuesta clara (`sure`), ni siquiera espera a confirmarlo. El micrófono queda abierto entre turnos.
 */
export class Mic {
  level = 0;
  private ctx: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private take: ((c: Float32Array) => void) | null = null;
  private finish: ((now: boolean) => void) | null = null;
  private floor = 0.006;
  /** Lo que suena mientras se transcribe: abre la escucha siguiente, para no perder el comienzo. */
  private held: Float32Array[] | null = null;

  async open() {
    if (this.stream?.active) return;
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
    // Si se desconecta el micrófono, la escucha termina y el próximo turno lo vuelve a abrir.
    this.stream.getAudioTracks()[0].onended = () => { this.stream = null; this.finish?.(false); };
    void this.ctx?.close();
    this.ctx = new AudioContext({ sampleRate: RATE });
    const url = URL.createObjectURL(new Blob([WORKLET], { type: "text/javascript" }));
    await this.ctx.audioWorklet.addModule(url);
    URL.revokeObjectURL(url);
    const node = new AudioWorkletNode(this.ctx, "mic");
    node.port.onmessage = (e) => {
      const c = e.data as Float32Array;
      if (this.take) this.take(c);
      else if (this.held && this.held.push(c) > 400) this.held.shift();
    };
    this.ctx.createMediaStreamSource(this.stream).connect(node);
  }
  close() {
    this.finish?.(false);
    this.stream?.getTracks().forEach((t) => t.stop());
    void this.ctx?.close();
    this.stream = this.ctx = null;
  }
  /** true = mandar lo que alcanzó a decir; false = descartarlo. */
  end(send: boolean) { this.finish?.(send); }

  /** `skipMs`: lo que tarda en apagarse la voz de Bobul en el parlante. `carry`: seguir donde quedó la escucha anterior. */
  listen<T extends { text: string; sure?: boolean }>(transcribe: Transcribe<T>, waitMs: number, skipMs = 0, carry = false): Promise<Heard<T>> {
    return new Promise((resolve, reject) => {
      const chunks: Float32Array[] = [];
      let ms = 0, voiced = 0, quiet = 0, talking = false, over = false;
      let guess: { text: Promise<T>; stop: AbortController } | null = null;
      const drop = () => { guess?.stop.abort(); guess = null; };
      const start = () => {
        const stop = new AbortController();
        const text = transcribe(wav(chunks), stop.signal);
        guess = { text, stop };
        text.then((r) => { if (r.sure && guess?.text === text) close(true); }, () => {});
      };
      const close = (send: boolean) => {
        if (over) return;
        over = true;
        this.take = this.finish = null;
        this.held = [];
        this.level = 0;
        if (!send || !talking) { drop(); resolve({ nothing: talking ? "noise" : "silence" }); return; }
        if (!guess) start();
        guess!.text.then((got) => resolve(got.text ? { got } : { nothing: "noise" }), reject);
      };
      this.finish = close;
      this.take = (c) => {
        let e = 0;
        for (const x of c) e += x * x;
        const rms = Math.sqrt(e / c.length);
        const d = (c.length / RATE) * 1000;
        ms += d;
        if (ms < skipMs) return;
        const loud = rms > Math.max(0.01, this.floor * 3);
        // Un ruido que no para (ventilador, música) termina siendo el fondo; una frase no alcanza a serlo.
        this.floor += (rms - this.floor) * (loud ? 0.0004 : 0.02);
        this.level += (Math.min(1, rms * 9) - this.level) * 0.3;
        chunks.push(c);
        if (loud) { voiced += d; if (quiet > 120) drop(); quiet = 0; } else { quiet += d; if (!talking) voiced = Math.max(0, voiced - d * 0.5); }
        if (!talking && voiced > 140) talking = true;
        // Antes de hablar solo se conserva medio segundo.
        if (!talking) { while (chunks.length * d > 500) chunks.shift(); if (ms > waitMs) close(false); return; }
        if (quiet > 450 && !guess) start();
        if (quiet > 950 || ms > 25_000) close(true);
      };
      const before = carry ? this.held : null;
      this.held = null;
      for (const c of before ?? []) this.take?.(c);
    });
  }
}
