"use client";

// Un conector por dentro: qué hace, quién lo usa, qué se sabe de él ahora y
// cómo se quita.

import { useEffect, useState } from "react";
import type { BloqueConector, ConectorDetalle as Datos, ConectorView, HerramientaConector } from "@hermes/shared";
import { AgentAvatar } from "@/components/frentes/AgentAvatar";
import { Icon } from "@/components/frentes/Icon";
import { agenteEnEstaMaquina, comprobarConector, conectar, desconectar, detalleConector, elegirAgentes } from "@/lib/conectores";
import { hace, plural } from "@/lib/fechas";
import { useFrentes } from "@/state/FrentesProvider";
import { useWorkspace } from "@/state/WorkspaceContext";
import { Logo } from "./Logo";

const SECUNDARIO = "h-11 cursor-pointer rounded-full border border-line-2 px-5 text-sm font-medium text-text transition-colors hover:bg-hover disabled:opacity-50";

export function BotonConectar({ c, compacto = false }: { c: ConectorView; compacto?: boolean }) {
  const f = useFrentes();
  const [fallo, setFallo] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const motivo = fallo ?? (c.autorizando ? null : c.error);
  if (!agenteEnEstaMaquina()) {
    return compacto ? null : <p className="max-w-[260px] text-sm text-text-dim">Para conectarlo, abre Hermes en la computadora donde corre.</p>;
  }
  return (
    <div className="flex shrink-0 flex-col items-end gap-1.5">
      <button
        type="button"
        disabled={ocupado}
        aria-label={compacto ? `Conectar ${c.nombre}` : undefined}
        onClick={async () => {
          setOcupado(true);
          setFallo(await conectar(c, f.active?.id));
          setOcupado(false);
        }}
        className={
          compacto
            ? "h-9 cursor-pointer rounded-full border border-line-2 bg-panel px-4 text-sm font-medium text-text transition-colors hover:border-text-dim disabled:opacity-50"
            : c.estado === "bien"
              ? SECUNDARIO
              : "h-11 cursor-pointer rounded-full bg-text px-5 text-sm font-medium text-bg transition-opacity hover:opacity-85 disabled:opacity-50"
        }
      >
        {c.autorizando ? "Abrir otra vez" : c.estado === "sin-configurar" ? "Conectar" : c.estado === "bien" ? "Cambiar de cuenta" : "Reconectar"}
      </button>
      {c.autorizando && <p role="status" className="text-sm text-text-dim">{compacto ? "Esperando…" : "Esperando a que autorices…"}</p>}
      {motivo && <p role="alert" className="max-w-[260px] text-right text-sm text-red">{motivo}</p>}
    </div>
  );
}

const PUNTO = { bien: "bg-green", atencion: "bg-amber", caido: "bg-red", "sin-configurar": "bg-text-faint" };
const TONO = { bien: "bg-green", aviso: "bg-amber", mal: "bg-red" };

