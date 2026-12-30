import assert from "node:assert/strict";
import { test } from "node:test";
import { merchantCategory, merchantId } from "@hermes/shared";

const cat = (m: string) => merchantCategory(`Compra en ${m}`);

test("comercios como los escribe el banco", () => {
  const want: Record<string, string | null> = {
    "UBER*RIDES": "transporte", "DL*UBER RIDES": "transporte", "UBER *EATS": "restaurantes", "EDS NORTE GAS": "transporte",
    "SUBWAY EDS NORTE": "restaurantes", "BOLD SA*CAFE UNO": "restaurantes", "DROGUERIA UNO AERO": "salud",
    "DROGUERIA UNIVERSAL N": "salud", "UNIVERSIDAD UNO": "educacion", "SUPERTIENDA OLIMPICA 4": "mercado", "TIENDA D1 SUR": "mercado",
    "ANTHROPIC* CLAUDE SUB": "suscripciones", "GOOGLE *GOOGLE*ONE 05M": "suscripciones", "AIRBNB * HMAAAA1111": "viajes",
    "HOME SENTRY NORTE": "vivienda", "CALZADO UNO": "ropa", "BOLD SA*TIENDA RARA": null, "FACEBK *AAAA11BBB2": null,
  };
  for (const [m, c] of Object.entries(want)) assert.equal(cat(m), c, m);
  assert.equal(merchantCategory("Pago a COMUNICACION CELULAR SA COMCEL"), "servicios");
});

test("un envío, un retiro o una nota dictada no se adivinan", () => {
  for (const n of ["A CAFE LUNA (Nequi)", "Retiro en EXITO", "Envío desde Nequi", "uber al centro", "", null]) assert.equal(merchantCategory(n), null);
});

test("lo aprendido manda, aunque cambie el código del cobro", () => {
  assert.equal(merchantId("Compra en FACEBK *AAAABBBB"), merchantId("Compra en FACEBK *AAAA11BBB2"));
  assert.equal(merchantId("Compra en BOLD SA*TIENDA DOS"), "tienda dos");
  assert.equal(merchantCategory("Compra en AIRBNB * XYZ", { airbnb: "vivienda" }), "vivienda");
  assert.equal(merchantCategory("Compra en CONSTRUCTOR", {}), null, "nombres heredados de Object no cuentan");
});
