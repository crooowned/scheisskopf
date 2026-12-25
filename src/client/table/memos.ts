/** Sprachmemos der anderen: nacheinander abspielen, dabei spricht die Figur auf dem Namensschild. */
import type { TableView, VoiceMessage } from '../../shared/protocol.ts';
import { app, calm } from '../app.ts';
import { duck, playMemo } from '../audio.ts';
import { fromBase64, RATE } from '../memo/adpcm.ts';
import { createQueue } from '../memo/queue.ts';
import { envelope, STEP } from '../memo/speech.ts';
import { recorder } from '../memo/talk.ts';
import { C } from '../render/palette.ts';
import { size, ui } from '../render/stage.ts';
import { box } from '../render/widgets.ts';
import { settings } from '../settings.ts';
import { isEmoting } from './emotes.ts';
import { layout, relativeSeat } from './layout.ts';

interface Memo { seat: number; samples: Float32Array<ArrayBuffer>; loud: Float32Array; length: number }

/** So viele Memos warten höchstens */
const WAITING = 3;
const queue = createQueue<Memo>(WAITING, m => playMemo(m.samples, RATE));

/** Echte Sekunden: app.now bleibt bei Rucklern stehen, der Ton nicht */
const seconds = () => performance.now() / 1000;

export function showMemo({ seat, audio }: VoiceMessage): void {
  if (!settings.memos || app.view?.status !== 'game' || !app.view.seats[seat]) return;
  const samples = fromBase64(audio);
  if (samples) queue.push({ seat, samples, loud: envelope(samples), length: samples.length / RATE });
}

export function resetMemos(): void { queue.clear(); duck(1); }
document.addEventListener('visibilitychange', () => { if (document.hidden) resetMemos(); });

/** In jedem Bild. Während man selbst aufnimmt, fängt kein neues Memo an, sonst wäre es mit drauf. */
export function updateMemos(): void {
  if (!settings.memos) queue.clear();
  const recording = recorder.phase === 'opening' || recorder.phase === 'recording';
  queue.tick(seconds(), recording);
  duck(recording ? 0.15 : queue.current ? 0.4 : 1);
}

/** Lautstärke im gerade laufenden Memo, `ago` Werte zuvor */
function loudness(ago = 0): number {
  const { item, start } = queue.current!;
  return item.loud[Math.floor((seconds() - start) / STEP) - ago] ?? 0;
}

/** Wie laut ein Platz gerade spricht, 0 bis 1. null = er spricht nicht */
export const talkLevel = (seat: number) => (queue.current?.item.seat === seat ? loudness() : null);

const BARS = 9;
/** Balken um die Mitte, je Wert von 0 bis 1 einer. Auch für die eigene Aufnahme. */
export function drawBars(x: number, mid: number, levels: readonly number[], reach: number, col: string): void {
  ui.fillStyle = col;
  levels.forEach((v, i) => { const h = Math.round(v * reach); ui.fillRect(x + i * 3, mid - h, 2, 2 * h + 1); });
}

/** Sprechblase mit Balken unter dem Namensschild. Steht dort gerade die große Figur eines Emotes, rückt sie nach rechts. */
export function drawMemos(view: TableView): void {
  const seat = queue.current?.item.seat;
  if (seat === undefined || seat === view.me) return;
  const o = layout.opp[relativeSeat(seat, view.me, view.seats.length)];
  if (!o) return;
  const w = BARS * 3 + 11, h = 17, x = Math.round(Math.max(2, Math.min(size.W - w - 2, isEmoting(seat) ? o.x + 12 : o.x - 30))), y = o.y + 30;
  box(x, y, w, h, C.cream);
  ui.fillStyle = C.cream; ui.fillRect(x + 6, y - 2, 3, 3); ui.fillRect(x + 7, y - 3, 1, 1);
  const wave = Array.from({ length: BARS }, (_, i) => Math.max(0.08, loudness(BARS - 1 - i)));
  drawBars(x + 6, y + 8, wave, 6, calm ? C.brown : C.copper);
}
