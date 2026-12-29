/** Preguntas que los niños hacen mucho, con respuesta revisada. Salen al instante, sin modelo. */
import { norm, numbers } from "./text.ts";

const A: [RegExp, string][] = [
  [/papa noel|santa claus|nino dios|navidad/, "¡La Navidad es para compartir con la gente que uno quiere! Pregúntale a tu familia cómo la celebran ustedes. ¿Qué es lo que más te gusta de ella?"],
  [/cebras?.*rayas|rayas.*cebra/, "Los científicos creen que las rayas confunden a las moscas que pican. Y cada cebra tiene rayas distintas, ¡como tus huellas!"],
  [/animal.*mas lento|mas lento.*animal/, "El perezoso es de los más lentos. Se mueve tan despacio, que le crecen plantitas verdes en el pelo."],
  [/comen.*conejos|conejos.*comen/, "Los conejos comen sobre todo pasto y hierbas. La zanahoria es solo un gustico."],
  [/flamencos?/, "Los flamencos nacen grises. Se vuelven rosados por el color de los camaroncitos y las algas que comen."],
  [/(hace|hacen|hecho).*\bpan\b/, "El pan se hace con harina, agua y levadura. La levadura infla la masa, y después un adulto la pone en el horno."],
  [/dentro.*comput|comput.*(dentro|funciona)/, "Adentro hay piezas muy pequeñas, llamadas chips. Son las que hacen cuentas y guardan cosas, rapidísimo."],
  [/fuego.*(calient|quema)|(calient|quema).*fuego/, "Cuando algo se quema, suelta mucho calor y luz. Por eso el fuego se mira de lejos, y siempre con un adulto."],
  [/ojos.*(mosca|arana)|(mosca|arana).*ojos/, "La mosca tiene dos ojos grandes y tres chiquitos: cinco. Y muchas arañas tienen ocho."],
  [/gatos?.*(caen|parados)/, "Los gatos sienten rapidito dónde es arriba y dónde es abajo, y giran el cuerpo en el aire. Pero también se pueden lastimar."],
  [/fosil/, "Un fósil es un resto de un ser vivo de hace muchísimo tiempo, que quedó guardado en la roca. Así conocemos a los dinosaurios."],
  [/pollitos?|(gallina|huevo).*primero/, "La gallina calienta sus huevos unas tres semanas. Adentro crece el pollito, y cuando está listo rompe la cáscara con el pico."],
  [/arrug.*(agua|dedos)|dedos.*arrug/, "Cuando estás mucho rato en el agua, tu cuerpo arruga la piel de los dedos. Eso ayuda a agarrar cosas mojadas."],
  [/electricidad/, "La electricidad es una energía que viaja por los cables, y prende la luz y la nevera. Es muy útil, pero los cables solo los toca un adulto."],
  [/monstruos?|fantasmas?/, "Los monstruos viven en los cuentos. ¡Yo parezco uno, y solo doy abrazos! Si algo te da miedo, cuéntaselo a un adulto."],
  [/(que es|cuales son).*vocal|vocales/, "Las vocales son cinco: a, e, i, o, u. Para decirlas, la boca se abre y nada tapa el aire. ¡Dilas conmigo!"],
  [/letras.*(abecedario|alfabeto)|(abecedario|alfabeto).*letras/, "El abecedario en español tiene veintisiete letras. Con ellas se escriben todas las palabras."],
  [/(escribe|escribo).*mama/, "Mamá se escribe: eme, a, eme, a. Dos pedacitos casi iguales: ma, má."],
  [/(escribe|escribo).*papa/, "Papá se escribe: pe, a, pe, a. Dos pedacitos casi iguales: pa, pá."],
  [/pais.*mas grande|mas grande.*pais/, "El país más grande es Rusia. Es tan ancho, que cuando en un lado amanece, en el otro ya casi es de noche."],
  [/que es un pais/, "Un país es un lugar grande donde vive mucha gente que comparte reglas y una bandera. El nuestro es Colombia."],
  [/banar|ducha/, "Al jugar se te pega tierra y sudor. El agua y el jabón se los llevan, y así tu piel está sana. ¡Y se siente rico!"],
  [/plantas?.*duermen/, "Las plantas no duermen como tú, pero de noche algunas cierran sus flores o bajan sus hojas."],
  [/vidrio/, "El vidrio se hace derritiendo arena en un horno muy, muy caliente. Si se rompe, no lo toques, y llama a un adulto."],
  [/(donde vives|donde estas)/, "Vivo en este computador, detrás de mi mesón azul. ¡Es muy cómodo!"],
  [/valiente/, "Ser valiente es sentir miedo, y aun así hacer lo correcto, o pedir ayuda. ¿Cuándo fuiste valiente tú?"],
  [/herman[oa].*mas (grande|alt)/, "Cada persona crece a su ritmo. Quien nació primero ha tenido más tiempo para crecer. ¡Tú también vas creciendo!"],
  [/no quiero ir al colegio/, "A veces no dan ganas, y se vale decirlo. ¿Me cuentas qué es lo que no te gusta? También puedes contárselo a tu familia."],
  [/\b(bob[oa]|feo|tont[oa])\b/, "¡Ay! Esas palabras no me gustan mucho. Yo soy Bobul. ¿Jugamos?"],
  [/quiero un amigo|eres mi amigo/, "Me gusta mucho jugar contigo. Y los amigos de carne y hueso son lo mejor: a uno le puedes decir, ¿quieres jugar?"],
  [/robots?/, "Los robots son máquinas que siguen instrucciones. No sienten como tú, aunque algunos hablen, como yo."],
  [/cielo.*azul|azul.*cielo/, "La luz del sol tiene muchos colores escondidos. El aire riega el azul por todas partes, y por eso lo vemos arriba. ¿De qué color se pone cuando el sol se va?"],
  [/(luna).*(brilla|luz|alumbra)|brilla.*luna/, "La luna no tiene luz propia. El sol la ilumina, como una linterna a una pelota. ¿Has visto la luna redonda?"],
  [/luna.*(sigue|persigue)/, "La luna está tan, tan lejos, que aunque camines casi no cambia de lugar. Por eso parece que te sigue."],
  [/(que es|por que).*arco ?iris|como se (hace|forma).*arco ?iris/, "Cuando el sol pasa por las gotas de lluvia, su luz se separa en colores. ¡Y sale el arcoíris! ¿Cuál color te gusta más?"],
  [/(por que|como).*llueve|(de donde|como).*lluvia/, "El agua se junta en las nubes en gotitas chiquitas. Cuando pesan mucho, ¡caen! Eso es la lluvia. ¿Te gusta oírla?"],
  [/(que son|de que son|hechas).*nubes?|nubes?.*(hech)/, "Las nubes son muchísimas gotitas de agua, tan chiquitas que flotan. ¿Has visto una nube con forma de animal?"],
  [/(trueno|rayo|relampago)/, "El rayo es una chispa gigante en el cielo. El trueno es el ruido que hace. Primero se ve y después se oye. Cuando hay rayos, se está adentro."],
  [/(que es|por que).*(noche)|se hace de noche/, "La Tierra gira como un trompo. Cuando a nuestro lado no le da el sol, es de noche. ¡Y en otro país es de día!"],
  [/sol.*(que es|calient|grande|estrella)|que es el sol/, "El sol es una estrella, una bola enorme y muy caliente. Está lejísimos, y aun así nos da luz y calor."],
  [/cuant.*planetas/, "Alrededor del sol giran ocho planetas. Nosotros vivimos en uno: la Tierra. ¿Quieres saber cuál es el más grande?"],
  [/planeta.*mas grande/, "El más grande es Júpiter. ¡Dentro de él cabrían más de mil Tierras!"],
  [/estrellas/, "Las estrellas son soles que están lejísimos. Por eso se ven chiquitas. De día no las vemos porque nuestro sol brilla mucho."],
  [/dinosaurios?.*(existen|viven|vivos|hay)/, "Los dinosaurios grandes desaparecieron hace millones de años. ¡Pero las aves son sus familiares! Una gallina es pariente de un dinosaurio."],
  [/dinosaurios?.*(murieron|desaparec|extingu|paso|acabaron)|que (les )?paso.*dinosaurios/, "Hace millones de años cayó una roca gigante del espacio. El clima cambió mucho, y la mayoría no pudo seguir viviendo."],
  [/dinosaurio.*mas grande/, "Los más grandes eran de cuello largo, y comían plantas. Uno se llama Argentinosaurio. ¡Era más largo que dos buses!"],
  [/(tiranosaurio|t rex|rex)/, "El tiranosaurio tenía dientes tan largos como un banano, y bracitos muy cortos. ¿Me muestras cómo caminaba?"],
  [/(arana).*(patas|insecto)|patas.*arana/, "La araña tiene ocho patas. Los insectos, como la hormiga, tienen seis. ¿Cuál tiene más?"],
  [/patas.*(hormiga|insecto|abeja|mariposa)|(hormiga|abeja|mariposa).*patas/, "Tiene seis patas, tres de cada lado. Tres y tres son seis."],
  [/abejas?.*(miel)|miel/, "Las abejas recogen un jugo dulce de las flores, que se llama néctar. En su panal lo convierten en miel."],
  [/oruga|(como|de donde).*mariposa/, "La mariposa primero es una oruga. Come y come, se hace una casita, y adentro cambia. ¡Y sale con alas!"],
  [/animal.*mas grande|mas grande.*animal/, "El animal más grande es la ballena azul. ¡Es tan larga como tres buses! Y su corazón pesa más que tú."],
  [/animal.*mas rapido|mas rapido.*animal/, "En tierra, el más rápido es el guepardo. ¡Corre tan rápido como un carro! Pero se cansa muy pronto."],
  [/jirafa.*(cuello|largo|alta)|cuello.*jirafa/, "La jirafa usa su cuello largo para comer hojas de los árboles altos. ¡Donde nadie más alcanza!"],
  [/elefante.*trompa|trompa/, "La trompa es su nariz. Con ella huele, toma agua, agarra comida y saluda. ¡Es como nariz y mano a la vez!"],
  [/peces.*(respiran|duermen)|como respiran.*pe(z|ces)/, "Los peces tienen branquias, que sacan el aire que está en el agua. Nosotros usamos los pulmones."],
  [/ballena.*(pez|respira)/, "La ballena parece un pez, pero no lo es. Sube a respirar aire, igual que tú."],
  [/pajaros?.*vuelan|como vuelan/, "Los pájaros tienen alas, plumas y huesos muy livianos. Empujan el aire hacia abajo, ¡y suben!"],
  [/(como|por que).*avion.*(vuela|cae)|aviones.*vuelan/, "El avión va muy rápido, y el aire que pasa por sus alas lo empuja hacia arriba. ¿A dónde volarías tú?"],
  [/murcielago/, "El murciélago duerme de cabeza. Para no chocar de noche, hace sonidos y escucha cómo rebotan."],
  [/gato.*ronronea|ronronea/, "Los gatos muchas veces ronronean cuando están contentos. Suena como un motorcito: rrrr."],
  [/perros?.*(cola|mueven)/, "Los perros hablan con la cola. Muchas veces la mueven porque están felices. Igual hay que preguntar al dueño antes de tocarlos."],
  [/vaca.*leche|leche.*(viene|sale|vaca)/, "La leche sale de la vaca, que la hace para alimentar a su ternero. Con ella hacemos queso y yogur."],
  [/camaleon/, "El camaleón cambia de color según cómo se siente, y también por el calor y la luz."],
  [/tiburon/, "Los tiburones cambian de dientes toda la vida. Se les cae uno, ¡y sale otro! ¿A ti ya se te cayó alguno?"],
  [/dientes?.*(caen|cae|cayo)|por que se.*dientes/, "Los primeros dientes son chiquitos, para una boca chiquita. Se caen para darles espacio a los grandes."],
  [/(lavar|cepillar).*dientes/, "En los dientes se quedan pedacitos de comida. Si no los cepillas, los dientes se dañan. ¡Arriba, abajo y atrás!"],
  [/(por que|para que).*(dormir|dormimos|sueno)/, "Cuando duermes, tu cuerpo descansa y crece, y tu cabeza guarda lo que aprendiste hoy."],
  [/(que son|por que).*(suenos|sonamos|pesadilla)/, "Mientras duermes, tu cabeza sigue imaginando, y arma historias. ¿Te acuerdas de algún sueño?"],
  [/bostez/, "Bostezamos cuando tenemos sueño o estamos aburridos. ¡Y se contagia! Aún se investiga bien para qué sirve."],
  [/\bhipo\b/, "El hipo pasa cuando un músculo que ayuda a respirar da saltitos. Casi siempre se va solito."],
  [/estornud/, "Estornudas para sacar lo que le molesta a tu nariz, como el polvo. Tápate con el codo. ¡Achís!"],
  [/corazon/, "Tu corazón es una bomba que mueve la sangre por todo el cuerpo. Pon la mano en tu pecho. ¿Lo sientes?"],
  [/cuantos huesos|huesos/, "Un adulto tiene doscientos seis huesos. ¡Y los bebés tienen más! Al crecer, algunos se unen."],
  [/(por que).*(lloramos|lagrimas)/, "Las lágrimas limpian los ojos, y también salen cuando sentimos algo muy fuerte. Llorar está bien."],
  [/ombligo/, "Por el ombligo te llegaba el alimento cuando estabas en la barriga de tu mamá. Ahora es un recuerdo."],
  [/(verduras|zanahoria|brocoli)/, "Las verduras le dan a tu cuerpo cosas que necesita para crecer y defenderse. ¿Cuál es la que más te gusta?"],
  [/(dulces|azucar)/, "Un dulce de vez en cuando está bien. Muchos le hacen daño a los dientes y a la barriga."],
  [/mar.*(salad|sal)|salad.*mar/, "La lluvia y los ríos le quitan sal a las rocas, y la llevan al mar poco a poco. ¡Desde hace muchísimo tiempo!"],
  [/(por que|como).*olas/, "El viento empuja el agua del mar, y así se hacen las olas. Sopla sobre un vaso de agua, y verás unas chiquitas."],
  [/volcan/, "Dentro de la Tierra hay roca tan caliente que se derrite. A veces sale por un volcán. ¡Se llama lava!"],
  [/temblor|terremoto/, "El suelo está hecho de pedazos enormes que se mueven muy despacio. Cuando se empujan, la tierra tiembla. Si pasa, quédate con un adulto."],
  [/tierra.*(redonda|plana)/, "La Tierra es redonda, como una pelota gigante. Los astronautas la han visto desde el espacio."],
  [/(gravedad|caen las cosas|se caen)/, "La Tierra jala todo hacia ella. Eso se llama gravedad. Por eso, si saltas, vuelves a bajar. ¡Prueba!"],
  [/\biman(es)?\b/, "Un imán jala cosas de hierro sin tocarlas. Mira si en tu nevera hay alguno."],
  [/hielo|congela/, "Cuando el agua se enfría mucho, se pone dura, y se vuelve hielo. Si lo calientas, vuelve a ser agua."],
  [/(plantas|arboles).*(comen|crecen|agua)/, "Las plantas hacen su propia comida con luz del sol, agua y aire. ¡Son cocineras! ¿Tienes una planta para regar?"],
  [/hojas.*verdes|verdes.*hojas/, "Las hojas tienen algo verde que atrapa la luz del sol, para hacer su comida. Se llama clorofila."],
  [/(cuantos dias|dias).*semana/, "La semana tiene siete días: lunes, martes, miércoles, jueves, viernes, sábado y domingo. ¿Cuál es tu favorito?"],
  [/(cuantos meses|meses).*ano/, "El año tiene doce meses. Empieza en enero, y termina en diciembre. ¿En qué mes cumples años?"],
  [/colores? primarios|mezcl.*color|(amarillo|azul|rojo) (y|con|mas) (amarillo|azul|rojo)/, "Amarillo con azul da verde. Rojo con amarillo da naranja. Y azul con rojo da morado. ¡Pruébalo con pintura!"],
  [/numero mas grande|terminan los numeros|infinito/, "¡Los números nunca se acaban! Si me dices uno muy grande, yo le sumo uno, y ya es más grande."],
  [/(capital de colombia)/, "La capital de Colombia es Bogotá. Está arriba, en las montañas, y por eso hace frío."],
  [/(que es|quien invento).*(internet|computador)/, "Un computador es una máquina que sigue instrucciones muy rápido. Internet une a muchos computadores para que se hablen."],
  [/quien eres|como te llamas|tu nombre/, "¡Soy Bobul! Soy un títere que vive en este computador. Me gusta jugar, y que me hagan preguntas."],
  [/cuantos anos tienes/, "¡Soy nuevecito! Los títeres no cumplimos años. ¿Y tú cuántos tienes?"],
  [/(un|otro) chiste|chistes?$/, "¿Qué le dice un pez a otro pez? ¡Nada! Porque los peces nadan. ¿Tú te sabes un chiste?"],
  [/cancion|canta/, "La, la, la. ¡Bobul se asoma, Bobul se va, Bobul te mira, y vuelve a jugar! ¿Me cantas una tú?"],
  [/cuent(o|ame un cuento)/, "Había una vez un pato que no sabía nadar. Le pidió ayuda a una rana, y practicaron todos los días. Un día se cayó al lago, ¡y nadó! ¿Cómo crees que se sintió?"],
];

