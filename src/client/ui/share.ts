import type { RoomInfo } from '../../shared/protocol.ts';
import { openOverlay } from '../controller.ts';
import { freeSeats, inviteUrl, SHARE_TEXT, shareTitle, shortUrl } from '../net/invite.ts';
import { online } from '../net/online.ts';
import { text, textW } from '../render/font.ts';
import { invitation } from '../render/invitation.ts';
import { C } from '../render/palette.ts';
import { size, ui } from '../render/stage.ts';
import { box, button, clearButtons, panel } from '../render/widgets.ts';

/** Kurze Rückmeldung im Fenster */
let note = '', noteUntil = 0;
const say = (s: string) => { note = s; noteUntil = performance.now() + 2500; };

/** Kann das Gerät Bilder teilen? Am Rechner meist nicht. */
const pictures = (() => {
  try { return !!navigator.canShare?.({ files: [new File([''], 'x.png', { type: 'image/png' })] }); } catch { return false; }
})();
/** Das Bild liegt schon bereit, wenn man tippt: Nach einem await gilt der Tipp dem Browser nicht mehr als Erlaubnis. */
let picture: { key: string; file: File | null } = { key: '', file: null };

function prepare(room: RoomInfo, url: string): void {
  const i = { mode: room.mode, host: room.seats[room.host]?.name ?? '', seats: freeSeats(room), link: shortUrl(url) }, key = JSON.stringify(i);
  if (!pictures || picture.key === key) return;
  const next: typeof picture = picture = { key, file: null };
  void invitation(i).then(file => { next.file = file; });
}

function share(data: ShareData): void {
  // Abbrechen ist kein Fehler
  navigator.share(data).catch((e: unknown) => { if ((e as Error).name !== 'AbortError') say('Teilen ging nicht'); });
}

function copy(s: string): void {
  const done = (ok: boolean) => say(ok ? 'Kopiert!' : 'Kopieren ging nicht');
  // navigator.clipboard gibt es nur mit https und auf localhost
  if (navigator.clipboard) navigator.clipboard.writeText(s).then(() => done(true), () => done(copyOld(s))); else done(copyOld(s));
}

function copyOld(s: string): boolean {
  const el = document.createElement('input');
  el.value = s; el.readOnly = true;
  document.body.appendChild(el);
  el.select(); el.setSelectionRange(0, s.length);
  try { return document.execCommand('copy'); } catch { return false; } finally { el.remove(); }
}

/** Knopf in der Lobby */
export const shareButton = (x: number, y: number, w: number, h: number, small = false) => button(x, y, w, h, 'Teilen', () => { note = ''; openOverlay('share'); }, { col: C.leaf, small });

/** Fenster mit Link, Teilen, Kopieren und Bild */
export function drawShare(): void {
  const { room } = online;
  if (room?.status !== 'lobby') { openOverlay(null); return; }
  clearButtons(); // Knöpfe darunter sperren
  const { W, big, tall, tap } = size, url = inviteUrl(location.origin, room.code), short = shortUrl(url), msg = SHARE_TEXT[room.mode];
  prepare(room, url);
  const said = performance.now() < noteUntil ? note : '', copied = said === 'Kopiert!', native = 'share' in navigator;
  type Entry = [label: string, fn: () => void, options: Parameters<typeof button>[6]];
  const copyIt: Entry = [copied ? 'Kopiert!' : 'Link kopieren', () => copy(url), { col: copied ? C.leaf : native ? C.blue : C.amber, main: !native, release: 'copy' }];
  const entries: Entry[] = native ? [['Link teilen', () => share({ title: shareTitle(room.mode), text: msg, url }), { main: true, release: 'share' }], copyIt] : [copyIt];
  if (pictures) entries.push(['Als Bild teilen', () => { if (picture.file) share({ files: [picture.file], text: `${msg} ${url}` }); }, { on: !!picture.file, col: C.teal, release: 'picture' }]);
  entries.push(['Schließen', () => openOverlay(null), { col: C.plum }]);

  // Im Hochformat untereinander, sonst in zwei Spalten
  const bh = big ? tap : 22, cols = tall ? 1 : 2, w = Math.min(W - 8, 290), gap = 6, bw = Math.floor((w - 24 - (cols - 1) * gap) / cols), rows = Math.ceil(entries.length / cols);
  const { x, y } = panel(w, 82 + rows * (bh + gap));
  text(ui, 'Freunde einladen', W / 2, y + 11, { k: 2, a: 0.5, col: C.amber });
  text(ui, said && !copied ? said : 'Wer den Link antippt, sitzt mit am Tisch', W / 2, y + 32, { a: 0.5, col: said && !copied ? C.skin : C.sand });
  box(x + 12, y + 45, w - 24, 24, C.ink, C.copper);
  const k = textW(short, 2) <= w - 32 ? 2 : 1;
  text(ui, short, W / 2, y + 45 + Math.round((24 - 7 * k) / 2), { k, a: 0.5 });
  entries.forEach(([label, fn, options], i) => {
    const last = i === entries.length - 1 && cols === 2 && i % 2 === 0; // allein in der Zeile
    button(x + 12 + (i % cols) * (bw + gap), y + 77 + Math.floor(i / cols) * (bh + gap), last ? w - 24 : bw, bh, label, fn, { ...options, small: cols === 2 });
  });
}
