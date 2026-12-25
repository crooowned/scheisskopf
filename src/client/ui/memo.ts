/** Sprachmemos: Sprechknopf, Anzeige während der Aufnahme und das Fenster vor dem ersten Mal */
import { app, calm } from '../app.ts';
import { unlockAudio } from '../audio.ts';
import { openOverlay } from '../controller.ts';
import type { Hold } from '../hold.ts';
import { MAX_LENGTH } from '../memo/adpcm.ts';
import { askMic, mic } from '../memo/mic.ts';
import { guardTalk, recorder, talkNotice, talkOn, talkReady } from '../memo/talk.ts';
import { text, textW, wrap } from '../render/font.ts';
import { C } from '../render/palette.ts';
import { size, ui } from '../render/stage.ts';
import { box, button, clearButtons, panel } from '../render/widgets.ts';
import { drawBars } from '../table/memos.ts';

const BARS = 44;
/** Finger neben dem Knopf: Loslassen verwirft */
let off = false;
let levels: number[] = [], sampled = 0;
/** Knopf aus diesem Bild, daneben steht die Anzeige */
let at = { x: 0, y: 0, h: 0 };

const talk: Hold = {
  press() {
    if (!talkReady()) return false;
    if (!mic.allowed) { openOverlay('mic'); return false; }
    unlockAudio(); // für die Pegelanzeige, bei der Taste V war das noch nicht
    off = false; levels = [];
    return recorder.start();
  },
  release: () => recorder.release(),
  cancel: () => recorder.cancel(),
  aim(o) { off = o; },
};

export function talkButton(x: number, y: number, w: number, h: number): void {
  if (!talkOn()) return;
  at = { x, y, h };
  const live = recorder.phase === 'opening' || recorder.phase === 'recording';
  button(x, y, w, h, 'Sprechen', () => {}, { on: live || talkReady(), col: live ? C.red : C.plum, icon: 'mic', tag: w >= 80 ? 'Halten' : '', hold: talk });
}

/** Anzeige links neben dem Knopf: Aufnahme mit Restzeit, danach kurz, was daraus wurde. Jedes Bild aufrufen. */
export function drawTalk(): void {
  guardTalk();
  const { phase } = recorder, note = talkNotice();
  if (!talkOn()) return;
  if (phase === 'idle') {
    if (note) sign(note.s, note.good ? C.leaf : C.wine);
    return;
  }
  if (phase === 'encoding') { sign('Wird gesendet', C.plum); return; }

  const w = BARS * 3 + 15, h = 46, x = Math.max(2, at.x - w - 6), y = Math.round(Math.max(2, Math.min(size.H - h - 4, at.y + (at.h - h) / 2)));
  const live = phase === 'recording', { left } = recorder, mid = x + w / 2;
  ui.fillStyle = 'rgba(0,0,0,.4)'; ui.fillRect(x + 2, y + 3, w, h);
  box(x, y, w, h, off ? C.wine : C.ink, off ? C.cream : live ? C.red : C.copper);
  // Roter Punkt, pulsiert
  const r = !live ? 2 : calm ? 3 : 3 + Math.round(Math.sin(app.now * 6) * 0.9);
  ui.fillStyle = live ? C.red : C.mauve; ui.fillRect(x + 10 - r, y + 10 - r + 1, 2 * r, 2 * r - 2); ui.fillRect(x + 10 - r + 1, y + 10 - r, 2 * r - 2, 2 * r);
  text(ui, live ? 'Aufnahme' : 'Moment', x + 18, y + 7, { col: C.cream });
  if (live) text(ui, `${Math.ceil(left)} s`, x + w - 8, y + 7, { a: 1, col: left < 2 ? C.amber : C.sand });

  if (live && app.now - sampled > 0.05) { sampled = app.now; levels = [...levels, recorder.level].slice(-BARS); }
  drawBars(x + 8, y + 23, [...Array<number>(BARS - levels.length).fill(0), ...levels], 6, off ? C.mauve : C.amber);
  ui.fillStyle = C.plum; ui.fillRect(x + 8, y + 32, w - 16, 1);
  if (live) { ui.fillStyle = off ? C.mauve : C.red; ui.fillRect(x + 8, y + 32, Math.round(((w - 16) * left) / MAX_LENGTH), 1); }
  text(ui, off ? 'Loslassen zum Verwerfen' : live ? 'Loslassen zum Senden' : 'Gleich sprechen', mid, y + 36, { a: 0.5, col: off ? C.cream : C.sand });
}

/** Kurzes Schild neben dem Knopf */
function sign(s: string, col: string): void {
  const w = textW(s) + 12, x = Math.max(2, at.x - w - 6), y = Math.round(at.y + (at.h - 15) / 2);
  box(x, y, w, 15, col, C.cream);
  text(ui, s, x + 6, y + 4);
}

const RULES = [
  'Knopf halten, sprechen, loslassen. Mit Tastatur: V halten.',
  'Alle am Tisch hören dich, auch Zuschauer. Höchstens 8 Sekunden.',
  'Das Mikrofon ist nur beim Halten an. Der Server speichert nichts.',
  'Mehr dazu: scheisskopf.de/datenschutz',
];
const TROUBLE = {
  denied: 'Dein Browser sperrt das Mikrofon. Erlaube es in den Einstellungen zu dieser Seite, meist über das Symbol neben der Adresse.',
  missing: 'Kein Mikrofon gefunden. Schließ eins an und versuch es nochmal.',
  busy: 'Das Mikrofon lässt sich nicht öffnen. Vielleicht benutzt es gerade ein anderes Programm.',
};
let asking = false;

async function allow(): Promise<void> {
  if (asking) return;
  asking = true;
  const ok = await askMic();
  asking = false;
  if (ok && app.overlay === 'mic') openOverlay(null);
}

/** Vor dem ersten Mal: Die Nachfrage des Browsers würde das Halten unterbrechen, deshalb kommt sie von hier */
export function drawMic(): void {
  if (!talkOn()) { openOverlay(null); return; }
  clearButtons(); // Knöpfe darunter sperren
  const { W, big, tap } = size, w = Math.min(W - 8, 290), bh = big ? Math.min(tap, 40) : 20, half = Math.floor((w - 32) / 2);
  const parts = [...(mic.problem ? [{ s: TROUBLE[mic.problem], col: C.skin }] : []), ...RULES.map(s => ({ s, col: C.cream }))].map(p => ({ ...p, lines: wrap(p.s, w - 24) }));
  const rows = parts.reduce((n, p) => n + p.lines.length, 0), h = 44 + rows * 10 + parts.length * 5 + bh, { x, y } = panel(w, h);
  text(ui, 'Sprachmemos', W / 2, y + 10, { k: 2, a: 0.5, col: C.amber });
  let yy = y + 33;
  for (const { lines, col } of parts) { for (const l of lines) { text(ui, l, x + 12, yy, { col }); yy += 10; } yy += 5; }
  const by = y + h - bh - 9;
  button(x + 12, by, half, bh, 'Zurück', () => openOverlay(null), { col: C.green, small: true });
  button(x + w - 12 - half, by, half, bh, asking ? 'Moment' : mic.problem ? 'Nochmal' : 'Mikrofon erlauben', () => void allow(), { on: !asking, main: true, small: true });
}
