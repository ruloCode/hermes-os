"use client";

import { useState } from "react";
import { Icon } from "@/components/frentes/Icon";

/** Por la red local (http) el navegador no da el portapapeles: queda la forma vieja. */
export async function copiar(texto: string, doc: Document = document): Promise<boolean> {
  try {
    // La ventanita es otro documento: el portapapeles solo atiende al que tiene el foco.
    await (doc.defaultView ?? window).navigator.clipboard.writeText(texto);
    return true;
  } catch {
    const t = doc.createElement("textarea");
    t.value = texto;
    t.style.cssText = "position:fixed;opacity:0";
    doc.body.append(t);
    t.select();
    const ok = doc.execCommand("copy");
    t.remove();
    return ok;
  }
}

export function Copiar({ texto, etiqueta, clase = "" }: { texto: string; etiqueta: string; clase?: string }) {
  const [listo, setListo] = useState(false);
  return (
    <button
      type="button"
      onClick={async (e) => {
        if (!(await copiar(texto, e.currentTarget.ownerDocument))) return;
        setListo(true);
        setTimeout(() => setListo(false), 1_500);
      }}
      aria-label={listo ? "Copiado" : etiqueta}
      title={listo ? "Copiado" : etiqueta}
      className={`grid h-8 w-8 cursor-pointer place-items-center rounded-sm text-text-dim transition-colors hover:bg-hover hover:text-text ${clase}`}
    >
      <Icon name={listo ? "bien" : "copiar"} size={16} />
    </button>
  );
}
