/** Los tres motores locales: oír (whisper), pensar (llama) y hablar (Piper). Mueren con Bobul. */
import { execFile, execFileSync, spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdirSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import type { Msg } from "./director.ts";
import { HOME } from "./store.ts";
import { takeSentence } from "./text.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const EAR_PORT = Number(process.env.BOBUL_EAR_PORT || 8671);
const MIND_PORT = Number(process.env.BOBUL_MIND_PORT || 8672);
const EAR = process.env.BOBUL_WHISPER_MODEL || join(homedir(), ".cache/whisper-models/ggml-large-v3-turbo-q5_0.bin");
const MIND = process.env.BOBUL_MODEL || join(homedir(), ".hermes-os/models/Qwen3.5-4B-Q4_K_M.gguf");
const VOICE = join(HOME, "voz", "es_MX-claude-high.tiempos.onnx");
const PYTHON = join(HOME, "venv", "bin", "python");
const bin = (name: string) => [`/opt/homebrew/bin/${name}`, `/usr/local/bin/${name}`].find(existsSync) ?? name;

/** Acento de Bobul. Si la Mac tiene instalada una voz de Apple de ese país, habla esa; si no, Piper. */
const ACCENT = process.env.BOBUL_ACCENT || "es-CO";
function appleVoice(): string[] {
  const src = join(HERE, "apple.swift"), exe = join(HOME, "bin", "apple");
  try {
    if (!existsSync(exe) || statSync(exe).mtimeMs < statSync(src).mtimeMs) {
      mkdirSync(dirname(exe), { recursive: true });
      execFileSync("swiftc", ["-O", src, "-o", exe], { stdio: "ignore", timeout: 60_000 });
    }
    const all = execFileSync(exe, ["--voces", ACCENT], { encoding: "utf8", timeout: 10_000 }).trim().split("\n").filter(Boolean).map((l) => l.split("\t"));
    const mine = all.find(([, name]) => name.toLowerCase().startsWith((process.env.BOBUL_VOICE ?? "").toLowerCase())) ?? all[0];
    if (mine) { console.log(`Voz: ${mine[1]} (${ACCENT})`); return [exe, mine[0]]; }
  } catch (e) { console.error("voz de Apple:", (e as Error).message); }
  console.log(`Voz: Piper. No hay ninguna voz ${ACCENT} instalada en Ajustes.`);
  return [];
}

const running: ChildProcess[] = [];
const dead = new Set<string>();
export const stopEngines = () => running.forEach((p) => p.kill());
process.on("exit", stopEngines);

function start(name: string, cmd: string, args: string[]): void {
  const p = spawn(cmd, args, { stdio: "ignore" });
  const down = () => { dead.add(name); };
  p.on("error", down);
  p.on("exit", down);
  running.push(p);
}
async function up(name: string, url: string): Promise<void> {
  for (let i = 0; i < 240; i++) {
    if (dead.has(name)) throw new Error(`No arrancó «${name}»`);
    if (await fetch(url).then((r) => r.ok, () => false)) return;
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`«${name}» no respondió a tiempo`);
}

export type Voice = { hz: number; sounds: [string, number][]; audio: string };
const waiting = new Map<number, (v: Voice & { error?: string }) => void>();
let nextId = 1;
let mouth: ChildProcess;

function openMouth(apple: string[]): ChildProcess {
  const p = spawn(PYTHON, [join(HERE, "voz.py"), VOICE, ...apple], { stdio: ["pipe", "pipe", "ignore"] });
  running.push(p);
  p.stdin!.on("error", () => {});
  p.on("error", () => p.emit("exit"));
  p.on("exit", () => {
    if (p !== mouth) return; // la voz anterior, ya reemplazada
    dead.add("hablar");
    for (const done of waiting.values()) done({ hz: 0, sounds: [], audio: "", error: "La voz se cerró" });
    waiting.clear();
  });
  createInterface({ input: p.stdout! }).on("line", (line) => {
    const m = JSON.parse(line) as Voice & { id: number; error?: string };
    waiting.get(m.id)?.(m);
    waiting.delete(m.id);
  });
  return p;
}

/** Si instalan la voz con Bobul abierto, la toma sin reiniciar. */
function watchVoice(): void {
  const timer = setInterval(() => {
    execFile(join(HOME, "bin", "apple"), ["--voces", ACCENT], (e, out) => {
      if (e || !out.trim() || waiting.size) return;
      clearInterval(timer);
      const old = mouth;
      mouth = openMouth(appleVoice());
      cache.clear();
      old.kill();
    });
  }, 5000);
  timer.unref();
}

export async function startEngines(): Promise<void> {
  const missing = [EAR, MIND, VOICE, PYTHON].filter((f) => !existsSync(f));
  if (missing.length) throw new Error(`Faltan archivos:\n  ${missing.join("\n  ")}`);
  for (const port of [EAR_PORT, MIND_PORT])
    if (await fetch(`http://127.0.0.1:${port}/`).then(() => true, () => false)) throw new Error(`El puerto ${port} está ocupado. ¿Bobul ya está abierto?`);
  start("oír", bin("whisper-server"), ["-m", EAR, "-l", "es", "--host", "127.0.0.1", "--port", String(EAR_PORT), "-nt", "-sns", "-ac", "768"]);
  start("pensar", bin("llama-server"), ["-m", MIND, "--host", "127.0.0.1", "--port", String(MIND_PORT), "-c", "4096", "-np", "1", "-ngl", "99", "--reasoning", "off", "--jinja"]);
  const apple = appleVoice();
  mouth = openMouth(apple);
  if (!apple.length) watchVoice();
  await Promise.all([up("oír", `http://127.0.0.1:${EAR_PORT}/`), up("pensar", `http://127.0.0.1:${MIND_PORT}/health`), speak("Hola, ya estoy aquí.")]);
}

const cache = new Map<string, Voice>();
export async function speak(text: string): Promise<Voice> {
  const kept = cache.get(text);
  if (kept) return kept;
  if (dead.has("hablar")) throw new Error("La voz no está disponible");
  const id = nextId++;
  const v = await new Promise<Voice & { error?: string }>((done) => {
    waiting.set(id, done);
    mouth.stdin!.write(`${JSON.stringify({ id, texto: text })}\n`);
  });
  if (v.error) throw new Error(v.error);
  const out = { hz: v.hz, sounds: v.sounds, audio: v.audio };
  if (cache.size > 80) cache.delete(cache.keys().next().value!);
  cache.set(text, out);
  return out;
}

/** Lo que whisper inventa cuando solo hay ruido. */
const NOISE = /amara|subt[ií]tulos|gracias por ver|suscr[ií]bete|^\W*(\[.*\]|\(.*\)|\*.*\*)?\W*$/i;
export async function hear(wav: Buffer, words: string, signal: AbortSignal): Promise<string> {
  const form = new FormData();
  form.set("file", new Blob([new Uint8Array(wav)], { type: "audio/wav" }), "voz.wav");
  form.set("response_format", "json");
  form.set("temperature", "0");
  form.set("prompt", `Un niño habla con Bobul. ${words}`);
  const r = await fetch(`http://127.0.0.1:${EAR_PORT}/inference`, { method: "POST", body: form, signal });
  if (!r.ok) throw new Error(`oír: ${r.status}`);
  const text = ((await r.json()) as { text?: string }).text?.replace(/\s+/g, " ").trim() ?? "";
  return NOISE.test(text) ? "" : text;
}

/** El modelo local, frase por frase: la primera se dice mientras escribe la segunda. */
export async function* think(system: string, history: Msg[], signal?: AbortSignal): AsyncGenerator<string> {
  const r = await fetch(`http://127.0.0.1:${MIND_PORT}/v1/chat/completions`, {
    method: "POST", signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(20_000)]) : AbortSignal.timeout(20_000),
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ messages: [{ role: "system", content: system }, ...history], stream: true, max_tokens: 160, temperature: 0.3, chat_template_kwargs: { enable_thinking: false } }),
  });
  if (!r.ok || !r.body) throw new Error(`pensar: ${r.status}`);
  const decoder = new TextDecoder();
  let raw = "", text = "";
  for await (const chunk of r.body as unknown as AsyncIterable<Uint8Array>) {
    raw += decoder.decode(chunk, { stream: true });
    const lines = raw.split("\n");
    raw = lines.pop()!;
    for (const l of lines) {
      if (!l.startsWith("data: {")) continue;
      text += JSON.parse(l.slice(6)).choices?.[0]?.delta?.content ?? "";
      for (let s = takeSentence(text); s; s = takeSentence(text)) { text = s[1]; yield s[0]; }
    }
  }
  // Una frase cortada por el límite no se dice a medias.
  if (/[.!?…]["»)]?\s*$/.test(text)) yield text.trim();
}
