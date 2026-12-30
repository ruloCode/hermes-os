/**
 * Categoría de una compra según el comercio que escribió el banco. Puro.
 *
 * Solo clasifica compras con tarjeta y pagos a empresas ("Compra en X", "Pago a
 * X"). Un envío a una persona no dice para qué fue: se queda en "otros", igual
 * que un comercio que ninguna regla reconoce. Lo que el dueño corrige
 * (`learned`) manda sobre las reglas.
 */
import type { FinanceCategory } from "./types.js";

/** Sube al cambiar las reglas: el agente vuelve a clasificar lo automático. */
export const MERCHANT_RULES_VERSION = 1;

/** Pasarelas que anteponen su nombre al de la tienda: "BOLD SA*CAFE UNO", "DL*UBER RIDES". */
const GATEWAY = /^(bold( sa)?|dl|paypal|pwscco|mercado ?pago|payu|wompi|epayco|addi|sumup) ?\*/;

function clean(note: string | null | undefined): string | null {
  const m = /^(?:Compra en|Pago a) (.+)$/.exec(note?.trim() ?? "");
  if (!m) return null;
  const s = m[1]!.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(GATEWAY, "");
  return s.replace(/[^a-z0-9.&]+/g, " ").trim() || null;
}

/** Nombre estable del comercio (sin pasarela ni códigos de cada cobro), para recordar lo que corrige el dueño. */
export function merchantId(note: string | null | undefined): string | null {
  const s = clean(note);
  if (!s) return null;
  // Estos dos cambian de código en cada cobro, y a veces sin ningún dígito.
  const varying = /^(airbnb|facebk)\b/.exec(s);
  if (varying) return varying[1]!;
  return s.split(" ").filter((w) => !/\d/.test(w) || /^[a-z]\d$/.test(w)).join(" ") || s;
}

// En orden: gana la primera. Lo específico va antes ("uber eats" antes que "uber",
// "subway eds" es comida aunque esté en una estación, la droguería del aeropuerto es salud).
const RULES: ReadonlyArray<readonly [FinanceCategory, RegExp]> = [
  ["salud", /\b(farmatodo|droguerias?|farmacias?|locatel|cruz verde|drogas|clinica|hospital|odontolog\w*|laboratorio|optica|sanitas|colsanitas|compensar)\b/],
  ["restaurantes", /\b(uber eats|didi food|rappi|ifood|subway|mcdonalds?|kfc|burger|hamburgues\w*|pizz\w*|poke|sushi|restaura\w*|cafe|cafeteria|coffee|juan valdez|tostao|starbucks|panaderia|pasteleria|heladeria|asadero|parrilla|cocina|mexicano|taqueria|crepes|frisby|el corral|presto)\b/],
  ["suscripciones", /\b(anthropic|claude|openai|chatgpt|grok|xai|spotify|netflix|disney|hbo|prime video|youtube|google one|icloud|apple.com|supabase|vercel|modal.com|fal features|postiz|github|cursor|elevenlabs|hostinger|cloudflare|figma|notion|adobe|microsoft|canva|digitalocean|railway)\b/],
  ["transporte", /\b(uber|didi|cabify|indrive|taxis?|transmilenio|terpel|primax|texaco|gasolin\w*|eds|parqueadero|parking|peajes?|flypass)\b/],
  ["viajes", /\b(avianca|jetsmart|latam|wingo|satena|clic air|airbnb|booking|expedia|despegar|hostel|hostal|hotel|aer|aero|aerop|aeropuerto)\b/],
  ["mercado", /\b(olimpica|d1|tiendas ara|exito|carulla|jumbo|makro|pricesmart|isimo|oxxo|supermercado|minimercado|supertienda|fruver)\b/],
  ["servicios", /\b(comunicacion celular|comcel|claro|movistar|tigo|etb|enel|codensa|vanti|acueducto|epm|gas natural)\b/],
  ["educacion", /\b(universidad|univ|colegio|udemy|platzi|coursera|domestika|libreria)\b/],
  ["ropa", /\b(calzado|zapateria|adidas|nike|zara|koaj|arturo calle|tennis|under armour|patprimo|seven seven)\b/],
  ["vivienda", /\b(home sentry|homecenter|sodimac|ikea|easy|arriendo|inmobiliaria)\b/],
  ["entretenimiento", /\b(cine|cinemas?|cine colombia|cinepolis|procinal|royal films|steam|steamgames|playstation|nintendo|tuboleta|ticketmaster)\b/],
];

/** Categoría del comercio, o null si no se sabe. */
export function merchantCategory(note: string | null | undefined, learned: Readonly<Record<string, string>> = {}): string | null {
  const key = merchantId(note);
  if (!key) return null;
  if (Object.hasOwn(learned, key)) return learned[key]!;
  const text = clean(note)!;
  return RULES.find(([, re]) => re.test(text))?.[0] ?? null;
}
