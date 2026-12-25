/** Einladungslinks: Code aus der Adresse lesen, Link und Texte zum Teilen. Die Vorschau dazu baut server/lobby/invite.go. */
import { MODE_NAME } from '../../shared/modes.ts';
import type { Mode, RoomInfo } from '../../shared/protocol.ts';

/** Gültiger Code aus ?t=CODE, sonst leer. Zeichen wie codeAlphabet in invite.go */
export function codeFrom(search: string): string {
  const code = (new URLSearchParams(search).get('t') ?? '').trim().toUpperCase();
  return /^[A-HJKMNP-Z2-9]{5}$/.test(code) ? code : '';
}

/** Code lesen und aus der Adresszeile nehmen, damit Neuladen und Lesezeichen nicht wieder einladen */
export function takeCode(): string {
  const url = new URL(location.href), code = codeFrom(url.search);
  if (!url.searchParams.has('t')) return '';
  url.searchParams.delete('t');
  history.replaceState(null, '', url.pathname + url.search + url.hash);
  return code;
}

export const inviteUrl = (origin: string, code: string) => `${origin}/t/${code}`;
/** Ohne https://, zum Lesen und Abtippen */
export const shortUrl = (url: string) => url.replace(/^https?:\/\//, '');

/** Kommt im Chat vor dem Link. Auch Gäste teilen, also nie „mein Tisch“. */
export const SHARE_TEXT: Record<Mode, string> = {
  scheisskopf: 'Wir spielen Scheißkopf und brauchen noch jemanden, der verliert. Ich dachte da an dich. 🍺',
  durak: 'Wir spielen Durak, und am Ende ist einer der Dumme. Ich dachte da an dich. 🃏',
  arschloch: 'Wir spielen Arschloch. Da musste ich sofort an dich denken. 🍺',
};
export const shareTitle = (mode: Mode) => `${MODE_NAME[mode]}: Komm an den Tisch!`;

export function freeSeats({ max, seats }: Pick<RoomInfo, 'max' | 'seats'>): string {
  const free = max - seats.length;
  return free > 1 ? `Noch ${free} Plätze frei` : free ? 'Noch 1 Platz frei' : 'Voll, aber Zuschauen geht';
}
