/** Knöpfe zum Gedrückthalten, mit Finger, Maus oder Taste V. Welche es gibt, meldet widgets.ts in jedem Bild neu an. */
import { canvas, size } from './render/stage.ts';
import { type Button, holdButton } from './render/widgets.ts';

export interface Hold {
  /** false = nichts begonnen, das Loslassen interessiert dann nicht */
  press(): boolean;
  release(): void;
  /** Verworfen: weggezogen, Escape, Tab gewechselt oder vom Browser unterbrochen */
  cancel(): void;
  /** Finger weit neben dem Knopf (off) oder wieder zurück */
  aim(off: boolean): void;
}

/** So weit darf der Finger neben den Knopf rutschen, in CSS-Pixeln */
const SLACK = 28;
const KEY = 'KeyV';

/** Der gehaltene Knopf. pointer null = Taste. Merkt sich die Fläche vom Drücken, den Knopf gibt es im nächsten Bild so nicht mehr. */
let held: { hold: Hold; pointer: number | null; x: number; y: number; w: number; h: number; off: boolean } | null = null;

function begin({ hold, x, y, w, h }: Button, pointer: number | null): boolean {
  if (held || !hold?.press()) return false;
  held = { hold, pointer, x, y, w, h, off: false };
  return true;
}

function end(keep: boolean): void {
  const was = held;
  held = null;
  if (keep) was?.hold.release(); else was?.hold.cancel();
}

/** Finger oder linke Maustaste auf einem Knopf mit `hold` */
export function holdPointer(e: PointerEvent, b: Button): void {
  if (e.button || !begin(b, e.pointerId)) return;
  // Der Finger kann schon wieder weg sein, dann gibt es ihn nicht mehr zum Festhalten
  try { canvas.setPointerCapture(e.pointerId); } catch { end(false); }
}

/** Vor den anderen Tasten anmelden: Escape verwirft nur die Aufnahme */
export function initHold(): void {
  const mine = (e: PointerEvent) => held?.pointer === e.pointerId;
  canvas.addEventListener('pointermove', e => {
    if (!held || !mine(e)) return;
    const px = size.dpr / size.scale, x = e.clientX * px, y = e.clientY * px, far = SLACK * px;
    const off = x < held.x - far || x > held.x + held.w + far || y < held.y - far || y > held.y + held.h + far;
    if (off !== held.off) held.hold.aim(held.off = off);
  });
  canvas.addEventListener('pointerup', e => { if (mine(e)) end(!held!.off); });
  canvas.addEventListener('pointercancel', e => { if (mine(e)) end(false); });
  canvas.addEventListener('lostpointercapture', e => { if (mine(e)) end(false); });
  // Kommt nach pointerdown. Sonst scrollt der Browser, öffnet ein Menü oder markiert Text, und der Finger gilt als abgebrochen.
  canvas.addEventListener('touchstart', e => { if (held) e.preventDefault(); }, { passive: false });
  canvas.addEventListener('contextmenu', e => { if (held) e.preventDefault(); });

  window.addEventListener('keydown', e => {
    if (held && e.key === 'Escape') { e.stopImmediatePropagation(); end(false); return; }
    if (e.code !== KEY || e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.target instanceof HTMLInputElement) return;
    const b = holdButton();
    if (b) begin(b, null);
  });
  window.addEventListener('keyup', e => { if (held?.pointer === null && e.code === KEY) end(true); });
  window.addEventListener('blur', () => end(false));
  document.addEventListener('visibilitychange', () => { if (document.hidden) end(false); });
}
