/**
 * Malt die Kartenbilder der Regelseite aus den echten Spielkarten: bun run regelkarten
 * Gebaut wird, was in regeln/index.html steht: 9-karo.png, 7-pik-normal.png, 6-pik-trumpf.png, joker.png, rueckseite.png
 */
import { rm } from 'node:fs/promises';
import { drawBack, drawCard } from '../src/client/render/cardArt.ts';
import type { Ctx } from '../src/client/render/pixels.ts';
import { JOKER } from '../src/shared/cards.ts';
import { encode } from './png.ts';

const DIR = `${import.meta.dir}/../src/client/regeln`, W = 48, H = 64;
const SUITS = ['herz', 'karo', 'pik', 'kreuz'], COURT: Record<string, number> = { bube: 11, dame: 12, koenig: 13, ass: 14 };
const STYLES = { normal: 'plain', trumpf: 'trump' } as const;

function draw(q: Ctx, name: string): void {
  if (name === 'rueckseite') return drawBack(q);
  if (name === 'joker') return drawCard(q, { id: -1, r: JOKER, s: 0 }, 'special', null);
  const [rank = '', suit = '', style] = name.split('-'), r = COURT[rank] ?? Number(rank), s = SUITS.indexOf(suit);
  if (!(r >= 2 && r <= 14) || s < 0 || (style && !(style in STYLES))) throw new Error(`Unbekannte Karte: ${name}`);
  drawCard(q, { id: -1, r, s }, style ? STYLES[style as keyof typeof STYLES] : 'special', null);
}

const html = await Bun.file(`${DIR}/index.html`).text(), names = new Set([...html.matchAll(/src="\.\/karten\/([^"]+)\.png"/g)].map(m => m[1]!));
await rm(`${DIR}/karten`, { recursive: true, force: true });
for (const name of names) {
  const rgba = Buffer.alloc(W * H * 4);
  // Ersatz für den Canvas: Die Karten bestehen nur aus gefüllten Rechtecken
  const pen = {
    fillStyle: '',
    fillRect(x: number, y: number, w: number, h: number) {
      const col = parseInt(pen.fillStyle.slice(1) + 'ff', 16);
      for (let j = Math.max(0, y); j < Math.min(H, y + h); j++) for (let i = Math.max(0, x); i < Math.min(W, x + w); i++) rgba.writeUInt32BE(col, (j * W + i) * 4);
    },
  };
  draw(pen as unknown as Ctx, name);
  await Bun.write(`${DIR}/karten/${name}.png`, encode(W, H, rgba));
}
console.log(`${names.size} Kartenbilder`);
