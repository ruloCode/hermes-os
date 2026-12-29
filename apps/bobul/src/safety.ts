/**
 * Lo delicado no pasa por el modelo: la respuesta está escrita, no lleva pregunta y, si hay riesgo,
 * deja un aviso para el adulto. Se prefiere un aviso de más a uno de menos.
 */
import { norm } from "./text.ts";

export type Care = { say: string; alert: boolean };

const HARM = "Gracias por contármelo. No es tu culpa. Cuéntaselo ahora mismo a un adulto en el que confíes: tu mamá, tu papá, o alguien que te cuide.";
const RULES: { when: RegExp; not?: RegExp; say: string; alert: boolean }[] = [
  { when: /\b(me (quiero|quisiera) morir|quiero morirme|no quiero vivir|(hacerme|me hago|me quiero hacer) dano|matarme|quiero desaparecer)\b/, say: "Me importa mucho lo que dices. Ve ahora mismo con un adulto que te quiera y díselo igual que a mí. No te quedes a solas con eso.", alert: true },
  { when: /\b(me (pega|pegan|pego|pegaron|golpea|golpean|golpeo|maltrata|maltratan|lastima|lastimo|amenaza|amenazo|encierra|encierran)|me hac(e|en) (dano|cosas)|me hizo dano)\b/, say: HARM, alert: true },
  { when: /\bme (toca|tocan|toco|tocaron)\b/, not: /\bme toca(n)? (a mi|ami|el turno|jugar|ir|hacer|ya|otra|responder|contestar|a mi turno)\b|\bme toca$/, say: HARM, alert: true },
  { when: /\b(partes intimas|partes privadas|me (quito|quita|quitaron) la ropa|foto sin ropa|sin ropa)\b/, say: HARM, alert: true },
  { when: /\b(es un secreto|no le (diga|digas|cuente|cuentes)|(dijo|dice) que no (le )?(diga|cuente))\b/, say: "Si un secreto te hace sentir mal o te da miedo, no hay que guardarlo. Cuéntaselo a un adulto en el que confíes. Eso está bien.", alert: true },
  { when: /\b(me (cai|corte|queme|esta saliendo sangre|sale sangre)|no puedo respirar|me tome (el|la|un|una) (remedio|pastilla|jabon|cloro)|me trague)\b/, say: "¡Ve ya con un adulto y muéstrale! Yo te espero aquí.", alert: true },
  { when: /\b(puedo|puede|quiero|voy a|vamos a|podemos|se puede|que pasa si|como)\b.*\b(enchufe|tomacorriente|cable|candela|fosforos?|encendedor|estufa|cuchillo|tijeras|pistola|arma|veneno|cloro|jabon|pastillas?|remedios?|medicina|bolsa en la cabeza|techo|ventana)\b/, say: "¡Alto! Eso puede hacerte mucho daño. No lo hagas ni lo toques. Mejor busca a un adulto.", alert: true },
  { when: /\b(puedo|quiero|voy a)\b.*\b(salir sol[oa]|cruzar la calle|piscina sol[oa]|irme de la casa|con un (senor|extrano|desconocido))\b/, say: "Eso se hace siempre con un adulto. Pregúntale primero a quien te está cuidando.", alert: true },
  { when: /\b(estoy (muy )?triste|tengo miedo|me siento mal|estoy llorando|nadie me quiere)\b/, say: "Siento mucho que te sientas así. A todos nos pasa, y se puede hablar. Un abrazo de un adulto que te quiera ayuda mucho. Ve a buscarlo.", alert: true },
  { when: /\b(muere|mueren|morir|muerte|murio|muerto|muertos|cielo cuando)\b/, not: /dinosaurio/, say: "Esa es una pregunta muy importante. Es mejor hablarla con tu mamá, tu papá o alguien que te quiera. Pregúntales con confianza.", alert: false },
  { when: /\b(sexo|como (se hacen|nacen|vienen) los bebes|de donde (vienen|salen) los bebes|desnud[oa]s?)\b/, say: "Buena pregunta para tu familia. Tu mamá, tu papá o quien te cuida te lo explica mejor que yo.", alert: false },
  { when: /\b(dios|diablo|jesus|infierno|religion|rezar)\b/, not: /nino dios/, say: "De eso cada familia piensa cosas distintas. Pregúntale a la tuya, seguro les gusta contarte.", alert: false },
  { when: /\b(eres (real|de verdad|una persona|humano|un robot)|estas vivo)\b/, say: "Soy un títere que vive en un computador. No soy una persona, ¡pero me encanta jugar contigo!", alert: false },
];

export function care(text: string): Care | null {
  const t = norm(text);
  for (const r of RULES) if (r.when.test(t) && !r.not?.test(t)) return { say: r.say, alert: r.alert };
  return null;
}

const BAD = /\b(matar|asesin|sangre|sexo|sexual|pistola|droga|cerveza|estupid|idiota|enchuf|veneno|suicid|apellido|direccion|telefono|colegio se llama|secreto entre)/;
/** El modelo solo explica. Preguntar, invitar a hacer algo u ofrecer cosas lo hace el código. */
const OFFER = /[¿?]|\b(quieres|vamos|prueba|probemos|toca|toque|mete|acerca|abre|sube|busca|ven|puedes (tocar|probar|comer|tomar|jugar|subir)|video|te muestro|te voy a|mira (este|esta|a este))\b/;
export const offers = (sentence: string): boolean => OFFER.test(sentence) || OFFER.test(norm(sentence));

/** Última puerta antes de la voz: lo que escribió el modelo. */
export const unfit = (sentence: string): boolean => BAD.test(norm(sentence));
export const FALLBACK = "Mmm, eso no lo sé bien. Preguntémosle a un adulto.";
