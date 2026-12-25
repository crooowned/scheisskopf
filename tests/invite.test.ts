import { expect, test } from 'bun:test';
import { codeFrom, freeSeats, inviteUrl, SHARE_TEXT, shortUrl } from '../src/client/net/invite.ts';
import { GLYPHS } from '../src/client/render/font.ts';
import { MODES } from '../src/shared/modes.ts';
import type { RoomSeat } from '../src/shared/protocol.ts';

test('Code aus der Adresse: nur gültige, Kleinschreibung egal', () => {
  expect(codeFrom('?t=K7M2Q')).toBe('K7M2Q');
  expect(codeFrom('?a=1&t=k7m2q')).toBe('K7M2Q');
  for (const bad of ['', '?t=', '?t=K7M2', '?t=K7M2QQ', '?t=K7M2O', '?t=K7M21', '?t=%3Cb%3E%20', '?x=K7M2Q']) expect(codeFrom(bad)).toBe('');
});

test('Client und Server benutzen dasselbe Alphabet', async () => {
  const go = await Bun.file(`${import.meta.dir}/../server/lobby/invite.go`).text(), alphabet = /codeAlphabet = "(\w+)"/.exec(go)![1]!;
  for (const ch of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789') expect(codeFrom(`?t=${ch.repeat(5)}`) !== '').toBe(alphabet.includes(ch));
});

test('Link ist kurz und in der Pixelschrift lesbar', () => {
  const url = inviteUrl('https://scheisskopf.de', 'K7M2Q');
  expect(url).toBe('https://scheisskopf.de/t/K7M2Q');
  expect(shortUrl(url)).toBe('scheisskopf.de/t/K7M2Q');
  for (const ch of shortUrl(url).toUpperCase()) expect(GLYPHS[ch]).toBeDefined();
});

test('Texte zum Teilen enthalten den Link nicht noch einmal', () => {
  for (const mode of MODES) expect(SHARE_TEXT[mode]).not.toMatch(/https?:|scheisskopf\.de/);
});

test('freie Plätze', () => {
  const seats = (n: number) => Array.from({ length: n }, (): RoomSeat => ({ name: 'Mia', bot: false, avatar: 0, online: true }));
  expect(freeSeats({ max: 4, seats: seats(1) })).toBe('Noch 3 Plätze frei');
  expect(freeSeats({ max: 4, seats: seats(3) })).toBe('Noch 1 Platz frei');
  expect(freeSeats({ max: 4, seats: seats(4) })).toBe('Voll, aber Zuschauen geht');
});
