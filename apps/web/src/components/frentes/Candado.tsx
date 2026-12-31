"use client";

// Lo que se ve de un agente bloqueado: nada de lo hablado, solo la clave. Quien
// lo impone es el agente; esta pantalla solo la pide.

import { useCallback, useEffect, useId, useState } from "react";
import type { FrenteAvatar } from "@hermes/shared";
import { abrirCandado, cambiarClave, crearClave, estadoCandado } from "@/lib/candado-api";
import { AgentAvatar } from "./AgentAvatar";
import { Icon } from "./Icon";

const CAMPO = "h-11 w-full rounded-sm border border-line-2 bg-panel px-3 text-md text-text";
const BOTON = "h-11 cursor-pointer rounded-sm bg-accent-solid px-4 text-sm font-medium text-on-accent transition-opacity hover:opacity-90 disabled:cursor-default disabled:opacity-60";

function Clave({ etiqueta, valor, onChange, ver, nueva = false, foco = false }: { etiqueta: string; valor: string; onChange: (v: string) => void; ver: boolean; nueva?: boolean; foco?: boolean }) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5 text-left">
      <label htmlFor={id} className="text-sm text-text-dim">
        {etiqueta}
      </label>
      <input id={id} type={ver ? "text" : "password"} autoComplete={nueva ? "new-password" : "current-password"} autoFocus={foco} value={valor} onChange={(e) => onChange(e.target.value)} maxLength={200} className={CAMPO} />
    </div>
  );
}

const Ver = ({ ver, setVer }: { ver: boolean; setVer: (v: boolean) => void }) => (
  <label className="flex min-h-9 cursor-pointer items-center gap-2 text-sm text-text-dim">
    <input type="checkbox" checked={ver} onChange={(e) => setVer(e.target.checked)} className="h-4 w-4 accent-[var(--color-accent-solid)]" />
    Mostrar
  </label>
);

export function Candado({ frente }: { frente: { nombre: string; avatar?: FrenteAvatar } }) {
  const [hayClave, setHayClave] = useState<boolean | null>(null);
  const [clave, setClave] = useState("");
  const [otra, setOtra] = useState("");
  const [ver, setVer] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  const mirar = useCallback(async () => {
    try {
      setHayClave((await estadoCandado()).hayClave);
      setError(null);
    } catch {
      setError("El agente no contesta.");
    }
  }, []);
  useEffect(() => void mirar(), [mirar]);

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (ocupado || !clave) return;
    if (!hayClave && clave !== otra) return setError("Las dos no coinciden.");
    setOcupado(true);
    const mal = await (hayClave ? abrirCandado(clave) : crearClave(clave));
    // Si abrió, esta pantalla ya no está.
    if (!mal) return;
    setOcupado(false);
    setError(mal);
    if (hayClave) setClave("");
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col items-center overflow-y-auto">
      <div className="my-auto flex w-full max-w-[340px] flex-col items-center gap-4 py-10 text-center">
        {frente.avatar && <AgentAvatar kind={frente.avatar} size={64} />}
        <h1 className="flex items-center gap-2 text-lg font-semibold text-text">
          <Icon name="candado" size={18} />
          {frente.nombre}
        </h1>
        {hayClave === null ? (
          !error && <div role="status" aria-label="Cargando" className="skeleton h-11 w-full" />
        ) : (
          <form onSubmit={(e) => void enviar(e)} className="flex w-full flex-col gap-3">
            <p className="text-sm leading-relaxed text-text-dim">
              {hayClave ? "Escribe tu clave para abrirlo. Se bloquea solo a los 10 minutos sin uso." : "Crea la clave que vas a usar en esta pantalla. En el teléfono se abre con tu huella."}
            </p>
            <Clave etiqueta={hayClave ? "Clave" : "Clave nueva, de 6 caracteres o más"} valor={clave} onChange={setClave} ver={ver} nueva={!hayClave} foco />
            {!hayClave && <Clave etiqueta="Repítela" valor={otra} onChange={setOtra} ver={ver} nueva />}
            <Ver ver={ver} setVer={setVer} />
            <button type="submit" disabled={ocupado || !clave || (!hayClave && !otra)} className={BOTON}>
              {ocupado ? "Un momento…" : hayClave ? "Abrir" : "Crear y abrir"}
            </button>
          </form>
        )}
        {error && (
          <p role="alert" className="text-sm text-red">
            {error}
          </p>
        )}
        {error && hayClave === null && (
          <button type="button" onClick={() => void mirar()} className="h-10 cursor-pointer rounded-sm border border-line-2 px-4 text-sm font-medium text-text hover:bg-hover">
            Volver a intentar
          </button>
        )}
      </div>
    </div>
  );
}

/** En la ficha: cambiarla pide la actual. */
export function CambiarClave() {
  const [abierto, setAbierto] = useState(false);
  const [actual, setActual] = useState("");
  const [nueva, setNueva] = useState("");
  const [ver, setVer] = useState(false);
  const [dice, setDice] = useState<{ mal: boolean; texto: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (ocupado) return;
    setOcupado(true);
    const mal = await cambiarClave(actual, nueva);
    setOcupado(false);
    setDice(mal ? { mal: true, texto: mal } : { mal: false, texto: "Clave cambiada." });
    if (mal) return;
    setActual("");
    setNueva("");
    setAbierto(false);
  };
  return (
    <div className="mt-3 flex flex-col items-start gap-3">
      {abierto ? (
        <form onSubmit={(e) => void enviar(e)} className="flex w-full max-w-[340px] flex-col gap-3">
          <Clave etiqueta="Clave actual" valor={actual} onChange={setActual} ver={ver} foco />
          <Clave etiqueta="Clave nueva, de 6 caracteres o más" valor={nueva} onChange={setNueva} ver={ver} nueva />
          <Ver ver={ver} setVer={setVer} />
          <button type="submit" disabled={ocupado || !actual || !nueva} className={BOTON}>
            Cambiar
          </button>
        </form>
      ) : (
        <button type="button" onClick={() => setAbierto(true)} className="h-9 cursor-pointer rounded-sm border border-line-2 px-3 text-sm font-medium text-text transition-colors hover:bg-hover">
          Cambiar la clave
        </button>
      )}
      {dice && (
        <p role={dice.mal ? "alert" : "status"} className={`text-sm ${dice.mal ? "text-red" : "text-text-dim"}`}>
          {dice.texto}
        </p>
      )}
    </div>
  );
}
