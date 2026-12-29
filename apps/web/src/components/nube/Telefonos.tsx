"use client";

// Vincular el teléfono: un código de un solo uso que la app cambia por su propio
// permiso. Nada secreto viaja en el enlace y cada aparato se quita por separado.

import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { getHermesUrl, hermesFetch } from "@/lib/hermes";

interface Aparato { id: string; nombre: string; creadoAt: number; vistoAt: number }
interface Codigo { codigo: string; hasta: number }

async function pedir<T>(ruta: string, method = "GET"): Promise<T | null> {
  try {
    const r = await hermesFetch(ruta, { method });
    return r.ok ? ((await r.json()) as T) : null;
  } catch {
    return null;
  }
}
const dia = (ms: number) => new Date(ms).toLocaleDateString("es-CO", { day: "numeric", month: "short" });

/** Abre SOLO la app Hermes Phone: otra app no puede atrapar este enlace. */
const enlace = (codigo: string) =>
  `intent://vincular?direccion=${encodeURIComponent(getHermesUrl())}&codigo=${codigo}#Intent;scheme=hermes;package=os.hermes.phone;end`;

export function Telefonos() {
  const [lista, setLista] = useState<Aparato[] | null>(null);
  const [codigo, setCodigo] = useState<Codigo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [android, setAndroid] = useState(false);
  const cargar = useCallback(async () => {
    const r = await pedir<{ aparatos: Aparato[] }>("/aparatos");
    if (r) setLista(r.aparatos);
  }, []);
  useEffect(() => {
    setAndroid(/Android/i.test(navigator.userAgent));
    void cargar();
  }, [cargar]);
  // Con el código a la vista: aparece el teléfono al vincularse y el código se borra al vencer.
  useEffect(() => {
    if (!codigo) return;
    const t = setInterval(() => (Date.now() > codigo.hasta ? setCodigo(null) : void cargar()), 3000);
    return () => clearInterval(t);
  }, [codigo, cargar]);
  if (!lista) return null;

  const local = /\/\/(localhost|127\.0\.0\.1)/.test(getHermesUrl());
  return (
    <section aria-label="Teléfonos" className="flex flex-col gap-3 rounded-lg border border-line bg-panel p-4">
      <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-3">
        <div className="min-w-0">
          <p className="text-base font-medium text-text">Hermes en tu teléfono</p>
          <p className="text-sm text-text-dim">Vincula la app con un código. No necesita cuenta ni contraseña.</p>
        </div>
        <Button
          onClick={async () => {
            const c = await pedir<Codigo>("/aparatos/codigo", "POST");
            setError(c ? null : "No pude crear el código. Hermes no responde.");
            setCodigo(c);
          }}
        >
          {codigo ? "Otro código" : "Vincular teléfono"}
        </Button>
      </div>
      {error && <p role="alert" className="text-sm text-red">{error}</p>}
      {codigo && (
        <div role="status" className="flex flex-col gap-2 border-t border-line pt-3">
          <p className="font-mono text-2xl tracking-widest text-text">{`${codigo.codigo.slice(0, 4)} ${codigo.codigo.slice(4)}`}</p>
          <p className="text-sm break-words text-text-dim">
            Escríbelo en Hermes Phone. Sirve una vez, durante 10 minutos.
            {!local && ` Dirección: ${getHermesUrl()}`}
          </p>
          {android && !local && (
            <a href={enlace(codigo.codigo)} className="inline-flex h-11 items-center self-start rounded-sm border border-line-3 px-4 text-sm text-text hover:bg-hover">
              Abrir en Hermes Phone
            </a>
          )}
        </div>
      )}
      {lista.length > 0 && (
        <ul className="flex flex-col border-t border-line pt-2">
          {lista.map((a) => (
            <li key={a.id} className="flex items-center justify-between gap-4 py-1.5">
              <span className="min-w-0 truncate text-sm text-text">
                {a.nombre} <span className="text-text-dim">vinculado el {dia(a.creadoAt)}</span>
              </span>
              <Button
                size="sm"
                variant="ghost"
                aria-label={`Quitar ${a.nombre}`}
                onClick={async () => {
                  const r = await pedir<{ ok: boolean }>(`/aparatos/${encodeURIComponent(a.id)}`, "DELETE");
                  setError(r ? null : "No pude quitarlo. Inténtalo otra vez.");
                  void cargar();
                }}
              >
                Quitar
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
