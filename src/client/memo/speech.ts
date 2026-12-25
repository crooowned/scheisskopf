/** Aufnahme zuschneiden und messen. Reine Rechnung, ohne Browser. */
import { MIN_LENGTH, RATE } from './adpcm.ts';

const WINDOW = RATE / 50;
/** So viel bleibt vor und nach der Sprache stehen, damit leise Anfänge und Enden nicht fehlen */
const PAD = RATE * 0.12;
/** Lautstärke (RMS), ab der etwas zu hören ist */
const AUDIBLE = 0.006;
/** Kurz ein- und ausblenden, sonst knackt es */
const FADE = RATE * 0.005;

/** Lautstärke (RMS) je Fenster */
function levels(samples: Float32Array, win: number): Float32Array {
  const out = new Float32Array(Math.ceil(samples.length / win));
  for (let i = 0; i < out.length; i++) {
    const part = samples.subarray(i * win, (i + 1) * win);
    out[i] = Math.sqrt(part.reduce((sum, v) => sum + v * v, 0) / part.length);
  }
  return out;
}

export type Unusable = 'short' | 'silent';

/** Stille am Anfang und Ende abschneiden, oder der Grund, warum sich das Senden nicht lohnt */
export function trim(samples: Float32Array): Float32Array | Unusable {
  if (samples.length < MIN_LENGTH * RATE) return 'short';
  const loud = levels(samples, WINDOW), most = loud.reduce((a, b) => Math.max(a, b), 0);
  if (!(most >= AUDIBLE)) return 'silent';
  const heard = (v: number) => v >= Math.max(AUDIBLE / 2, most * 0.06);
  const from = Math.max(0, loud.findIndex(heard) * WINDOW - PAD), to = Math.min(samples.length, (loud.findLastIndex(heard) + 1) * WINDOW + PAD);
  if (to - from < MIN_LENGTH * RATE) return 'short';
  const out = samples.slice(from, to);
  for (let i = 0; i < FADE; i++) { out[i]! *= i / FADE; out[out.length - 1 - i]! *= i / FADE; }
  return out;
}

/** Lautstärke im Verlauf von 0 bis 1, für Mund und Balken. Ein Wert je `STEP` Sekunden. */
export const STEP = 0.04;
export function envelope(samples: Float32Array): Float32Array {
  const loud = levels(samples, RATE * STEP), most = loud.reduce((a, b) => Math.max(a, b), 0);
  return loud.map(v => (most ? Math.sqrt(v / most) : 0));
}