export function ConectorDetalle({ c, volver }: { c: ConectorView; volver: () => void }) {
  const f = useFrentes();
  const ws = useWorkspace();
  const [datos, setDatos] = useState<Datos | null>(null);
  const [ocupado, setOcupado] = useState(false);
  // Una prueba nueva o un cambio de estado traen datos nuevos.
  useEffect(() => {
    let vivo = true;
    void detalleConector(c.id).then((d) => vivo && d && setDatos(d));
    return () => {
      vivo = false;
    };
  }, [c.id, c.comprobado, c.estado]);

  const configurado = c.estado !== "sin-configurar";
  const servidor = c.categoria === "servidores";
  const dueno = servidor ? f.list.find((x) => x.id === c.agentes?.[0]) : undefined;
  const frase = {
    bien: c.detalle ? `Funciona: ${c.detalle}` : "Funciona",
    atencion: c.detalle ?? "El servicio rechazó el permiso",
    caido: c.detalle ?? "No responde",
    "sin-configurar": c.detalle ?? "Falta configurarlo",
  }[c.estado].replace(/\.$/, "");

  return (
    <div className="flex flex-col gap-10">
      <div>
        <button type="button" autoFocus onClick={volver} className="-mt-2 -ml-2 flex h-11 cursor-pointer items-center gap-1 rounded-sm px-2 text-sm text-text-dim transition-colors hover:text-text">
          <Icon name="volver" size={16} />
          Todos los conectores
        </button>
        <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-4">
          <Logo id={c.id} nombre={c.nombre} size={64} />
          <div className="min-w-[200px] flex-1">
            <h3 className="text-xl font-semibold text-text">{c.nombre}</h3>
            <p className="mt-1 text-md text-text-dim">{c.resumen}</p>
          </div>
          {c.conectar && <BotonConectar c={c} />}
          {dueno && (
            <button
              type="button"
              onClick={() => {
                ws.setAjustes(null);
                f.open(dueno.id);
              }}
              className={SECUNDARIO}
            >
              Hablar con {dueno.nombre}
            </button>
          )}
        </div>
        <div className="mt-5 flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 text-sm text-text-dim">
          <span className="flex min-w-0 items-center gap-2.5">
            <span aria-hidden className={`h-2 w-2 shrink-0 rounded-full ${PUNTO[c.estado]}`} />
            <span className="text-text">{frase}.</span>
          </span>
          {c.comprobado && <span>Se comprobó {hace(c.comprobado)}.</span>}
          {configurado && (
            <button
              type="button"
              disabled={ocupado}
              onClick={async () => {
                setOcupado(true);
                await comprobarConector(c.id);
                setOcupado(false);
              }}
              className="-mx-2 h-11 cursor-pointer rounded-sm px-2 font-medium text-accent hover:underline disabled:opacity-60"
            >
              {ocupado ? "Comprobando…" : "Comprobar ahora"}
            </button>
          )}
        </div>
      </div>

      {datos?.bloques.map((b) => <Bloque key={b.titulo} b={b} />)}
      {c.eligeAgentes && configurado && <QuienLaUsa c={c} />}
      {configurado && datos?.herramientas.length ? (
        <Herramientas lista={datos.herramientas} />
      ) : (
        <section>
          <h4 className="text-md font-semibold text-text">{servidor ? "Órdenes que acepta" : "Qué puede hacer"}</h4>
          {servidor && <p className="mt-1 text-sm text-text-dim">El servidor rechaza cualquier otra. Las que hacen cambios se piden en la conversación.</p>}
          <ul className="mt-2 divide-y divide-line">
            {c.puede.map((p) => (
              <li key={p.texto} className="flex min-h-13 items-center gap-4 text-sm text-text">
                <span className={`flex-1 ${servidor ? "font-mono" : ""}`}>{p.texto}</span>
                <span className="text-text-dim">{p.escribe ? "Hace cambios" : "Solo lee"}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {c.conectar === "app" && configurado && <Desconectar c={c} />}
    </div>
  );
}

function Bloque({ b }: { b: BloqueConector }) {
  return (
    <section>
      <h4 className="text-md font-semibold text-text">{b.titulo}</h4>
      {b.nota && <p className="mt-1 text-sm text-text-dim">{b.nota}</p>}
      <ul className="mt-2 grid grid-cols-2 gap-x-10 max-[899px]:grid-cols-1">
        {b.filas.map((x) => (
          <li key={x.nombre} className="flex min-h-13 items-center gap-3 border-b border-line py-2 text-sm">
            <span className="min-w-0 flex-1">
              <span className="block truncate text-text">{x.nombre}</span>
              {x.mas && <span className="block truncate text-text-dim">{Number.isNaN(Date.parse(x.mas)) || !/^\d{4}-/.test(x.mas) ? x.mas : hace(x.mas)}</span>}
            </span>
            <span className="flex shrink-0 items-center gap-2 text-text">
              {x.tono && <span aria-hidden className={`h-2 w-2 rounded-full ${TONO[x.tono]}`} />}
              {x.valor}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function QuienLaUsa({ c }: { c: ConectorView }) {
  const f = useFrentes();
  const [fallo, setFallo] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const suyos = c.agentes ?? [];
  return (
    <section>
      <h4 className="text-md font-semibold text-text">Quién la usa</h4>
      <p className="mt-1 text-sm text-text-dim">Leer es libre. Cada cambio te lo pregunta en la conversación antes de hacerlo.</p>
      <ul className="mt-2 grid grid-cols-2 gap-x-10 max-[899px]:grid-cols-1">
        {f.list.map((x) => {
          const si = suyos.includes(x.id);
          return (
            <li key={x.id} className="border-b border-line">
              <button
                type="button"
                role="switch"
                aria-checked={si}
                disabled={ocupado}
                onClick={async () => {
                  setOcupado(true);
                  setFallo(await elegirAgentes(c.id, si ? suyos.filter((id) => id !== x.id) : [...suyos, x.id]));
                  setOcupado(false);
                }}
                className="flex min-h-14 w-full cursor-pointer items-center gap-3 text-left text-sm text-text"
              >
                <AgentAvatar kind={x.avatar} size={28} />
                <span className="min-w-0 flex-1 truncate">{x.nombre}</span>
                <span aria-hidden className={`flex h-6 w-10 shrink-0 items-center rounded-full p-0.5 transition-colors ${si ? "bg-accent" : "bg-line-2"}`}>
                  <span className={`h-5 w-5 rounded-full bg-white shadow-sm transition-transform ${si ? "translate-x-4" : ""}`} />
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {fallo && <p role="alert" className="mt-2 text-sm text-red">{fallo}</p>}
    </section>
  );
}

const PRIMERAS = 8;

function Herramientas({ lista }: { lista: HerramientaConector[] }) {
  const [todas, setTodas] = useState(false);
  return (
    <section>
      <h4 className="text-md font-semibold text-text">
        Herramientas <span className="font-normal text-text-dim">{lista.length}</span>
      </h4>
      <ul className="mt-2 divide-y divide-line">
        {(todas ? lista : lista.slice(0, PRIMERAS)).map((h, i) => (
          <li key={`${h.nombre}-${i}`} className="flex min-h-14 items-center gap-4 py-2.5 text-sm">
            <span className="min-w-0 flex-1">
              <span className="block text-text [overflow-wrap:anywhere]">{h.nombre}</span>
              {h.descripcion && <span className="mt-0.5 line-clamp-2 block text-text-dim">{h.descripcion}</span>}
            </span>
            <span className="shrink-0 text-text-dim">{h.escribe ? "Pide permiso" : "Solo lee"}</span>
          </li>
        ))}
      </ul>
      {lista.length > PRIMERAS && (
        <button type="button" onClick={() => setTodas(!todas)} className="-ml-2 h-11 cursor-pointer rounded-sm px-2 text-sm font-medium text-accent hover:underline">
          {todas ? "Ver menos" : `Ver ${plural(lista.length - PRIMERAS, "más", "más")}`}
        </button>
      )}
    </section>
  );
}

function Desconectar({ c }: { c: ConectorView }) {
  const [seguro, setSeguro] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [fallo, setFallo] = useState<string | null>(null);
  if (!seguro) {
    return (
      <button type="button" onClick={() => setSeguro(true)} className="-ml-2 h-11 cursor-pointer self-start rounded-sm px-2 text-sm font-medium text-red hover:underline">
        Desconectar {c.nombre}
      </button>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-3">
      <p className="basis-full text-sm text-text">Se borra el permiso guardado en esta computadora y ningún agente podrá usarla. Lo que ya está en {c.nombre} no cambia.</p>
      <button
        type="button"
        autoFocus
        disabled={ocupado}
        onClick={async () => {
          setOcupado(true);
          setFallo(await desconectar(c.id));
          setOcupado(false);
        }}
        className={`${SECUNDARIO} text-red`}
      >
        Sí, desconectar
      </button>
      <button type="button" onClick={() => setSeguro(false)} className={SECUNDARIO}>
        Cancelar
      </button>
      {fallo && <p role="alert" className="text-sm text-red">{fallo}</p>}
    </div>
  );
}
