import { expect, test } from 'bun:test';
import { decode, encode, fromBase64, MAX_LENGTH, RATE, toBase64 } from '../src/client/memo/adpcm.ts';
import { createQueue, GAP } from '../src/client/memo/queue.ts';
import { type Capture, createRecorder, type Problem } from '../src/client/memo/recorder.ts';
import { envelope, STEP, trim } from '../src/client/memo/speech.ts';

const tone = (sec: number, amp = 0.4, hz = 220) => Float32Array.from({ length: Math.round(sec * RATE) }, (_, i) => Math.sin((i / RATE) * hz * Math.PI * 2) * amp);
const quiet = (sec: number) => new Float32Array(Math.round(sec * RATE));
const join = (...parts: Float32Array[]) => Float32Array.from(parts.flatMap(p => [...p]));
const rms = (a: Float32Array) => Math.sqrt(a.reduce((s, v) => s + v * v, 0) / a.length);

test('Tonformat: hin und zurück bleibt der Ton erhalten', () => {
  const voice = join(tone(0.3), tone(0.3, 0.05, 700), tone(0.3, 0.9, 130)), bytes = encode(voice), back = fromBase64(toBase64(bytes))!;
  expect(bytes.length).toBe(voice.length / 2);
  expect(back.length).toBe(voice.length);
  expect(rms(back.map((v, i) => v - voice[i]!))).toBeLessThan(rms(voice) * 0.08);
});

test('Tonformat: Übersteuertes und Unsinn bleiben im Rahmen', () => {
  for (const s of [decode(encode(tone(0.5, 5))), decode(Uint8Array.from({ length: 5000 }, (_, i) => (i * 7919) & 255))]) {
    expect(s.every(v => v >= -1 && v <= 1)).toBe(true);
  }
});

test('Tonformat: zu lang wird gekappt, falsche Größen und kaputtes base64 fallen durch', () => {
  const most = encode(tone(MAX_LENGTH + 1));
  expect(most.length).toBe(64000);
  expect(fromBase64(toBase64(most))).toHaveLength(MAX_LENGTH * RATE);
  expect(fromBase64(toBase64(new Uint8Array(64001)))).toBeNull();
  expect(fromBase64(toBase64(new Uint8Array(2399)))).toBeNull();
  expect(fromBase64('?'.repeat(4000))).toBeNull();
  expect(fromBase64('')).toBeNull();
});

test('Zuschneiden: Stille am Rand fällt weg, Pausen in der Mitte bleiben', () => {
  const cut = trim(join(quiet(1), tone(0.5), quiet(0.6), tone(0.5), quiet(1))) as Float32Array;
  expect(cut.length / RATE).toBeCloseTo(1.6 + 0.24, 1);
  expect(cut[0]).toBe(0);
});

test('Zuschneiden: zu kurz und zu leise lohnt sich nicht', () => {
  expect(trim(new Float32Array())).toBe('short');
  expect(trim(tone(0.25))).toBe('short');
  expect(trim(join(quiet(0.5), tone(0.02), quiet(0.5)))).toBe('short');
  expect(trim(quiet(2))).toBe('silent');
  expect(trim(tone(2, 0.002))).toBe('silent');
  // Ein kurzes "Ja!" geht durch und ist lang genug für den Server
  expect(encode(trim(join(quiet(0.2), tone(0.1), quiet(0.2))) as Float32Array).length).toBeGreaterThanOrEqual(2400);
});

test('Verlauf der Lautstärke geht von 0 bis 1', () => {
  const e = envelope(join(quiet(STEP * 5), tone(STEP * 5)));
  expect(e).toHaveLength(10);
  expect(e[0]).toBe(0);
  expect(Math.max(...e)).toBe(1);
});

test('Warteschlange: einer nach dem anderen, das älteste fällt weg, anhalten und leeren', () => {
  const log: string[] = [], memo = (id: string) => ({ id, length: 1 });
  const q = createQueue<{ id: string; length: number }>(2, m => { log.push(m.id); return () => log.push(`stop ${m.id}`); });
  q.push(memo('a')); q.tick(0, false);
  for (const id of ['b', 'c', 'd']) q.push(memo(id));
  q.tick(0.9, false);
  expect(log).toEqual(['a']);
  q.tick(1 + GAP, true); // man nimmt gerade selbst auf
  expect(q.current).toBeNull();
  q.tick(2, false); q.tick(2.5, false); q.tick(3.2, false);
  expect(log).toEqual(['a', 'c', 'd']);
  q.push(memo('e')); q.clear(); q.tick(9, false);
  expect(log).toEqual(['a', 'c', 'd', 'stop d']);
});

