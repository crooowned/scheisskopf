/**
 * Tonformat der Sprachmemos: IMA-ADPCM mit 4 Bit, 16 kHz mono, also 8000 Bytes je Sekunde. Die Aufnahmen der Browser
 * sind untereinander nicht verträglich (Safari und Chrome), dieses Format kann jeder. Ohne Kopf, und Metadaten gibt es keine.
 */
export const RATE = 16000;
/** Sekunden. Der Server prüft dieselben Grenzen (voice.go). */
export const MIN_LENGTH = 0.3, MAX_LENGTH = 8;
const MIN_BYTES = (MIN_LENGTH * RATE) / 2, MAX_BYTES = (MAX_LENGTH * RATE) / 2;

const STEPS = [
  7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 19, 21, 23, 25, 28, 31, 34, 37, 41, 45, 50, 55, 60, 66, 73, 80, 88, 97, 107, 118, 130, 143, 157, 173, 190, 209, 230,
  253, 279, 307, 337, 371, 408, 449, 494, 544, 598, 658, 724, 796, 876, 963, 1060, 1166, 1282, 1411, 1552, 1707, 1878, 2066, 2272, 2499, 2749, 3024, 3327,
  3660, 4026, 4428, 4871, 5358, 5894, 6484, 7132, 7845, 8630, 9493, 10442, 11487, 12635, 13899, 15289, 16818, 18500, 20350, 22385, 24623, 27086, 29794, 32767,
];
const SHIFT = [-1, -1, -1, -1, 2, 4, 6, 8];

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Beide Seiten führen denselben Zustand mit: letzter Wert und Schrittweite */
function follower(): { value: number; step: number; next(code: number): number } {
  let index = 0;
  return {
    value: 0, step: STEPS[0]!,
    next(code) {
      const { step } = this;
      const diff = (step >> 3) + (code & 1 ? step >> 2 : 0) + (code & 2 ? step >> 1 : 0) + (code & 4 ? step : 0);
      this.value = clamp(this.value + (code & 8 ? -diff : diff), -32768, 32767);
      index = clamp(index + SHIFT[code & 7]!, 0, STEPS.length - 1);
      this.step = STEPS[index]!;
      return this.value;
    },
  };
}

/** Werte von -1 bis 1. Was über die Höchstdauer geht, fällt weg. */
export function encode(samples: Float32Array): Uint8Array<ArrayBuffer> {
  const n = Math.min(samples.length, MAX_LENGTH * RATE), out = new Uint8Array(Math.ceil(n / 2)), f = follower();
  for (let i = 0; i < n; i++) {
    const diff = Math.round(clamp(samples[i]!, -1, 1) * 32767) - f.value;
    const code = Math.min(7, Math.floor((Math.abs(diff) * 4) / f.step)) | (diff < 0 ? 8 : 0);
    f.next(code);
    out[i >> 1]! |= i & 1 ? code << 4 : code;
  }
  return out;
}

export function decode(bytes: Uint8Array): Float32Array<ArrayBuffer> {
  const out = new Float32Array(bytes.length * 2), f = follower();
  bytes.forEach((b, i) => { out[i * 2] = f.next(b & 15) / 32768; out[i * 2 + 1] = f.next(b >> 4) / 32768; });
  return out;
}

export function toBase64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(s);
}

/** Memo vom Server. null, wenn es kaputt, zu kurz oder zu lang ist. */
export function fromBase64(audio: string): Float32Array<ArrayBuffer> | null {
  if (typeof audio !== 'string' || audio.length > Math.ceil(MAX_BYTES / 3) * 4) return null;
  try {
    const bytes = Uint8Array.from(atob(audio), c => c.charCodeAt(0));
    return bytes.length >= MIN_BYTES && bytes.length <= MAX_BYTES ? decode(bytes) : null;
  } catch { return null; }
}
