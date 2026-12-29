/**
 * Bobul: servidor propio, aparte de Hermes. Solo escucha en esta Mac y no guarda audio.
 * Sirve la página (TypeScript sin compilar: se le quitan los tipos al vuelo) y los turnos.
 */
import { readFile } from "node:fs/promises";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { stripTypeScriptTypes } from "node:module";
import { dirname, extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";
import { chosen, SKILLS } from "./challenges.ts";
import { newSession, systemPrompt, turn, type Event, type Input, type Session } from "./director.ts";
import { unecho, whoIs } from "./door.ts";
import { hear, speak, startEngines, stopEngines, think } from "./engines.ts";
import * as store from "./store.ts";
import { newStory } from "./story.ts";

const PORT = Number(process.env.BOBUL_PORT || 8670);
const WEB = join(dirname(fileURLToPath(import.meta.url)), "..", "web");
const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".ts": "text/javascript; charset=utf-8", ".woff2": "font/woff2",
};
const ANIMALS = ["🐱", "🐻", "🦊", "🐼", "🐸", "🦁", "🐰", "🐵"];
const sessions = new Map<string, Session>();
const unseen = new Map<string, Event>();
/** Lo último que dijo Bobul en cada partida, para quitarle el eco a lo que oye. */
const lastSaid = new Map<string, string>();
let ready = false;
let failure = "";

async function body(req: IncomingMessage, max: number): Promise<Buffer> {
  const parts: Buffer[] = [];
  let size = 0;
  for await (const p of req) {
    size += (p as Buffer).length;
    if (size > max) throw new Error("demasiado grande");
    parts.push(p as Buffer);
  }
  return Buffer.concat(parts);
}
const json = (res: ServerResponse, status: number, data: unknown) => {
  res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
  res.end(JSON.stringify(data));
};
function aborted(res: ServerResponse): AbortSignal {
  const c = new AbortController();
  res.on("close", () => { if (!res.writableFinished) c.abort(); });
  return c.signal;
}
const card = (c: store.Child) => ({ id: c.id, name: c.name, age: c.age, animal: c.animal });

/** Un niño, o dos en «Jugar juntos» (?con=<id>): cada combinación es una sesión aparte. */
const keyOf = (kids: store.Child[]) => kids.map((k) => k.id).join("+");
async function doTurn(kids: store.Child[], input: Input, res: ServerResponse) {
  const [child] = kids;
  const key = keyOf(kids);
  const fresh = () => newSession(kids.length > 1 ? kids : undefined);
  const signal = aborted(res);
  if ("event" in input && ["hello", "start"].includes(input.event)) sessions.set(key, fresh());
  if ("event" in input && input.event === "story") sessions.set(key, newSession(kids.length > 1 ? kids : undefined, store.openStory(kids.map((k) => k.id)) ?? newStory(kids)));
  if ("event" in input && input.event === "show") {
    const last = store.lastStory();
    if (!last) return json(res, 404, { error: "Todavía no hay un cuento terminado" });
    sessions.set(key, newSession(undefined, last));
  }
  const s = sessions.get(key) ?? fresh();
  const missed = unseen.get(key);
  unseen.delete(key);
  sessions.set(key, s);
  res.writeHead(200, { "Content-Type": "application/x-ndjson", "Cache-Control": "no-store" });
  const send = (e: unknown) => { if (!signal.aborted) res.write(`${JSON.stringify(e)}\n`); };
  if (missed && !("event" in input)) send(missed);
  try {
    for await (const e of turn(s, child, input, (sys, h) => think(sys, h, signal))) {
      // Interrumpido antes de ver la pantalla nueva: va al comienzo del próximo turno.
      if (signal.aborted && ["challenge", "mission", "scene", "end"].includes(e.type)) unseen.set(key, e);
      if (e.type === "say" && signal.aborted) continue;
      if (e.type === "say") lastSaid.set(key, e.text);
      if (e.type === "say") send({ ...e, voice: await speak(e.text.replace(/\n/g, " ")) });
      else send(e);
    }
  } catch (e) {
    if (!signal.aborted) { console.error((e as Error).message); send({ type: "error" }); }
  }
  if (s.story?.ideas.length && !("event" in input && input.event === "show")) store.saveStory(s.story);
  // Aunque lo interrumpan, el avance y los avisos quedan. Si lo borraron mientras tanto, no revive.
  for (const k of kids) if (store.load(k.id)) store.save(k);
  res.end();
}

