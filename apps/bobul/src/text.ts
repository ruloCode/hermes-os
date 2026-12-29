/** Texto que llega de la voz de un niño: sin tildes, sin signos, en minúsculas. */
export function norm(s: string): string {
  return s.toLowerCase().normalize("NFD").replace(/[\u0300-\u0302\u0304-\u036f]/g, "").replace(/n\u0303/g, "ñ")
    .replace(/[^a-z0-9ñ ]+/g, " ").replace(/\s+/g, " ").trim();
}

const UNITS = "cero uno dos tres cuatro cinco seis siete ocho nueve diez once doce trece catorce quince dieciseis diecisiete dieciocho diecinueve veinte veintiuno veintidos veintitres veinticuatro veinticinco veintiseis veintisiete veintiocho veintinueve".split(" ");
const TENS: Record<string, number> = { treinta: 30, cuarenta: 40, cincuenta: 50, sesenta: 60, setenta: 70, ochenta: 80, noventa: 90, cien: 100 };

/** Números dichos o escritos, en orden. «un» y «una» no cuentan: casi siempre son artículos. */
export function numbers(text: string): number[] {
  const words = norm(text).split(" ");
  const out: number[] = [];
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (/^\d{1,3}$/.test(w)) out.push(Number(w));
    else if (UNITS.includes(w)) out.push(UNITS.indexOf(w));
    else if (w in TENS) {
      const unit = words[i + 1] === "y" ? UNITS.indexOf(words[i + 2] ?? "") : -1;
      if (unit > 0 && unit < 10) { out.push(TENS[w] + unit); i += 2; } else out.push(TENS[w]);
    }
  }
  return out;
}

export function isQuestion(text: string): boolean {
  return /[¿?]/.test(text) || /^(y |oye |bobul |pero )*(que|por que|porque|como|cuando|donde|quien|cual|cuant[oa]s?|puedo|puedes|sabes)\b/.test(norm(text));
}

/** Parecido entre dos palabras: tolera un sonido mal oído en palabras de cuatro letras o más. */
export function sounds(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.min(a.length, b.length) < 4 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0, miss = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++miss > 1) return false;
    if (a.length > b.length) i++;
    else if (b.length > a.length) j++;
    else { i++; j++; }
  }
  return miss + (a.length - i) + (b.length - j) <= 1;
}

/** Parte un texto en frases que se pueden decir por separado; une las muy cortas a la siguiente. */
export function takeSentence(buffer: string): [string, string] | null {
  const re = /[.!?…]+["»)]?(?=\s)/g;
  for (let m = re.exec(buffer); m; m = re.exec(buffer)) {
    const end = m.index + m[0].length;
    if (end >= 14) return [buffer.slice(0, end).trim(), buffer.slice(end).trimStart()];
  }
  return null;
}
