/**
 * Ablauf einer Aufnahme: drücken, sprechen, loslassen. Alles dazwischen kann schiefgehen oder zu spät kommen.
 * Was auch passiert, jede geöffnete Aufnahme wird beendet oder abgebrochen, und damit ist das Mikrofon aus.
 */
import { MAX_LENGTH } from './adpcm.ts';
import { trim, type Unusable } from './speech.ts';

/** Laufende Aufnahme. finish und cancel schalten das Mikrofon sofort aus. */
export interface Capture {
  /** Lautstärke gerade, 0 bis 1 */
  level(): number;
  finish(): Promise<Float32Array>;
  cancel(): void;
}

export type Problem = Unusable | /** Kein Zugriff aufs Mikrofon */ 'mic' | /** Aufnahme nicht lesbar */ 'broken';

interface Take { phase: 'opening' | 'recording' | 'encoding'; capture: Capture | null; start: number; timer?: ReturnType<typeof setTimeout> }

export interface RecorderOptions {
  open(): Promise<Capture>;
  send(samples: Float32Array): void;
  problem(p: Problem): void;
  /** Sekunden, nach denen von allein gesendet wird */
  max?: number;
}

export function createRecorder({ open, send, problem, max = MAX_LENGTH }: RecorderOptions) {
  /** Höchstens eine Aufnahme. Wer nach einem await nicht mehr `take` ist, wurde verworfen. */
  let take: Take | null = null;

  const fail = (t: Take, p: Problem) => { if (take === t) { take = null; problem(p); } };

  function release(): void {
    const t = take;
    if (!t || t.phase === 'encoding') return;
    clearTimeout(t.timer);
    if (!t.capture) { fail(t, 'short'); return; } // Mikrofon noch gar nicht an, start() räumt auf
    t.phase = 'encoding';
    t.capture.finish().then(samples => {
      if (take !== t) return;
      const speech = trim(samples);
      if (typeof speech === 'string') { fail(t, speech); return; }
      take = null;
      send(speech);
    }).catch(() => fail(t, 'broken'));
  }

  return {
    get phase() { return take?.phase ?? 'idle'; },
    get level() { return take?.phase === 'recording' ? take.capture!.level() : 0; },
    /** Sekunden bis zum automatischen Senden */
    get left() { return take?.phase === 'recording' ? Math.max(0, max - (performance.now() - take.start) / 1000) : max; },
    /** false = es läuft noch etwas */
    start(): boolean {
      if (take) return false;
      const t: Take = take = { phase: 'opening', capture: null, start: 0 };
      open().then(capture => {
        if (take !== t) { capture.cancel(); return; }
        Object.assign(t, { capture, phase: 'recording', start: performance.now(), timer: setTimeout(release, max * 1000) });
      }, () => fail(t, 'mic'));
      return true;
    },
    release,
    /** Verwerfen, geht jederzeit */
    cancel(): void {
      const t = take;
      take = null;
      clearTimeout(t?.timer);
      t?.capture?.cancel();
    },
  };
}
