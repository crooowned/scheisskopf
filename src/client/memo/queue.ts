/** Memos nacheinander abspielen, damit sich niemand ins Wort fällt. Kommen zu viele, fällt das älteste weg. Zeiten in Sekunden. */
export interface Queue<T> {
  /** Was gerade läuft und seit wann */
  readonly current: { item: T; start: number } | null;
  push(item: T): void;
  /** In jedem Bild aufrufen. hold = gerade nichts Neues anfangen */
  tick(now: number, hold: boolean): void;
  clear(): void;
}

/** Atempause zwischen zwei Memos */
export const GAP = 0.15;

/** start spielt ab und gibt zurück, womit man es abbricht */
export function createQueue<T extends { length: number }>(cap: number, start: (item: T) => () => void): Queue<T> {
  let waiting: T[] = [], current: { item: T; start: number; stop: () => void } | null = null;
  return {
    get current() { return current; },
    push(item) { waiting = [...waiting, item].slice(-cap); },
    tick(now, hold) {
      if (current && now >= current.start + current.item.length + GAP) current = null;
      if (current || hold) return;
      const item = waiting.shift();
      if (item) current = { item, start: now, stop: start(item) };
    },
    clear() { waiting = []; current?.stop(); current = null; },
  };
}
