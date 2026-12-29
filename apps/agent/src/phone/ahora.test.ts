import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { caducidad, crearDecisiones, type NuevaDecision } from "../conectores/decisiones.js";
import { pedirPermiso, soltarPermisos } from "../conectores/permisos.js";
import { ASENTAR_MS, crearNotas, revisarLugar, type Nota } from "../frentes/notas.js";
import type { NoticeInput } from "./notices.js";
import { AJUSTES_DEFECTO, ESTADO_VACIO, armarResumen, crearResumen, mezclarAjustes, proximoResumen, tocaResumen, type EstadoResumen } from "./resumen.js";

const TZ = "America/Bogota";
const a = (hhmm: string, dia = "2026-12-24") => new Date(`${dia}T${hhmm}:00-05:00`);
const temp = (n: string) => join(mkdtempSync(join(tmpdir(), "ahora-")), n);
const peticion: NuevaDecision = { frente: "general", appId: "cal", app: "Calendario", herramienta: "create_event", titulo: "Crear evento", descripcion: "", args: { title: "Cita" } };

describe("decisiones durables", () => {
  it("ejecuta la petición exacta una sola vez, también tras reabrir el archivo", async () => {
    const archivo = temp("d.json");
    const d = crearDecisiones({ archivo }).agregar(peticion);
    const otra = crearDecisiones({ archivo });
    const hechos: unknown[] = [];
    const fn = async (x: { herramienta: string; args: unknown }) => (hechos.push([x.herramienta, x.args]), { ok: true, detalle: "Listo" });
    const [r1, r2] = await Promise.all([otra.decidir(d.id, true, fn), otra.decidir(d.id, true, fn)]);
    assert.equal(r1!.estado, "hecha");
    assert.equal(r2!.ok, true);
    assert.deepEqual(hechos, [["create_event", { title: "Cita" }]]);
    assert.equal(otra.pendientes().length, 0);
  });

  it("negar no ejecuta, y la misma petición dos veces es una sola", async () => {
    const s = crearDecisiones({ archivo: temp("d.json") });
    const d = s.agregar(peticion);
    assert.equal(s.agregar({ ...peticion }).id, d.id);
    const r = await s.decidir(d.id, false, async () => assert.fail("no debía ejecutar"));
    assert.equal(r!.estado, "negada");
  });

  it("vencida no se ejecuta; un evento caduca cuando empieza", async () => {
    let t = a("09:00");
    const s = crearDecisiones({ archivo: temp("d.json"), ahora: () => t });
    const d = s.agregar({ ...peticion, args: { start: { dateTime: "2026-12-24T11:00:00-05:00" } } });
    assert.equal(d.caduca, a("11:00").toISOString());
    t = a("11:01");
    assert.equal((await s.decidir(d.id, true, async () => assert.fail("no debía ejecutar")))!.estado, "caducada");
    assert.equal(caducidad({ start: "2026-01-01T10:00:00Z" }, t).getTime() - t.getTime(), 24 * 3600_000);
  });

  it("si el proceso murió a mitad, no repite: lo dice", async () => {
    const archivo = temp("d.json");
    const s = crearDecisiones({ archivo });
    const d = s.agregar(peticion);
    void s.decidir(d.id, true, () => new Promise(() => {}));
    const r = await crearDecisiones({ archivo }).decidir(d.id, true, async () => assert.fail("no debía ejecutar"));
    assert.equal(r!.estado, "dudosa");
    assert.equal(r!.ok, false);
  });
});

function notasDe(o: { pendiente?: (n: Nota) => Promise<number | null> } = {}) {
  const st = { t: a("10:00"), quitados: [] as number[], contadas: 0, escritas: 0 };
  const notas = crearNotas({
    archivo: temp("n.json"),
    escribir: async () => (st.escritas++, "comprar pan"),
    ubicar: async () => ({ frente: "general", fecha: null, momento: null }),
    pendiente: o.pendiente ?? (async () => 7),
    quitarPendiente: async (id) => void st.quitados.push(id),
    contar: async () => void st.contadas++,
    ahora: () => st.t,
  });
  return { notas, st, pasa: () => (st.t = new Date(st.t.getTime() + ASENTAR_MS)) };
}

describe("notas rápidas", () => {
  it("un reintento con el mismo id no duplica ni transcribe otra vez", async () => {
    const { notas, st } = notasDe();
    const audio = new File([new Uint8Array(10)], "n.m4a");
    await Promise.all([notas.crear({ id: "nota-0001", audio }), notas.crear({ id: "nota-0001", audio })]);
    await notas.crear({ id: "nota-0001", audio });
    assert.equal(st.escritas, 1);
    assert.equal((await notas.listar()).length, 1);
  });

  it("si la agenda falla, la nota queda y se intenta luego sin repetir el mensaje", async () => {
    let caida = true;
    const { notas, st, pasa } = notasDe({ pendiente: async () => { if (caida) throw new Error("402"); return 9; } });
    await notas.crear({ id: "nota-0001", texto: "llamar" });
    assert.equal(await notas.asentar(), 0, "recién escrita se puede corregir");
    pasa();
    assert.equal(await notas.asentar(), 0);
    caida = false;
    assert.equal(await notas.asentar(), 1);
    assert.equal(st.contadas, 1);
    assert.equal((await notas.listar())[0]!.taskId, 9);
  });

  it("deshacer y corregir retiran lo que ya se había copiado", async () => {
    const { notas, st, pasa } = notasDe();
    await notas.crear({ id: "nota-0001", texto: "llamar" });
    pasa();
    await notas.asentar();
    await notas.editar("nota-0001", { fecha: "2026-12-28" });
    await notas.asentar();
    await notas.borrar("nota-0001");
    assert.deepEqual(st.quitados, [7, 7]);
    assert.deepEqual(await notas.listar(), []);
  });

  it("no acepta del modelo un bot inexistente, fechas pasadas ni palabras que no se dijeron", () => {
    const f = [{ id: "hermes" }, { id: "casa" }];
    const r = (o: object, t = "mañana antes de mediodía") => revisarLugar(JSON.stringify(o), t, f, "2026-12-24");
    assert.deepEqual(r({ frente: "casa", fecha: "2026-12-25", momento: "antes de mediodía" }), { frente: "casa", fecha: "2026-12-25", momento: "antes de mediodía" });
    assert.deepEqual(r({ frente: "otro", fecha: "2020-01-01", momento: "a las 9" }), { frente: "hermes", fecha: null, momento: null });
    assert.equal(r({ frente: "casa", fecha: "2026-12-25", momento: "a las 9" }).momento, null);
    assert.deepEqual(revisarLugar("no sé", "x", f, "2026-12-24"), { frente: "hermes", fecha: null, momento: null });
  });
});

