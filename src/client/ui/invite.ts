import { app } from '../app.ts';
import { NAME_MAX, online, request, setName } from '../net/online.ts';
import { fit, text, textW, wrap } from '../render/font.ts';
import { C } from '../render/palette.ts';
import { portrait } from '../render/portraits.ts';
import { size, ui } from '../render/stage.ts';
import { box, button, field, panel } from '../render/widgets.ts';

/** Über den Einladungslink gekommen: Name, ein Knopf, fertig. */
export function drawInvite(): void {
  const { W, H, big, tall, tap } = size, c = big ? tap : 24, w = Math.min(tall ? 290 : 270, W - 8);
  const faces = H >= 330 ? 32 : 0, { x, y } = panel(w, 100 + faces + 3 * c), l = x + 12;
  const on = online.name.trim().length > 1 && !online.busy;
  const join = () => { if (on) request({ type: 'join', code: app.invite }); };
  text(ui, 'Du bist eingeladen!', W / 2, y + 11, { k: 2, a: 0.5, col: C.amber });
  text(ui, `Tisch ${app.invite}`, W / 2, y + 31, { a: 0.5, col: C.sand });
  if (faces) for (let i = 0; i < 7; i++) portrait(ui, Math.round(W / 2 - 12 + (i - 3) * 30), y + 44, i, 1);

  const top = y + 46 + faces;
  text(ui, 'Dein Name', l, top, { col: C.sand });
  field('name', l, top + 10, w - 24, c, { value: online.name, max: NAME_MAX, hint: 'Hier tippen', label: 'Dein Name', onInput: setName, onEnter: join });
  button(l, top + 16 + c, w - 24, c, 'Mitspielen', join, { on, main: true });
  text(ui, fit(online.busy ? 'Verbinde' : online.error || 'Kostenlos, ohne Anmeldung', w - 16), W / 2, top + 25 + 2 * c, { a: 0.5, col: online.error && !online.busy ? C.skin : C.sand });
  button(l, top + 38 + 2 * c, w - 24, c, 'Zum Menü', () => { app.screen = 'menu'; online.error = ''; }, { col: C.green });
}

let note = '', noteUntil = 0, warned = false;
const say = (s: string) => { note = s; noteUntil = performance.now() + 8000; };

/** Nach jeder Änderung am Raum: Sitzen wir schon am Tisch der Einladung, oder noch an einem anderen? */
export function checkInvite(): void {
  const { room } = online;
  if (app.screen !== 'invite' || !room) return;
  if (room.code !== app.invite) {
    // Die Einladung wartet, bis man hier fertig ist
    if (!warned) say('Du sitzt noch an einem anderen Tisch. Wenn du ihn verlässt, geht es weiter zur Einladung.');
    warned = true;
    return;
  }
  app.invite = ''; app.screen = 'online';
  if (room.me < 0) say(room.status === 'game' ? 'Die Partie läuft schon, du schaust erstmal zu.' : 'Der Tisch ist voll, du schaust erstmal zu.');
}

/** Hinweis am oberen Rand, verschwindet von allein */
export function drawNote(): void {
  if (performance.now() > noteUntil || !online.room) return;
  const lines = wrap(note, Math.min(size.W - 24, 260)), w = Math.max(...lines.map(s => textW(s))) + 16, x = Math.round((size.W - w) / 2);
  box(x, 6, w, lines.length * 10 + 9, C.blue, C.cream);
  lines.forEach((s, i) => text(ui, s, size.W / 2, 11 + i * 10, { a: 0.5 }));
}
