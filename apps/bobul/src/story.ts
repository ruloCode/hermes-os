/**
 * El cuento de Navidad, en verso, al estilo de Rafael Pombo y con sus personajes (dominio público; los
 * versos son nuevos). El código lleva la trama. Lo que inventan los niños va en medio del verso y la
 * rima la ponen palabras ya escritas: por eso rima con cualquier cosa que digan.
 */
import type { SkillId } from "./challenges.ts";
import { norm } from "./text.ts";

export type Story = { ids: string[]; names: string[]; level: number; ideas: string[]; finished?: string };
export type Place = "pesebre" | "charco" | "cocina" | "camino" | "fiesta" | "cielo";
export type Level = {
  place: Place; who: string; intro: string[]; ask: string; example: string;
  /** Si no se entendió o no conviene, Bobul pone esto. */
  idea: string;
  use: (idea: string) => string;
  pre?: string; skills: SkillId[]; win?: string;
};

export const CHORUS = "¡Salta, Rinrín, Rinrín, salta,\nque una lucecita falta!";
export const LEVELS: Level[] = [
  { place: "pesebre", who: "rinrin", skills: [],
    intro: ["Rinrín Renacuajo, muy tieso y coqueto,\ntomó del pesebre la estrella en secreto;", "se fue para un baile, brincando ligero,\n¡y en cinco pedazos cayó del sombrero!", "«¡Ay, niños!», decía Rinrín afligido,\n«¿me ayudan a hallar lo que se ha perdido?»"],
    ask: "Necesitamos un compañero de viaje. ¿Quién viene con nosotros?", example: "Puede ser un animal, una persona, ¡lo que se les ocurra!", idea: "un perro con botas",
    use: (x) => `Y para el camino, con mucha alegría,\nllegó ${x}, ¡qué gran compañía!` },
  { place: "charco", who: "rinrin", skills: ["rhymes", "first-sound"],
    intro: ["Llegaron al charco, redondo y sereno,\nde ranas cantoras y lirios muy lleno.", "El agua, de pronto, se puso a temblar…\n¡pues algo muy raro quería asomar!"],
    ask: "¿Qué sale del agua?", example: "Inventen algo bien raro. ¡Todo se vale!", idea: "un pez con sombrero",
    use: (x) => `Del charco, de pronto, salió chapoteando\n${x}, ¡y venía cantando!`,
    pre: "«La luz está abajo», le dijo a Rinrín;\n«si escuchan atentos, la encuentran al fin».",
    win: "¡Saltó la primera, redonda y brillante!\nRinrín se la guarda, feliz y elegante." },
  { place: "cocina", who: "viejecita", skills: ["count", "compare"],
    intro: ["Había una viejita, pobre, pobrecita,\ncon veinte pasteles en la cocinita;", "con queso, natilla, buñuelos y miel,\ny dice que tiene… ¡tan solo un clavel!"],
    ask: "¿Qué hay escondido en la olla?", example: "Puede ser comida, o algo que no debería estar ahí.", idea: "un zapato con salsa",
    use: (x) => `Destapan la olla, que hierve y retumba:\n¡sale ${x} bailando una rumba!`,
    pre: "«Mi luz se ha perdido entre tanta comida;\nquien cuente conmigo, la encuentra enseguida».",
    win: "¡Salió la segunda de entre los tamales!\nLa vieja aplaudía con dos delantales." },
  { place: "camino", who: "simon", skills: ["vowels", "syllables", "words"],
    intro: ["Simón el Bobito salió muy formal,\ncon botas de queso y abrigo de sal;", "sembró unos zapatos, regó un pantalón,\n¡y puso a secar, en agua, un jabón!"],
    ask: "¿Qué lleva Simón en el bolsillo?", example: "Simón es muy distraído. ¡Puede llevar cualquier cosa!", idea: "una nube dormida",
    use: (x) => `Se mira el bolsillo, se rasca la frente,\n¡y saca ${x}! Se ríe la gente.`,
    pre: "«La luz la cambié por este recado;\nsi leen lo que dice, la tienen al lado».",
    win: "¡Salió la tercera! Simón, de contento,\nse puso a bailar con sacos de viento." },
  { place: "fiesta", who: "mirringa", skills: ["add", "subtract", "teens"],
    intro: ["Mirringa Mirronga, la gata candonga,\nprepara una fiesta con salsa y milonga;", "los gatos llegaron, de gala y corbata,\ny van a novena con pitos de lata."],
    ask: "Tocan la puerta de la fiesta. ¿Quién llega?", example: "Puede ser alguien de la familia, ¡o un invitado loquísimo!", idea: "un burro bailarín",
    use: (x) => `Tocaron la puerta, tres golpes, con maña:\n¡llegó ${x} con traje de araña!`,
    pre: "«La luz la escondí», maullaba la gata;\n«quien haga mis cuentas, la encuentra en la lata».",
    win: "¡Brincó ya la cuarta! La gata y su gente\nbailaron la cumbia muy alegremente." },
  { place: "cielo", who: "avestruz", skills: ["rhymes", "add", "first-sound", "compare"],
    intro: ["Subieron al cielo por una escalera\nde música, nubes y flor de pradera.", "Allá, la más chica, la última luz,\ndormía tapada con un avestruz."],
    pre: "«Respondan ahora, bajito, al oído,\ny así se despierta la luz que ha dormido».",
    win: "¡Prendió ya la quinta! Y, todas unidas,\nla estrella volvió con luces prendidas.",
    ask: "La estrella les concede un deseo para toda la familia. ¿Qué le piden?", example: "Pidan algo lindo, para todos.", idea: "que siempre estemos juntos",
    use: (x) => `Pidieron, mirando la luz en la altura:\n«${x}»… ¡y brilló con dulzura!` },
];
export const LAST = LEVELS.length - 1;
export const MORAL = "Rinrín la devuelve, pidiendo perdón:\n«Lo ajeno se cuida con el corazón».";
export const closing = (names: string[]) => `Y aquí se termina, señoras, señores,\n${names.length > 1 ? "el cuento que hicieron sus dos escritores:" : "el cuento inventado con tantos colores:"}`;
/** «Ana y Leo», «Ana e Inés». */
export const together = (names: string[]) => names.reduce((a, b) => `${a} ${/^h?i(?!e)/.test(norm(b)) ? "e" : "y"} ${b}`);
export const newStory = (kids: { id: string; name: string }[]): Story => ({ ids: kids.map((k) => k.id), names: kids.map((k) => k.name), level: 0, ideas: [] });