/** Aufnahme ohne Browser: Mikrofon und Umrechnen antworten erst auf Kommando */
function bench(max?: number) {
  const log: string[] = [];
  let open!: (ok: boolean) => void, convert!: (s: Float32Array | null) => void, live = 0;
  const recorder = createRecorder({
    max,
    open: () => new Promise<Capture>((resolve, reject) => {
      open = ok => {
        if (!ok) { reject(new Error('nein')); return; }
        let on = true;
        live++;
        const off = () => { if (on) live--; on = false; };
        resolve({ level: () => 0.5, cancel: off, finish: () => { off(); return new Promise((res, rej) => { convert = s => (s ? res(s) : rej(new Error('kaputt'))); }); } });
      };
    }),
    send: () => log.push('gesendet'),
    problem: (p: Problem) => log.push(p),
  });
  const settle = () => new Promise(r => setTimeout(r, 1));
  return { recorder, log, open: (ok = true) => { open(ok); return settle(); }, convert: (s: Float32Array | null) => { convert(s); return settle(); }, mics: () => live, settle };
}

test('Aufnahme: halten, loslassen, senden. Das Mikrofon geht sofort aus.', async () => {
  const b = bench();
  expect(b.recorder.start()).toBe(true);
  await b.open();
  expect(b.recorder.phase).toBe('recording');
  expect(b.mics()).toBe(1);
  b.recorder.release();
  expect(b.mics()).toBe(0);
  expect(b.recorder.start()).toBe(false); // es wird noch umgerechnet
  await b.convert(tone(1));
  expect(b.log).toEqual(['gesendet']);
  expect(b.recorder.phase).toBe('idle');
});

test('Aufnahme: losgelassen oder verworfen, bevor das Mikrofon an ist', async () => {
  for (const [end, log] of [['release', ['short']], ['cancel', []]] as const) {
    const b = bench();
    b.recorder.start(); b.recorder[end]();
    await b.open();
    expect(b.mics()).toBe(0);
    expect(b.recorder.phase).toBe('idle');
    expect(b.log).toEqual([...log]);
  }
});

test('Aufnahme: ein altes Mikrofon stört die nächste Aufnahme nicht', async () => {
  const b = bench();
  b.recorder.start();
  const late = b.open;
  b.recorder.cancel();
  await late();
  b.recorder.start(); await b.open();
  expect(b.mics()).toBe(1);
  b.recorder.cancel();
  expect(b.mics()).toBe(0);
});

test('Aufnahme: verworfen beim Sprechen und beim Umrechnen', async () => {
  const b = bench();
  b.recorder.start(); await b.open(); b.recorder.cancel();
  expect(b.mics()).toBe(0);
  b.recorder.start(); await b.open(); b.recorder.release(); b.recorder.cancel();
  await b.convert(tone(1));
  expect(b.log).toEqual([]);
});

test('Aufnahme: kein Mikrofon, kaputte Aufnahme, nichts gesagt', async () => {
  const b = bench();
  b.recorder.start(); await b.open(false);
  b.recorder.start(); await b.open(); b.recorder.release(); await b.convert(null);
  b.recorder.start(); await b.open(); b.recorder.release(); await b.convert(quiet(1));
  expect(b.log).toEqual(['mic', 'broken', 'silent']);
  expect(b.recorder.phase).toBe('idle');
  expect(b.mics()).toBe(0);
});

test('Aufnahme: nach der Höchstdauer geht sie von allein raus, das Loslassen danach ist egal', async () => {
  const b = bench(0.02);
  b.recorder.start(); await b.open();
  await new Promise(r => setTimeout(r, 40));
  expect(b.mics()).toBe(0);
  await b.convert(tone(1));
  b.recorder.release();
  expect(b.log).toEqual(['gesendet']);
});
