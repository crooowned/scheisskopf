/** Bausteine der Werbebilder. Nur fillRect, damit sie im Browser (invitation.ts) und in scripts/banner.ts laufen. */
import type { Mode } from '../../shared/protocol.ts';
import { art, SUITS } from './art.ts';
import { GLYPHS, glyphs, textW } from './font.ts';
import { C, shade } from './palette.ts';
import type { Ctx } from './pixels.ts';

/** Schriftzug je Spiel. split: ab diesem Buchstaben bernsteinfarben */
export const WORDMARK: Record<Mode, { lines: string[]; split: number }> = {
  scheisskopf: { lines: ['SCHEIẞ', 'KOPF'], split: 6 },
  durak: { lines: ['DURAK'], split: 3 },
  arschloch: { lines: ['ARSCH', 'LOCH'], split: 5 },
};

/** Filz mit Lichtkegel, Kartenfarben und Holzrahmen wie in render/backdrop.ts. W, H in Pixeln des Stifts, faint malt fast durchsichtig. */
export function felt(q: Ctx, faint: Ctx, W: number, H: number): void {
  q.fillStyle = '#12302e'; q.fillRect(0, 0, W, H);
  ([[1.02, '#163a35'], [0.76, '#1a453c'], [0.5, '#1f5043']] as const).forEach(([size, col]) => {
    q.fillStyle = col;
    for (let y = 0; y < H; y++) { const s = 1 - ((y - H * 0.42) / (H * 0.7 * size)) ** 2, half = Math.round(W * 0.56 * size * Math.sqrt(Math.max(0, s))); q.fillRect(Math.round(W / 2) - half, y, half * 2, 1); }
  });
  for (let j = 0, y = 12; y < H; y += 26, j++) for (let i = 0, x = j % 2 ? 8 : 24; x < W; x += 32, i++) art(faint, SUITS[(i + j) % 4]!, x, y, 1, '#ffffff');
  for (const [d, col] of [[0, '#43252a'], [1, '#43252a'], [2, C.copper]] as const) { q.fillStyle = col; q.fillRect(d, d, W - 2 * d, 1); q.fillRect(d, H - 1 - d, W - 2 * d, 1); q.fillRect(d, d, 1, H - 2 * d); q.fillRect(W - 1 - d, d, 1, H - 2 * d); }
}

/** Schriftzug mit Schräge und Tiefe, x = Mitte. k durch 6 teilbar, damit die Kanten glatt bleiben */
export function title(q: Ctx, word: string, split: number, x: number, y: number, k: number): void {
  const cells: { x: number; y: number; col: string; on: (dx: number, dy: number) => boolean }[] = [], edge = k / 6;
  const R = (a: number, b: number, w: number, h: number, col: string) => { q.fillStyle = col; q.fillRect(a, b, w, h); };
  let left = Math.round(x - textW(word, k) / 2);
  [...word].forEach((ch, i) => {
    const g = GLYPHS[ch]!, on = (a: number, b: number) => a >= 0 && a < g.w && b >= 0 && b < 7 && !!(g.rows[b]! & (16 >> (a + g.l)));
    for (let b = 0; b < 7; b++) for (let a = 0; a < g.w; a++) if (on(a, b)) cells.push({ x: left + a * k, y: y + b * k, col: i < split ? C.cream : C.amber, on: (dx, dy) => on(a + dx, b + dy) });
    left += (g.w + 1) * k;
  });
  for (const c of cells) R(c.x - 2 * edge, c.y - 2 * edge, k + 4 * edge, k + 9 * edge, C.ink);
  for (const c of cells) R(c.x - edge, c.y - edge, k + 2 * edge, k + 7 * edge, C.brown);
  for (const c of cells) R(c.x, c.y + k, k, 4 * edge, shade(c.col, -0.5));
  for (const c of cells) {
    R(c.x, c.y, k, k, c.col);
    if (!c.on(0, 1)) R(c.x, c.y + k - edge, k, edge, shade(c.col, -0.25));
    if (!c.on(1, 0)) R(c.x + k - edge, c.y, edge, k, shade(c.col, -0.15));
    if (!c.on(-1, 0)) R(c.x, c.y, edge, k, shade(c.col, 0.4));
    if (!c.on(0, -1)) R(c.x, c.y, k, edge, shade(c.col, 0.7));
  }
}

/** Schriftzug eines Spiels, bei langen Namen auf zwei Zeilen. Rückgabe: Unterkante */
export function wordmark(q: Ctx, mode: Mode, x: number, y: number, k: number): number {
  const { lines, split } = WORDMARK[mode];
  lines.forEach((word, i) => title(q, word, i ? 0 : split, x, y + i * 9 * k, k));
  return y + (lines.length * 9 - 1) * k;
}

/** Zentrierte Zeile mit Schatten */
export function line(q: Ctx, s: string, x: number, y: number, k: number, col: string): void {
  const left = Math.round(x - textW(s, k) / 2);
  glyphs(q, s, left, y + k, k, C.ink); glyphs(q, s, left + k, y + k, k, C.ink);
  glyphs(q, s, left, y, k, col);
}

/** Durchgehende Tischkante für zwei Figuren in Größe 6, y = ihre Mitte. `figures` malt sie dazwischen, danach verschwinden die Stöße. */
export function tableEdge(q: Ctx, w: number, y: number, xs: readonly number[], figures: () => void): void {
  const R = (a: number, b: number, c: number, d: number, f: string) => { q.fillStyle = f; q.fillRect(a, b, c, d); };
  const edge = (a: number, c: number) => { R(a, y + 138, c, 24, C.copper); R(a, y + 138, c, 6, shade(C.copper, 0.3)); };
  R(0, y + 132, w, 36, C.ink); edge(0, w);
  figures();
  for (const x of xs) { edge(x - 180, 6); edge(x + 174, 6); }
}

/** Knopf wie in render/widgets.ts, x = Mitte */
export function plaque(q: Ctx, s: string, x: number, y: number, w: number, h: number, k: number, col: string, ink: string = C.ink): void {
  const l = Math.round(x - w / 2), R = (a: number, b: number, c: number, d: number, f: string) => { q.fillStyle = f; q.fillRect(a, b, c, d); };
  R(l, y, w, h + 12, C.ink); R(l + 4, y + 4, w - 8, h - 8, col); R(l + 4, y + 4, w - 8, 4, shade(col, 0.35)); R(l + 4, y + h - 10, w - 8, 6, shade(col, -0.25));
  glyphs(q, s, Math.round(x - textW(s, k) / 2), y + Math.round((h - 7 * k) / 2), k, ink);
}