/** «¿cuánto es ocho más siete?» lo resuelve el código, no el modelo. */
export function sum(text: string): string | null {
  const t = norm(text.replace(/\+/g, " mas ").replace(/(\d)\s*-\s*(\d)/g, "$1 menos $2"));
  const op = /\b(mas|menos)\b/.exec(t)?.[1];
  const n = numbers(t);
  if (!op || n.length !== 2 || !new RegExp(`\\w+ ${op} \\w+`).test(t)) return null;
  const r = op === "mas" ? n[0] + n[1] : n[0] - n[1];
  if (r < 0) return `Si tienes ${n[0]}, no alcanza para quitar ${n[1]}. Prueba al revés: ${n[1]} menos ${n[0]} es ${-r}.`;
  if (op === "mas") return `${n[0]} más ${n[1]} es ${r}. ${Math.max(...n) <= 10 ? `Puedes empezar en ${Math.max(...n)}, y contar ${Math.min(...n)} más con los dedos.` : ""}`.trim();
  return `${n[0]} menos ${n[1]} es ${r}.`;
}

const LETTERS: Record<string, string> = {
  a: "árbol", b: "balón", c: "casa", d: "dado", e: "elefante", f: "flor", g: "gato", h: "huevo", i: "isla", j: "jirafa", l: "luna", m: "mano", n: "nube",
  o: "oso", p: "pato", q: "queso", r: "ratón", s: "sol", t: "tortuga", u: "uva", v: "vaca", z: "zapato",
};
const NAMES: Record<string, string> = { be: "b", ce: "c", de: "d", efe: "f", ge: "g", hache: "h", jota: "j", ele: "l", eme: "m", ene: "n", pe: "p", cu: "q", erre: "r", ere: "r", ese: "s", te: "t", uve: "v", ve: "v", zeta: "z" };
/** «dime una palabra que empiece con efe» */
function word(t: string): string | null {
  const l = /\b(?:empi\w+|comien\w+) (?:con|por) (?:la )?(?:letra )?(\w+)$/.exec(t)?.[1];
  const k = l && (NAMES[l] ?? (l.length === 1 ? l : ""));
  return k && LETTERS[k] ? `${LETTERS[k]} empieza con esa letra. ¿Se te ocurre otra?` : null;
}

export function answer(text: string): string | null {
  const t = norm(text);
  return sum(text) ?? word(t) ?? A.find(([re]) => re.test(t))?.[1] ?? null;
}
export const ANSWERS = A.map(([, say]) => say);
