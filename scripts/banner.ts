/**
 * Malt die Werbebilder aus den Figuren, Karten und der Schrift des Spiels: bun run banner
 *   src/client/static/vorschau.png   Vorschau beim Teilen eines Links, 1200x630 (og:image)
 *   src/client/static/einladung-*.png  dasselbe für den Einladungslink, eins je Spiel
 *   docs/banner.png                  Kopf der README
 *   docs/karten.png                  Sonderkarten für die README
 *   docs/spielen.png                 Knopf zum Spiel für die README
 */
import { drawCard, type FaceStyle } from '../src/client/render/cardArt.ts';
import { drawFigure, FIGURE } from '../src/client/render/figure.ts';
import { glyphs, textW } from '../src/client/render/font.ts';
import { C, shade } from '../src/client/render/palette.ts';
import type { Ctx } from '../src/client/render/pixels.ts';
import { felt as drawFelt, line as drawLine, plaque, tableEdge, title as drawTitle, wordmark } from '../src/client/render/poster.ts';
import type { Emote, Mode } from '../src/shared/protocol.ts';
import { MODES } from '../src/shared/modes.ts';
import { encode } from './png.ts';

type Draw = (q: Ctx) => void;
interface Place { x: number; y: number; /** Bildpunkte je Spielpixel */ k: number; /** Drehung um die Mitte */ rz?: number }

class Picture {
  readonly raw: Buffer;
  constructor(readonly w: number, readonly h: number) { this.raw = Buffer.alloc(w * h * 4); }

  /** Rechteck in Bildpunkten, alpha mischt mit dem, was schon da ist */
  rect(x: number, y: number, w: number, h: number, col: string, alpha = 1): void {
    const rgb = [1, 3, 5].map(i => parseInt(col.slice(i, i + 2), 16));
    for (let b = Math.max(0, y); b < Math.min(this.h, y + h); b++) for (let a = Math.max(0, x); a < Math.min(this.w, x + w); a++) {
      const at = (b * this.w + a) * 4;
      rgb.forEach((v, i) => { this.raw[at + i] = Math.round(this.raw[at + i]! * (1 - alpha) + v * alpha); });
      this.raw[at + 3] = Math.max(this.raw[at + 3]!, Math.round(alpha * 255));
    }
  }

  /** Stift für die Zeichenfunktionen des Spiels. Kann nur fillRect mit #rrggbb. */
  pen(x: number, y: number, k: number, alpha = 1): Ctx {
    const pen = { fillStyle: '', clearRect() {}, fillRect: (a: number, b: number, w: number, h: number) => this.rect(x + a * k, y + b * k, w * k, h * k, pen.fillStyle, alpha) };
    return pen as unknown as Ctx;
  }

  /** Bild der Größe w x h mit der Mitte bei x, y, auf Wunsch gedreht und mit hartem Schatten */
  sprite(w: number, h: number, draw: Draw, { x, y, k, rz = 0 }: Place, shadow = 0): void {
    const src = new Picture(w, h), cos = Math.cos(rz), sin = Math.sin(rz), r = Math.ceil(Math.hypot(w, h) * k / 2);
    draw(src.pen(0, 0, 1));
    for (const [off, alpha] of shadow ? [[shadow, 0.35], [0, 1]] as const : [[0, 1]] as const) for (let b = -r; b < r; b++) for (let a = -r; a < r; a++) {
      const u = Math.floor((a * cos + b * sin) / k + w / 2), v = Math.floor((b * cos - a * sin) / k + h / 2), at = (v * w + u) * 4;
      if (u < 0 || v < 0 || u >= w || v >= h || !src.raw[at + 3]) continue;
      this.rect(x + a + off, y + b + off, 1, 1, off ? C.ink : `#${src.raw.toString('hex', at, at + 3)}`, alpha);
    }
  }

  save(path: string): Promise<number> { return Bun.write(path, encode(this.w, this.h, this.raw)); }
}

const felt = (p: Picture, k: number) => drawFelt(p.pen(0, 0, k), p.pen(0, 0, k, 0.045), Math.ceil(p.w / k), Math.ceil(p.h / k));
const title = (p: Picture, x: number, y: number, k: number) => drawTitle(p.pen(0, 0, 1), 'SCHEIẞKOPF', 6, x, y, k);
const line = (p: Picture, s: string, x: number, y: number, k: number, col: string) => drawLine(p.pen(0, 0, 1), s, x, y, k, col);

const figure = (p: Picture, avatar: number, emote: Emote, t: number, x: number, y: number, k: number) => p.sprite(FIGURE.w, FIGURE.h, q => drawFigure(q, avatar, emote, t), { x, y, k });
const card = (p: Picture, r: number, s: number, at: Place, style: FaceStyle = 'special') => p.sprite(48, 64, q => drawCard(q, { id: 0, r, s }, style, null), at, at.k * 2);

