/** Eigene Sprachmemos: wann man sprechen darf, aufnehmen, senden. */
import { app } from '../app.ts';
import { online } from '../net/online.ts';
import { settings } from '../settings.ts';
import { encode, toBase64 } from './adpcm.ts';
import { mic, micSupported, startCapture, watchPermission } from './mic.ts';
import { createRecorder, type Problem } from './recorder.ts';

/** Sekunden zwischen zwei eigenen Memos. Der Server verlangt etwas weniger (voicePause in voice.go). */
const PAUSE = 2.5;
const HINTS: Record<Exclude<Problem, 'mic'>, string> = { short: 'Zu kurz, länger halten', silent: 'Nichts zu hören', broken: 'Aufnahme fehlgeschlagen' };

/** Kurze Rückmeldung neben dem Knopf */
let notice: { s: string; good: boolean; until: number } | null = null, ready = 0;
const tell = (s: string, good = false) => { notice = { s, good, until: app.now + (good ? 1.2 : 1.8) }; };
export const talkNotice = () => (notice && notice.until > app.now ? notice : null);

export const recorder = createRecorder({
  open: startCapture,
  send(samples) {
    if (!canTalk()) return;
    app.conn!.voice!(toBase64(encode(samples)));
    ready = app.now + PAUSE;
    tell('Gesendet', true);
  },
  problem(p) {
    if (p !== 'mic') tell(HINTS[p]);
    else if (mic.problem === 'busy') tell('Mikrofon ist belegt');
    else if (canTalk()) app.overlay = 'mic';
  },
});

/** Sprechknopf zeigen: nur wer online mitspielt, solange die Partie läuft. Zuschauer hören nur zu. */
export function talkOn(): boolean {
  const on = micSupported && settings.memos && !!app.conn?.voice && app.view?.status === 'game' && app.view.me >= 0;
  if (on) watchPermission();
  return on;
}
/** Bei offenem Fenster oder ohne Verbindung wird auch eine laufende Aufnahme verworfen */
const canTalk = () => talkOn() && !app.overlay && !online.offline;
export const talkReady = () => canTalk() && app.now >= ready && recorder.phase === 'idle';

/** In jedem Bild: Aufnahme verwerfen, sobald man nicht mehr sprechen darf */
export function guardTalk(): void { if (recorder.phase !== 'idle' && !canTalk()) recorder.cancel(); }

export function resetTalk(): void { recorder.cancel(); notice = null; ready = 0; }

// Ohne Bild läuft guardTalk nicht, deshalb hier sofort
document.addEventListener('visibilitychange', () => { if (document.hidden) recorder.cancel(); });
addEventListener('pagehide', () => recorder.cancel());