describe("resúmenes", () => {
  it("toca a su hora, una vez, y no sale si ya pasó el margen", () => {
    assert.equal(tocaResumen(AJUSTES_DEFECTO, [], a("12:29"), TZ), null);
    assert.equal(tocaResumen(AJUSTES_DEFECTO, [], a("12:30"), TZ), "12:30");
    assert.equal(tocaResumen(AJUSTES_DEFECTO, ["2026-12-24|12:30"], a("12:31"), TZ), null);
    assert.equal(tocaResumen(AJUSTES_DEFECTO, [], a("16:00"), TZ), null);
    assert.deepEqual(proximoResumen(AJUSTES_DEFECTO, a("18:00"), TZ), { hora: "12:30", hoy: false });
  });

  it("vacío no se manda; con contenido, los resultados van antes que las preguntas", () => {
    const o = { hora: "17:30", hoy: "2026-12-24", tz: TZ, decisiones: 0, sinFecha: [] };
    assert.equal(armarResumen([], o), null);
    const n = armarResumen(
      [{ title: "¿Cómo dormiste?", body: "Cuéntame", source: "growth", at: a("09:00").toISOString() }, { title: "Informe", body: "Quedó", source: "scheduled", at: a("10:00").toISOString() }],
      o,
    )!;
    assert.equal(n.title, "Resumen de las 5:30");
    assert.ok(n.body.indexOf("Informe") < n.body.indexOf("dormiste"));
  });

  it("ajustes: ignora lo que no entiende y conserva lo demás", () => {
    assert.deepEqual(mezclarAjustes(AJUSTES_DEFECTO, { resumenes: ["99:00"], interrumpe: { junta: false } }), { resumenes: ["12:30", "17:30"], interrumpe: { junta: false, permiso: true, termino: true } });
  });

  it("con una junta en curso espera; al terminar manda uno solo", async () => {
    let e: EstadoResumen = ESTADO_VACIO;
    let junta = true;
    let t = a("11:00");
    const sale: NoticeInput[] = [];
    const r = crearResumen({
      leerAjustes: async () => AJUSTES_DEFECTO,
      leer: async () => e,
      guardar: async (x) => void (e = x),
      ahora: () => t,
      tz: TZ,
      enJunta: () => junta,
      decisiones: () => 0,
      sinFecha: async () => [],
      eventos: async () => [{ title: "Planeación", start: a("14:08").toISOString() }],
      mandar: async (n) => void sale.push(n),
    });
    await Promise.all([r.aplazar({ title: "Uno", body: "a", source: "scheduled" }), r.aplazar({ title: "Dos", body: "b", source: "agent" })]);
    t = a("12:40");
    assert.equal(await r.vuelta(), null);
    junta = false;
    assert.equal(await r.vuelta(), "resumen");
    assert.equal(await r.vuelta(), null);
    assert.match(sale[0]!.body, /Uno[\s\S]*Dos/);
    assert.equal(e.cola.length, 0);
    t = a("14:00");
    assert.equal(await r.vuelta(), "junta");
    assert.equal(await r.vuelta(), null);
    assert.ok(sale.every((n) => n.directo));
  });
});

describe("permiso que vence", () => {
  it("se guarda en vez de perderse; si se corta el turno, no", async () => {
    const d = { frente: "uno", app: "Falsa", herramienta: "Crear", descripcion: "", args: {} };
    let guardadas = 0;
    assert.equal(await pedirPermiso(d, { esperaMs: 5, alVencer: () => void guardadas++ }), "guardada");
    const r = pedirPermiso(d, { alVencer: () => void guardadas++ });
    soltarPermisos("uno");
    assert.equal(await r, "nadie");
    assert.equal(guardadas, 1);
  });
});

describe("la nota se guarda antes de pensar", () => {
  it("si el modelo falla ya está en el vault; si el vault falla no se da por recibida", async () => {
    const hechos: string[] = [];
    const base = { escribir: async () => "", pendiente: async () => null, quitarPendiente: async () => {}, contar: async () => {} };
    const a1 = crearNotas({ ...base, archivo: temp("g.json"), archivar: async () => void hechos.push("vault"), ubicar: async () => { throw new Error("sin modelo"); } });
    await assert.rejects(a1.crear({ id: "nota-0001", texto: "llamar" }));
    assert.deepEqual(hechos, ["vault"]);
    const a2 = crearNotas({ ...base, archivo: temp("h.json"), archivar: async () => { throw new Error("disco lleno"); }, ubicar: async () => ({ frente: "general", fecha: null, momento: null }) });
    await assert.rejects(a2.crear({ id: "nota-0002", texto: "llamar" }));
    assert.deepEqual(await a2.listar(), []);
  });
});
