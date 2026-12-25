/** Einladung als Bild, 1080x1350: passt in den Chat und in den WhatsApp-Status. Entsteht ganz im Browser. */
import type { Mode } from '../../shared/protocol.ts';
import { drawCard, type FaceStyle } from './cardArt.ts';
import { drawFigure, FIGURE } from './figure.ts';
import { textW } from './font.ts';
import { C } from './palette.ts';
import type { Ctx } from './pixels.ts';
import { felt, line, plaque, tableEdge, wordmark } from './poster.ts';

export const INVITATION = { w: 1080, h: 1350 };
export interface Invitation { mode: Mode; host: string; seats: string; /** Ohne https:// */ link: string }

const CARDS: Record<Mode, [r: number, s: number, style: FaceStyle][]> = {
  scheisskopf: [[2, 1, 'special'], [15, 0, 'special'], [10, 0, 'special']],
  durak: [[12, 2, 'plain'], [14, 1, 'trump'], [6, 0, 'plain']],
  arschloch: [[3, 3, 'plain'], [2, 0, 'plain'], [13, 2, 'plain']],
};
const FIGURES: Record<Mode, [number, number]> = { scheisskopf: [0, 1], durak: [2, 4], arschloch: [6, 5] };

/** Größte Schrift bis `most`, mit der s in die Breite w passt */
const largest = (s: string, w: number, most: number) => Math.max(1, Math.min(most, Math.floor(w / textW(s))));

/** Kleines Bild pixelgenau vergrößert, x, y = Mitte */
function sprite(q: Ctx, w: number, h: number, draw: (q: Ctx) => void, x: number, y: number, k: number, rz = 0): void {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d')!);
  q.save();
  q.imageSmoothingEnabled = false;
  q.translate(x, y); q.rotate(rz); q.scale(k, k);
  q.drawImage(c, -w / 2, -h / 2);
  q.restore();
}

export function drawInvitation(q: Ctx, { mode, host, seats, link }: Invitation): void {
  const { w, h } = INVITATION, mid = w / 2;
  const R = (x: number, y: number, a: number, b: number, col: string) => { q.fillStyle = col; q.fillRect(x, y, a, b); };
  const pen = { fillStyle: '', fillRect(x: number, y: number, a: number, b: number) { q.globalAlpha = 0.045; R(x, y, a, b, pen.fillStyle); q.globalAlpha = 1; } }, faint = pen as unknown as Ctx;
  q.save(); q.scale(3, 3); felt(q, faint, w / 3, h / 3); q.restore();

  line(q, host, mid, 50, largest(host, 940, 12), C.amber);
  line(q, 'lädt dich ein', mid, 152, 7, C.cream);
  const one = mode === 'durak';
  wordmark(q, mode, mid, one ? 290 : 246, 30);
  CARDS[mode].forEach(([r, s, style], i) => { const off = i - 1; sprite(q, 48, 64, p => drawCard(p, { id: 0, r, s }, style, null), mid + off * (one ? 150 : 122), (one ? 744 : 878) + off * off * 12, one ? 5 : 3.5, off * 0.13); });

  // Zwei am Tisch, davor das Schild mit dem Link
  const [left, right] = FIGURES[mode], y = 880, xs = [200, w - 212] as const;
  tableEdge(q, w, y, xs, () => {
    sprite(q, FIGURE.w, FIGURE.h, p => drawFigure(p, left, mode === 'arschloch' ? 'auslachen' : 'prost', 0.8), xs[0], y, 6);
    sprite(q, FIGURE.w, FIGURE.h, p => drawFigure(p, right, 'wuetend', 1.15), xs[1], y, 6);
  });

  plaque(q, link, mid, 1076, 1000, 112, largest(link, 950, 9), C.amber);
  line(q, seats, mid, 1222, 6, C.cream);
  line(q, 'Kostenlos, ohne Anmeldung', mid, 1282, 5, C.sand);
}

export function invitation(i: Invitation): Promise<File | null> {
  const c = document.createElement('canvas');
  c.width = INVITATION.w; c.height = INVITATION.h;
  drawInvitation(c.getContext('2d')!, i);
  return new Promise(done => c.toBlob(b => done(b && new File([b], 'einladung.png', { type: 'image/png' })), 'image/png'));
}
