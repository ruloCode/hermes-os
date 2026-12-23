import assert from "node:assert/strict";
import { test } from "node:test";
import {
  MAX_RECOVER_FAILURES,
  isPlanLimitError,
  liveFailureMessage,
  planResetOf,
  recoverable,
} from "./live-recovery.js";

// El error tal cual lo dejó el SDK el 2026-11-13.
const LIMIT =
  "Error: Claude Code returned an error result: You've hit your session limit · resets 1:50pm (America/Bogota)";

test("el límite del plan se reconoce y no se confunde con un fallo del análisis", () => {
  assert.equal(isPlanLimitError(LIMIT), true);
  assert.equal(isPlanLimitError(new Error("You've hit your weekly limit · resets Nov 20, 1am")), true);
  assert.equal(isPlanLimitError("API Error: 529 Overloaded"), true);
  // El de 2026-12-07: dígito y guion en el nombre del límite.
  assert.equal(
    isPlanLimitError(
      "Claude Code returned an error result: You've hit your 5-hour limit · resets 6:10pm (America/Bogota)",
    ),
    true,
  );
  assert.equal(isPlanLimitError(new Error("El análisis no produjo un resumen con accionables.")), false);
  assert.equal(isPlanLimitError(new Error("Reached maximum number of turns (16)")), false);
  assert.equal(isPlanLimitError(undefined), false);
});

test("la hora de vuelta sale del error, sin la zona entre paréntesis", () => {
  assert.equal(planResetOf(LIMIT), "1:50pm");
  assert.equal(planResetOf("You've hit your weekly limit · resets Nov 20, 1am"), "Nov 20, 1am");
  assert.equal(planResetOf("You've hit your session limit"), null);
  assert.equal(planResetOf("You've hit your 5-hour limit · resets 6:10pm (America/Bogota)"), "6:10pm");
});

test("el mensaje dice el motivo y que la transcripción está a salvo", () => {
  const limit = liveFailureMessage(LIMIT, "junta");
  assert.match(limit, /límite/);
  assert.match(limit, /1:50pm/);
  assert.match(limit, /a salvo/);
  assert.match(limit, /acta/);

  const other = liveFailureMessage(new Error("El análisis no produjo un resumen con accionables."), "junta");
  assert.match(other, /no produjo un resumen/);
  assert.match(other, /a salvo/);
  assert.doesNotMatch(other, /Error: /);

  assert.match(liveFailureMessage(LIMIT, "clase"), /reporte de la clase/);
});

test("una junta viva nunca se recupera desde su propio snapshot", () => {
  for (const memoryStatus of ["connecting", "live", "stopping", "ingesting", "done"] as const) {
    assert.equal(recoverable({ memoryStatus, failures: 0 }), false, memoryStatus);
  }
  // Falló y sigue 10 min en memoria, o ya se olvidó: se reintenta.
  assert.equal(recoverable({ memoryStatus: "error", failures: 0 }), true);
  assert.equal(recoverable({ failures: 0 }), true);
});

test("los fallos con trabajo tienen tope; pasado, deja de reintentar sola", () => {
  assert.equal(recoverable({ failures: MAX_RECOVER_FAILURES - 1 }), true);
  assert.equal(recoverable({ failures: MAX_RECOVER_FAILURES }), false);
});