const server = createServer(async (req, res) => {
  const host = (req.headers.host || "").split(":")[0];
  const origin = req.headers.origin;
  // Otra página abierta en el navegador no puede hablar con Bobul.
  if ((host !== "localhost" && host !== "127.0.0.1") || (origin && origin !== `http://${req.headers.host}`)) return void res.writeHead(403).end();
  if (req.method !== "GET" && !origin) return void res.writeHead(403).end();
  const url = new URL(req.url || "/", "http://localhost");
  const [, api, what, id] = url.pathname.split("/");
  try {
    if (api === "api") {
      if (what === "status") return json(res, 200, { ready, failure });
      if (what === "children" && req.method === "GET" && !id) return json(res, 200, { children: store.list().map(card), animals: ANIMALS, show: !!store.lastStory() });
      if (what === "children" && req.method === "POST") {
        const b = JSON.parse((await body(req, 2000)).toString()) as { name?: string; age?: number; animal?: string };
        const name = String(b.name ?? "").replace(/[^\p{L}\p{M} '-]/gu, "").trim().slice(0, 20);
        const age = Number(b.age);
        if (!name || !(age >= 3 && age <= 12)) return json(res, 400, { error: "Escribe el nombre y la edad." });
        return json(res, 200, card(store.create(name, age, ANIMALS.includes(b.animal ?? "") ? b.animal! : ANIMALS[0])));
      }
      if (what === "door" && req.method === "POST") {
        if (!ready) return json(res, 503, { error: "Bobul se está despertando" });
        const kids = store.list();
        if (id !== "hear") {
          const text = `¡Hola! ${store.lastStory() ? "Digan «función» para ver su cuento. " : ""}Digan «cuento» para la aventura de Navidad${kids.length === 2 ? ", o «juntos» para jugar" : ""}. O dime tú, ¿quién juega hoy?`;
          lastSaid.set("door", text);
          return json(res, 200, { voice: await speak(text) });
        }
        const text = unecho(await hear(await body(req, 2_000_000), `${kids.map((k) => k.name).join(", ")}, juntos, cuento, función`, aborted(res)), lastSaid.get("door") ?? "");
        const who = whoIs(text, kids);
        return json(res, 200, { text, sure: !!who, who });
      }
      const child = store.load(id ?? "");
      if (!child) return json(res, 404, { error: "No existe" });
      if (what === "children" && req.method === "DELETE") { for (const k of sessions.keys()) if (k.includes(child.id)) sessions.delete(k); store.remove(child.id); return json(res, 200, { ok: true }); }
      if (what === "children") return json(res, 200, { ...card(child), likes: child.likes, questions: child.questions.slice(-30).reverse(), alerts: child.alerts.slice().reverse(), skills: SKILLS.map((k) => ({ name: k.name, area: k.area, ...child.progress[k.id] })) });
      const mate = url.searchParams.get("con") ? store.load(url.searchParams.get("con")!) : null;
      if (url.searchParams.has("con") && (!mate || mate === child)) return json(res, 404, { error: "No existe" });
      const kids = mate ? [child, mate] : [child];
      if (!ready) return json(res, 503, { error: "Bobul se está despertando" });
      if (what === "hear" && req.method === "POST") {
        const wav = await body(req, 2_000_000);
        const ch = sessions.get(keyOf(kids))?.challenge;
        const words = ch ? `${ch.options.map((o) => o.name).join(", ")}, roja, azul, verde.` : "";
        const text = unecho(await hear(wav, words, aborted(res)), lastSaid.get(keyOf(kids)) ?? "");
        // Respuesta corta y clara: no hace falta esperar más silencio.
        const got = ch && text && text.split(" ").length <= 4 ? chosen(text, ch) : null;
        return json(res, 200, { text, sure: !!got && got !== "many" && got !== "name" && ch!.skill !== "count" });
      }
      if (what === "turn" && req.method === "POST") return await doTurn(kids, JSON.parse((await body(req, 4000)).toString()) as Input, res);
      return json(res, 404, { error: "No existe" });
    }
    const file = normalize(join(WEB, url.pathname === "/" ? "index.html" : decodeURIComponent(url.pathname)));
    const type = TYPES[extname(file)];
    if (!file.startsWith(normalize(WEB) + sep) || !type) return void res.writeHead(404).end();
    const data = await readFile(file);
    res.writeHead(200, {
      "Content-Type": type, "Cache-Control": "no-store",
      "Content-Security-Policy": "default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self' blob:; worker-src blob:",
    });
    res.end(extname(file) === ".ts" ? stripTypeScriptTypes(data.toString()) : data);
  } catch (e) {
    if (!res.headersSent) json(res, (e as { code?: string }).code === "ENOENT" ? 404 : 500, { error: "Algo falló" });
    else res.end();
  }
});

server.on("error", (e) => { console.error((e as { code?: string }).code === "EADDRINUSE" ? `Bobul ya está abierto en http://localhost:${PORT}` : e); process.exit(1); });
server.listen(PORT, "127.0.0.1", async () => {
  console.log("Despertando a Bobul…");
  if (!process.env.BOBUL_NO_OPEN) spawn("open", [`http://localhost:${PORT}`], { stdio: "ignore" }).on("error", () => {});
  try {
    await startEngines();
    // El primer turno del modelo es el lento: se gasta aquí y no con el niño esperando.
    const c = store.list()[0] ?? ({ name: "Ana", age: 6, likes: {} } as store.Child);
    for await (const _ of think(systemPrompt(c), [{ role: "user", content: "Hola" }])) { /* calentar */ }
    ready = true;
    console.log(`Bobul está listo en http://localhost:${PORT}  (Ctrl+C para cerrarlo)`);
  } catch (e) {
    failure = (e as Error).message;
    console.error(failure);
  }
});
for (const s of ["SIGINT", "SIGTERM", "SIGHUP"] as const) process.on(s, () => { stopEngines(); process.exit(0); });