const FILLER = /^(?:(?:pues|eh+|mmm+|este|bueno|ya se|yo digo|yo creo|yo quiero|digamos|digo|que tal|oye|bobul|si|no|y|que|es|era|hay|sale|salio|salga|sea|haya|viene|venga|llega|llego|llegue|lleva|tiene|aparece|aparecio|seria|puede ser|le pedimos|pedimos|queremos|quiero|deseo|nosotros)\s+)+/;
const WISH = /^(?:(?:pues|eh+|mmm+|bueno|yo|queremos|quiero|le pedimos|pedimos|deseo|pido)\s+)+/;
/** Deja el invento listo para el verso: sin muletillas y con artículo. null = no sirve. */
export function idea(text: string, wish = false): string | null {
  let t = text.replace(/[¡!¿?"«»]/g, "").replace(/\s*[.;…]+\s*/g, ", ").replace(/\s+/g, " ").replace(/[ ,]+$/, "").trim().replace(/, (Una?|Unos|Unas|El|Las?|Los) /g, (m) => m.toLowerCase());
  const n = norm(t);
  if (n.length < 2 || /^(no se|ni idea|nada|no|si|ya|aja|eh+|mm+|hola)$/.test(n)) return null;
  const words = t.split(" ");
  // Las muletillas se buscan sin tildes y se quitan contando palabras.
  const plain = `${words.map((w) => norm(w) || w).join(" ")} `;
  const lead = plain.match(wish ? WISH : FILLER)?.[0].trim();
  const skip = lead ? lead.split(" ").length : 0;
  const rest = words.slice(skip);
  if (!rest.length) return null;
  t = rest.join(" ").replace(/^,\s*/, "").replace(/\bmi\b/gi, wish ? "mi" : "su").replace(/\bmis\b/gi, wish ? "mis" : "sus");
  if (t.split(" ").length > 12) return null;
  if (wish) return t[0].toLowerCase() + t.slice(1);
  const first = norm(t.split(" ")[0]);
  const isName = /^\p{Lu}/u.test(t) && skip > 0; // whisper pone mayúscula al empezar: solo cuenta si venía en medio
  if (isName) return t;
  t = t[0].toLowerCase() + t.slice(1);
  if (/^(un|una|unos|unas|el|la|los|las|su|sus|muchos|muchas|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|cien|mil|\d+|otro|otra|papa|mama)$/.test(first)) return t;
  const many = /[^s]s$/.test(first) && first.length > 4, fem = /(a|as|cion|dad)$/.test(first);
  return `${many ? (fem ? "unas" : "unos") : fem ? "una" : "un"} ${t}`;
}

const PICS: Record<string, string> = Object.fromEntries(`dinosaurio 🦖|dragon 🐉|perro 🐶|gato 🐱|gata 🐱|raton 🐭|vaca 🐮|caballo 🐴|burro 🫏|oso 🐻|leon 🦁|tigre 🐯|elefante 🐘|jirafa 🦒|mono 🐵|gorila 🦍|cocodrilo 🐊|serpiente 🐍|culebra 🐍|rana 🐸|sapo 🐸|tortuga 🐢|pez 🐟|pescado 🐟|tiburon 🦈|ballena 🐋|delfin 🐬|pulpo 🐙|cangrejo 🦀|pato 🦆|gallina 🐔|pollo 🐔|pollito 🐥|gallo 🐓|pinguino 🐧|buho 🦉|loro 🦜|aguila 🦅|avestruz 🪶|conejo 🐰|zorro 🦊|lobo 🐺|cerdo 🐷|marrano 🐷|oveja 🐑|chivo 🐐|cabra 🐐|reno 🦌|venado 🦌|unicornio 🦄|mariposa 🦋|abeja 🐝|arana 🕷️|caracol 🐌|hormiga 🐜|murcielago 🦇|robot 🤖|fantasma 👻|monstruo 👾|extraterrestre 👽|marciano 👽|zombi 🧟|vampiro 🧛|bruja 🧙|mago 🧙|princesa 👸|principe 🤴|rey 🤴|reina 👸|hada 🧚|sirena 🧜‍♀️|superheroe 🦸|superman 🦸|spiderman 🕷️|batman 🦇|hulk 💪|ninja 🥷|pirata 🏴‍☠️|astronauta 🧑‍🚀|payaso 🤡|bebe 👶|nino 👦|nina 👧|abuela 👵|abuelita 👵|abuelo 👴|abuelito 👴|mama 👩|papa 👨|tio 🧔|tia 👩‍🦱|primo 👦|prima 👧|hermano 👦|hermana 👧|futbolista ⚽|messi ⚽|santa 🎅|noel 🎅|duende 🧝|muneco ⛄|nieve ❄️|balon ⚽|pelota ⚽|carro 🚗|moto 🏍️|bicicleta 🚲|avion ✈️|cohete 🚀|barco ⛵|tren 🚂|sombrero 🎩|gorro 🧢|corona 👑|zapato 👟|bota 🥾|media 🧦|calcetin 🧦|guante 🧤|gafa 🕶️|corbata 👔|pizza 🍕|hamburguesa 🍔|papas 🍟|helado 🍦|torta 🎂|pastel 🍰|dulce 🍬|chocolate 🍫|galleta 🍪|pan 🍞|arepa 🫓|queso 🧀|huevo 🥚|sopa 🍲|tamal 🫔|banano 🍌|manzana 🍎|fresa 🍓|sandia 🍉|limon 🍋|zanahoria 🥕|tomate 🍅|flor 🌸|arbol 🌳|luna 🌙|sol ☀️|estrella ⭐|nube ☁️|arcoiris 🌈|fuego 🔥|rayo ⚡|regalo 🎁|globo 🎈|guitarra 🎸|tambor 🥁|trompeta 🎺|telefono 📱|celular 📱|computador 💻|televisor 📺|libro 📖|llave 🔑|moneda 🪙|plata 💰|oro 🪙|diamante 💎|tesoro 💰|espada ⚔️|popo 💩|caca 💩|moco 🤧|diente 🦷|pie 🦶|mano ✋|corazon ❤️|amor ❤️|familia ❤️|juntos ❤️|felices 😊|feliz 😊|salud 💪|casa 🏠|playa 🏖️|mar 🌊|viaje 🧳`.split("|").map((x) => { const i = x.indexOf(" "); return [x.slice(0, i), x.slice(i + 1)]; }));
/** Los dibujos de lo que inventaron; hasta tres. */
export function pics(text: string): string[] {
  const out: string[] = [];
  for (const w of norm(text).split(" ")) {
    const p = PICS[w] ?? PICS[w.replace(/s$/, "")] ?? PICS[w.replace(/es$/, "")] ?? PICS[w.replace(/it([oa])s?$/, "$1")] ?? PICS[w.replace(/ot([ea])s?$/, "o")];
    if (p && !out.includes(p)) out.push(p);
  }
  return out.slice(0, 3);
}
