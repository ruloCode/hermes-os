/** La cara de Bobul: pelo quieto en una capa y, encima, boca, ojos y cejas que cambian cada cuadro. */
import type { Mouth } from "./labios.ts";

export type Mood = "idle" | "listen" | "think" | "talk" | "happy" | "care" | "look";
const REST: Mouth = { open: 0, wide: 0.55, round: 0, closed: 0, tongue: 0, stress: 0 };
const FUR = `<defs><filter id="fur" filterUnits="userSpaceOnUse" x="-80" y="-20" width="920" height="1100"><feTurbulence type="fractalNoise" baseFrequency=".09" numOctaves="2" seed="4"/><feDisplacementMap in="SourceGraphic" scale="26"/></filter></defs>`;
const svg = (cls: string, inner: string) => `<svg class="${cls}" viewBox="0 0 760 700" aria-hidden="true">${inner}</svg>`;
const EYE = (i: number, x: number) => `<g transform="translate(${x} 190)"><clipPath id="eye${i}"><circle r="67"/></clipPath><circle r="66" fill="#fff"/><g clip-path="url(#eye${i})"><g class="pupil"><circle r="30" fill="#1B2452"/><circle cx="10" cy="-11" r="8.5" fill="#fff"/></g><path class="lid" fill="#128F7A"/><path class="cheek" fill="#17A78F"/></g></g>`;

const HTML = `
<div class="b-arm b-left">${svg("", `${FUR}<path filter="url(#fur)" d="M215 1000Q45 700 55 330" fill="none" stroke="#0F8F7B" stroke-width="54" stroke-linecap="round"/>`)}</div>
<div class="b-arm b-right">${svg("", `<path filter="url(#fur)" d="M545 1000Q715 700 705 330" fill="none" stroke="#0F8F7B" stroke-width="54" stroke-linecap="round"/>`)}</div>
<div class="b-body">${svg("", `<path filter="url(#fur)" d="M250 760Q240 480 380 470Q520 480 510 760Z" fill="#0F8F7B"/>`)}</div>
<div class="b-body b-ruana">${svg("", `<path d="M262 520Q380 580 498 520L690 760H70Z" fill="#B3262E"/><path d="M238 550Q380 616 522 550L546 580Q380 650 214 580Z" fill="#F6E7C8"/><path d="M196 602Q380 680 564 602L588 632Q380 716 172 632Z" fill="#1F7A54"/><path d="M262 520Q380 580 498 520" fill="none" stroke="#7E1620" stroke-width="12" stroke-linecap="round"/>`)}</div>
<div class="b-head">
${svg("", `<g filter="url(#fur)"><path d="M380 70C560 70 620 200 610 330C600 470 510 540 380 540C250 540 160 470 150 330C140 200 200 70 380 70Z" fill="#17A78F"/><path d="M330 85Q340 10 375 60Q400 0 415 62Q460 20 440 95Z" fill="#D93A2B"/></g>`)}
${svg("b-features", `<path class="lip" fill="none" stroke="#0E8471" stroke-width="30" stroke-linejoin="round"/><clipPath id="mouth"><path class="hole"/></clipPath><path class="hole" fill="#5E1230" stroke="#5E1230" stroke-width="13" stroke-linejoin="round"/><g clip-path="url(#mouth)"><ellipse class="tongue" fill="#F27C8D"/></g>
<ellipse cx="380" cy="272" rx="44" ry="32" fill="#D93A2B"/><ellipse cx="367" cy="261" rx="12" ry="7" fill="#fff" opacity=".35"/>
${EYE(0, 305)}${EYE(1, 455)}<path class="brow" fill="none" stroke="#0B6B5C" stroke-width="17" stroke-linecap="round"/><path class="brow" fill="none" stroke="#0B6B5C" stroke-width="17" stroke-linecap="round"/>`)}
${svg("b-hat", `<path d="M222 96Q250 -60 420 -70Q560 -60 610 60Q560 20 510 30Q540 60 540 96Z" fill="#D92B2B"/><path d="M510 30Q540 60 540 96L500 96Q500 60 470 40Z" fill="#A81D22"/><path d="M196 104Q380 40 564 104" fill="none" stroke="#fff" stroke-width="50" stroke-linecap="round"/><circle cx="616" cy="76" r="36" fill="#fff"/>`)}
</div>`;

