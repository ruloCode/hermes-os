"use client";

// Lo que une las piezas de una junta: desde una línea o una ayuda se pregunta,
// y desde una respuesta se vuelve a la línea. Sin proveedor (el modo de una
// ayuda a la vez) esas acciones no se pintan.

import { createContext, useContext } from "react";

export interface JuntaUi {
  /** Pone el texto como cita en el chat y lleva el foco allá. */
  citar(texto: string): void;
}

const Ctx = createContext<JuntaUi | null>(null);
export const JuntaUiProvider = Ctx.Provider;
export const useJuntaUi = () => useContext(Ctx);