const SLOGAN = 'Einer verliert immer.', CHEERS = 0.8, RAGE = 1.15;

{ // Vorschau: wenige große Formen, sie wird im Chat nur daumengroß angezeigt
  const p = new Picture(1200, 630);
  felt(p, 3);
  title(p, 600, 54, 18);
  line(p, SLOGAN, 600, 218, 6, C.cream);
  ([[2, 1], [8, 3], [7, 2], [10, 0], [15, 0]] as const).forEach(([r, s], i) => { const off = i - 2; card(p, r, s, { x: 600 + off * 92, y: 446 + off * off * 7, k: 4, rz: off * 0.12 }); });
  figure(p, 0, 'prost', CHEERS, 188, 462, 5);
  figure(p, 1, 'wuetend', RAGE, 1012, 462, 5);
  await p.save('src/client/static/vorschau.png');
}

/** Einladung: zwei Figuren und drei Karten je Spiel */
const INVITE: Record<Mode, { left: [number, Emote, number]; right: [number, Emote, number]; cards: [number, number, FaceStyle][] }> = {
  scheisskopf: { left: [0, 'prost', CHEERS], right: [1, 'wuetend', RAGE], cards: [[2, 1, 'special'], [15, 0, 'special'], [10, 0, 'special']] },
  durak: { left: [2, 'prost', CHEERS], right: [4, 'wuetend', RAGE], cards: [[12, 2, 'plain'], [14, 1, 'trump'], [6, 0, 'plain']] },
  arschloch: { left: [6, 'auslachen', 0.8], right: [5, 'wuetend', RAGE], cards: [[3, 3, 'plain'], [2, 0, 'plain'], [13, 2, 'plain']] },
};

for (const mode of MODES) { // WhatsApp zeigt manchmal nur das mittlere Quadrat: Alles Wichtige steht zwischen x = 300 und 900
  const p = new Picture(1200, 630), { left, right, cards } = INVITE[mode], q = p.pen(0, 0, 1), one = mode === 'durak';
  felt(p, 3);
  tableEdge(q, 1200, 380, [176, 1010], () => { figure(p, ...left, 176, 380, 6); figure(p, ...right, 1010, 380, 6); });
  line(p, 'Du bist eingeladen!', 600, 38, 5, C.sand);
  const under = wordmark(q, mode, 600, one ? 110 : 94, 18);
  cards.forEach(([r, s, style], i) => { const off = i - 1; card(p, r, s, { x: 600 + off * 150, y: under + (one ? 144 : 86) + off * off * 10, k: one ? 4 : 3, rz: off * 0.14 }, style); });
  plaque(q, 'Komm an den Tisch!', 600, 522, 596, 76, 6, C.amber);
  await p.save(`src/client/static/einladung-${mode}.png`);
}

{ // README: der ganze Stammtisch, einer hat verloren
  const p = new Picture(1280, 480);
  felt(p, 3);
  title(p, 640, 48, 18);
  line(p, SLOGAN, 640, 210, 5, C.cream);
  [0, 3, 2, 4, 6, 1, 5].forEach((avatar, i) => figure(p, avatar, avatar === 4 ? 'wuetend' : 'prost', avatar === 4 ? RAGE : CHEERS + (i % 3) * 0.06, 640 + (i - 3) * 174, 366, 3));
  await p.save('docs/banner.png');
}

{ // Sonderkarten auf durchsichtigem Grund, passt zu hellem und dunklem GitHub
  const p = new Picture(1280, 292);
  ([[2, 1], [3, 3], [7, 2], [8, 3], [10, 0], [15, 0]] as const).forEach(([r, s], i) => p.sprite(48, 64, q => drawCard(q, { id: 0, r, s }, 'special', null), { x: 640 + (i - 2.5) * 208, y: 146, k: 4, rz: i % 2 ? 0.05 : -0.05 }));
  await p.save('docs/karten.png');
}

{ // Knopf wie im Spiel (render/widgets.ts)
  const p = new Picture(420, 92);
  p.rect(0, 0, 420, 92, C.ink); p.rect(4, 4, 412, 72, C.amber); p.rect(4, 4, 412, 4, shade(C.amber, 0.35)); p.rect(4, 72, 412, 4, shade(C.amber, -0.3));
  const label = 'Jetzt spielen';
  glyphs(p.pen(Math.round(210 - textW(label, 5) / 2), 23, 1), label, 0, 0, 5, C.ink);
  await p.save('docs/spielen.png');
}