/** Un resorte por valor: nada se mueve a saltos, ni al interrumpir. */
class Spring {
  value: number;
  speed = 0;
  constructor(value = 0) { this.value = value; }
  to(target: number, dt: number, k: number): number {
    const damp = 2 * Math.sqrt(k) * 0.8;
    this.speed += (k * (target - this.value) - damp * this.speed) * dt;
    this.value += this.speed * dt;
    return this.value;
  }
}
type Pose = { tilt: number; lift: number; lid: number; cheek: number; brow: number; eye: number; gx: number; gy: number; arms: number; smile: number };
const POSES: Record<Mood, Pose> = {
  idle: { tilt: 0, lift: 0, lid: 0.02, cheek: 0, brow: 0, eye: 1.05, gx: 0, gy: 0.1, arms: 0, smile: 1.5 },
  listen: { tilt: 7, lift: 6, lid: 0, cheek: 0, brow: 0.7, eye: 1.13, gx: 0, gy: 0.1, arms: 0, smile: 1.4 },
  think: { tilt: -5, lift: 4, lid: 0.16, cheek: 0.05, brow: 0.45, eye: 1, gx: 0.55, gy: -0.75, arms: 0, smile: 0.2 },
  talk: { tilt: 0, lift: 0, lid: 0.06, cheek: 0, brow: 0.2, eye: 1, gx: 0, gy: 0.1, arms: 0, smile: 0.6 },
  happy: { tilt: 0, lift: 6, lid: 0, cheek: 0.2, brow: 0.8, eye: 1, gx: 0, gy: 0, arms: 1, smile: 1.2 },
  care: { tilt: 4, lift: -4, lid: 0.2, cheek: 0, brow: -0.6, eye: 1, gx: 0, gy: 0.15, arms: 0, smile: 0 },
  look: { tilt: 4, lift: 0, lid: 0.08, cheek: 0, brow: 0.3, eye: 1, gx: 0.6, gy: 0.7, arms: 0, smile: 1.4 },
};

export function mouthPath(m: Mouth, smile: number): { hole: string; width: number; low: number; open: number } {
  const open = Math.max(0, m.open * (1 - m.closed));
  const w = Math.max(30, 76 + m.wide * 70 - m.round * 46 - m.closed * 10);
  const up = open * (22 + 44 * m.round);
  const down = open * (132 - 22 * m.round);
  const y = 372 - open * 14;
  const corner = y - smile * 15 * (1 - m.round);
  const c = w * (0.5 + 0.3 * m.round);
  const curve = 13 * smile * (1 - m.round);
  return {
    hole: `M${380 - w} ${corner}C${380 - c} ${y - up * 1.33 + curve} ${380 + c} ${y - up * 1.33 + curve} ${380 + w} ${corner}C${380 + w * 0.92} ${y + down * 1.33 + curve} ${380 - w * 0.92} ${y + down * 1.33 + curve} ${380 - w} ${corner}Z`,
    width: w, low: y + down, open,
  };
}

export class Face {
  mood: Mood = "idle";
  /** Boca del instante, o null si está callado. */
  mouth: () => Mouth | null = () => null;
  /** Qué tan fuerte habla el niño, 0-1. */
  level = 0;
  pointer: { x: number; y: number } | null = null;
  current: Mouth = { ...REST };
  private root: HTMLElement;
  private springs: Record<string, Spring> = {};
  private last = 0;
  private blinkAt = 1500;
  private blink = 0;
  private wander = { x: 0, y: 0, until: 0 };

  constructor(root: HTMLElement) {
    this.root = root;
    root.innerHTML = HTML;
    requestAnimationFrame((t) => this.frame(t));
  }
  private $(q: string) { return this.root.querySelector(q) as SVGElement & HTMLElement; }
  private spring(name: string, target: number, dt: number, k = 90) { return (this.springs[name] ??= new Spring(target)).to(target, dt, k); }

