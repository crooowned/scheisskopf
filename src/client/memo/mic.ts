/** Mikrofon des Browsers: Erlaubnis, Aufnahme, Umrechnen. Außerhalb einer Aufnahme ist es immer aus. */
import { audioContext } from '../audio.ts';
import { RATE } from './adpcm.ts';
import type { Capture } from './recorder.ts';

/** Fehlt in alten Browsern und über http im WLAN, dann gibt es keinen Sprechknopf */
export const micSupported = !!navigator.mediaDevices?.getUserMedia && 'MediaRecorder' in window && 'OfflineAudioContext' in window;

export const mic = {
  /** Erlaubt, das Drücken öffnet also keine Nachfrage mehr */
  allowed: false,
  problem: null as 'denied' | 'missing' | 'busy' | null,
};

let status: PermissionStatus | null = null, asked = false;

/** Erlaubnis nachsehen, soweit der Browser das verrät. Darf in jedem Bild aufgerufen werden. */
export function watchPermission(): void {
  if (asked) return;
  asked = true;
  const read = () => {
    // 'prompt' sagt nichts: Eine Erlaubnis nur für diesen Besuch melden manche Browser auch so
    if (status?.state === 'granted') { mic.allowed = true; mic.problem = null; }
    else if (status?.state === 'denied') { mic.allowed = false; mic.problem = 'denied'; }
    else if (mic.problem === 'denied') mic.problem = null;
  };
  navigator.permissions?.query({ name: 'microphone' as PermissionName }).then(s => { status = s; s.onchange = read; read(); }, () => { /* dann gilt, was wir selbst erleben */ });
}

async function open(): Promise<MediaStream> {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    mic.allowed = true; mic.problem = null;
    return stream;
  } catch (e) {
    const name = e instanceof Error ? e.name : '';
    mic.problem = name === 'NotAllowedError' || name === 'SecurityError' ? 'denied' : name === 'NotFoundError' ? 'missing' : 'busy';
    if (mic.problem === 'denied') mic.allowed = false;
    throw e;
  }
}

const off = (stream: MediaStream) => { for (const t of stream.getTracks()) t.stop(); };

/** Nur die Erlaubnis holen, das Mikrofon geht gleich wieder aus */
export async function askMic(): Promise<boolean> {
  try { off(await open()); return true; } catch { return false; }
}

export async function startCapture(): Promise<Capture> {
  const stream = await open();
  try {
    const recorder = new MediaRecorder(stream), chunks: Blob[] = [];
    recorder.ondataavailable = e => { chunks.push(e.data); };
    const stopped = new Promise<void>(resolve => { recorder.onstop = () => resolve(); });
    recorder.start();
    const meter = createMeter(stream);
    const stop = () => { if (recorder.state !== 'inactive') recorder.stop(); off(stream); meter.stop(); };
    return {
      level: meter.level,
      async finish() { stop(); await stopped; return resample(await new Blob(chunks).arrayBuffer()); },
      cancel() { stop(); chunks.length = 0; },
    };
  } catch (e) { off(stream); throw e; }
}

/** Lautstärke während der Aufnahme. Klappt das nicht, bleiben nur die Balken flach. */
function createMeter(stream: MediaStream): { level(): number; stop(): void } {
  const ac = audioContext();
  try {
    if (!ac) throw new Error('Ton noch gesperrt');
    const source = ac.createMediaStreamSource(stream), analyser = ac.createAnalyser(), wave = new Float32Array(1024);
    analyser.fftSize = wave.length;
    source.connect(analyser);
    return {
      level() {
        analyser.getFloatTimeDomainData(wave);
        return Math.min(1, Math.sqrt(Math.sqrt(wave.reduce((sum, v) => sum + v * v, 0) / wave.length) * 4));
      },
      stop() { source.disconnect(); },
    };
  } catch { return { level: () => 0, stop() {} }; }
}

/** Aufnahme des Browsers in 16 kHz mono. Das Dekodieren rechnet gleich auf die Rate des Kontexts um. */
async function resample(data: ArrayBuffer): Promise<Float32Array> {
  if (!data.byteLength) return new Float32Array(); // sofort wieder losgelassen
  const buffer = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(data), n = buffer.numberOfChannels;
  const out = new Float32Array(buffer.length);
  for (let ch = 0; ch < n; ch++) buffer.getChannelData(ch).forEach((v, i) => { out[i]! += v / n; });
  return out;
}