  private frame(now: number) {
    requestAnimationFrame((t) => this.frame(t));
    const dt = Math.min(0.033, (now - this.last) / 1000);
    this.last = now;
    if (!this.root.offsetParent || dt <= 0) return;
    const speech = this.mouth();
    const p = POSES[this.mood];
    const s = now / 1000;

    // Al hablar la boca es exacta; al callar, se cierra suave.
    if (speech) this.current = speech;
    else for (const k of Object.keys(REST) as (keyof Mouth)[]) this.current[k] += (REST[k] - this.current[k]) * Math.min(1, dt * 14);
    const m = this.current;
    const smile = this.spring("smile", p.smile, dt);
    const happyOpen = this.mood === "happy" && !speech ? 0.55 : 0;
    const shape = mouthPath({ ...m, open: Math.max(m.open, this.spring("grin", happyOpen, dt)) }, smile);
    this.root.querySelectorAll(".hole").forEach((e) => e.setAttribute("d", shape.hole));
    this.$(".lip").setAttribute("d", shape.hole);
    this.$(".lip").style.opacity = String(Math.min(1, m.round + m.closed * 0.8));
    const tongue = this.$(".tongue");
    tongue.setAttribute("cx", "380");
    tongue.setAttribute("cy", String(shape.low + 14 - m.tongue * shape.open * 62));
    tongue.setAttribute("rx", String(shape.width * 0.62));
    tongue.setAttribute("ry", String(18 + shape.open * 34));

    // Cabeza: respira, asiente con los acentos, y la mandíbula la estira un poco.
    const nod = this.spring("nod", m.stress * (speech ? 1 : 0), dt, 160);
    const lift = this.spring("lift", p.lift, dt) + Math.sin(s * 1.7) * 3 + nod * 9 + (this.mood === "happy" ? Math.abs(Math.sin(s * 7)) * 12 : 0);
    const tilt = this.spring("tilt", p.tilt, dt, 50) + Math.sin(s * 0.8) * 1.1 + (speech ? Math.sin(s * 2.3) * 1.6 : 0);
    const stretch = 1 + shape.open * 0.035 + (this.mood === "listen" ? this.level * 0.03 : 0);
    this.$(".b-head").style.transform = `translateY(${-lift / 7}%) rotate(${tilt}deg) scale(${2 - stretch > 0.98 ? 1 : 0.995}, ${stretch})`;
    this.root.querySelectorAll<HTMLElement>(".b-body").forEach((e) => { e.style.transform = `scaleY(${1 + Math.sin(s * 1.7) * 0.008})`; });
    const arms = this.spring("arms", p.arms, dt, 70);
    const wave = this.mood === "happy" ? Math.sin(s * 11) * 7 : 0;
    this.$(".b-left").style.transform = `translateY(${(1 - arms) * 62}%) rotate(${wave}deg)`;
    this.$(".b-right").style.transform = `translateY(${(1 - arms) * 62}%) rotate(${-wave}deg)`;

    // Ojos
    if (now > this.wander.until) this.wander = { x: (Math.random() - 0.5) * 0.5, y: (Math.random() - 0.5) * 0.3, until: now + 900 + Math.random() * 2200 };
    let gx = p.gx + this.wander.x * 0.5, gy = p.gy + this.wander.y * 0.5;
    if (this.mood === "idle" && this.pointer) {
      const r = this.root.getBoundingClientRect();
      gx = Math.max(-1, Math.min(1, (this.pointer.x - r.left - r.width / 2) / (r.width * 0.7)));
      gy = Math.max(-1, Math.min(1, (this.pointer.y - r.top - r.height * 0.3) / (r.height * 0.7)));
    }
    gx = this.spring("gx", gx, dt, 260); gy = this.spring("gy", gy, dt, 260);
    if (now > this.blinkAt) { this.blink = 1; this.blinkAt = now + 1800 + Math.random() * 3800; }
    this.blink = Math.max(0, this.blink - dt * 6.5);
    const lid = Math.max(this.spring("lid", p.lid, dt, 200), Math.sin(this.blink * Math.PI));
    const cheek = this.spring("cheek", p.cheek, dt, 160);
    const eye = this.spring("eye", p.eye, dt, 140);
    const brow = this.spring("brow", p.brow, dt, 140) + nod * 0.5;
    this.root.querySelectorAll<SVGElement>(".pupil").forEach((e, i) => e.setAttribute("transform", `translate(${gx * 28 + (i ? -7 : 7)} ${gy * 26}) scale(${eye})`));
    this.root.querySelectorAll(".lid").forEach((e) => e.setAttribute("d", `M-80 -80H80V${-68 + lid * 138}Q0 ${-68 + lid * 138 + 16} -80 ${-68 + lid * 138}Z`));
    this.root.querySelectorAll(".cheek").forEach((e) => e.setAttribute("d", `M-80 90H80V${70 - cheek * 100}Q0 ${70 - cheek * 175} -80 ${70 - cheek * 100}Z`));
    this.root.querySelectorAll(".brow").forEach((e, i) => {
      const x = i ? 455 : 305, side = i ? 1 : -1, y = 108 - brow * 16;
      const inner = brow < 0 ? brow * 20 : 0; // preocupado: el lado de adentro sube
      e.setAttribute("d", `M${x - side * 38} ${y + inner}Q${x} ${y - 20} ${x + side * 42} ${y + 8}`);
    });
  }
}
