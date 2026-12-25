import { expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { MODES } from '../src/shared/modes.ts';

const read = (path: string) => Bun.file(`${import.meta.dir}/../${path}`).text();
const PAGES = ['', 'regeln/', 'impressum/', 'datenschutz/'];

test('CSP erlaubt genau das Inline-Skript aus index.html', async () => {
  const inline = [...(await read('src/client/index.html')).matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]!);
  expect(inline).toHaveLength(1);
  const hash = createHash('sha256').update(inline[0]!).digest('base64');
  expect(await read('docker/headers.conf')).toContain(`script-src 'self' 'sha256-${hash}';`);
});

test('das Mikrofon ist nur für die eigene Seite freigegeben, Kamera und Standort gar nicht', async () => {
  expect(await read('docker/headers.conf')).toContain('Permissions-Policy "camera=(), microphone=(self), geolocation=()" always;');
});

test('jede Seite hat Metadaten, Pflichtlinks und steht in der Sitemap', async () => {
  const sitemap = await read('src/client/static/sitemap.xml'), titles = new Set<string>();
  for (const page of PAGES) {
    const html = await read(`src/client/${page}index.html`), url = `https://scheisskopf.de/${page}`;
    titles.add(/<title>(.+?)<\/title>/.exec(html)![1]!);
    expect(/name="description" content="(.+?)"/.exec(html)![1]!.length).toBeLessThanOrEqual(160);
    expect(html).toContain(`<link rel="canonical" href="${url}">`);
    expect(html).toContain('href="/impressum/"');
    expect(html).toContain('href="/datenschutz/"');
    expect(sitemap).toContain(`<loc>${url}</loc>`);
  }
  expect(titles.size).toBe(PAGES.length);
});

test('strukturierte Daten sind gültiges JSON', async () => {
  const json = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(await read('src/client/index.html'))![1]!;
  expect(JSON.parse(json)['@context']).toBe('https://schema.org');
});

test('keine Seite lädt etwas von fremden Servern', async () => {
  for (const page of PAGES) {
    const html = await read(`src/client/${page}index.html`);
    expect(html).not.toMatch(/<(script|img|iframe|video|audio)[^>]+src="(https?:)?\/\//);
    expect(html).not.toMatch(/<link rel="(?!canonical)[^>]+href="(https?:)?\/\//);
  }
});

test('Impressum und Datenschutz nennen eine E-Mail-Adresse, alle Speichereinträge sind erklärt', async () => {
  const privacy = await read('src/client/datenschutz/index.html');
  for (const html of [privacy, await read('src/client/impressum/index.html')]) expect(html).toMatch(/href="mailto:[^"@]+@[^"@]+"/);
  const code = await read('src/client/net/online.ts') + await read('src/client/settings.ts');
  const keys = [...code.matchAll(/'(sk\.(?!tabs)\w+|scheisskopf-\w+)'/g)].map(m => m[1]!);
  expect(keys).toHaveLength(4);
  for (const key of keys) expect(privacy).toContain(`<code>${key}</code>`);
});

test('verlinkte Icons, Manifest und Vorschaubild gibt es', async () => {
  const files = new Set<string>((JSON.parse(await read('src/client/static/site.webmanifest')) as { icons: { src: string }[] }).icons.map(i => i.src.slice(1)));
  for (const page of PAGES) {
    const html = await read(`src/client/${page}index.html`);
    for (const m of html.matchAll(/(?:<link rel="(?:icon|apple-touch-icon|manifest)" href="\.\.?\/static\/|og:image" content="https:\/\/scheisskopf\.de\/)([^"]+)"/g)) files.add(m[1]!);
  }
  expect(files.size).toBe(8);
  for (const f of files) expect(await Bun.file(`${import.meta.dir}/../src/client/static/${f}`).exists()).toBe(true);
});

test('Regelseite: jedes Kartenbild gibt es und hat einen Alternativtext', async () => {
  const cards = [...(await read('src/client/regeln/index.html')).matchAll(/<img [^>]+>/g)].map(m => m[0]);
  expect(cards.length).toBeGreaterThan(0);
  for (const img of cards) {
    expect(img).toMatch(/ alt="[^"]+"/);
    expect(await Bun.file(`${import.meta.dir}/../src/client/regeln/${/src="\.\/(.+?)"/.exec(img)![1]!}`).exists()).toBe(true);
  }
});

test('Einladungsbilder: je Spiel eins, 1200x630 und klein genug für WhatsApp', async () => {
  const server = await read('server/lobby/invite.go');
  expect(server).toContain('/einladung-"+r.mode+".png"');
  for (const name of ['vorschau', ...MODES.map(m => `einladung-${m}`)]) {
    const png = Buffer.from(await Bun.file(`${import.meta.dir}/../src/client/static/${name}.png`).arrayBuffer());
    expect(png.toString('latin1', 1, 4)).toBe('PNG');
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);
    expect(png.length).toBeLessThan(300_000);
  }
});

test('nginx reicht Einladungen mit Sicherheits-Headern und Host an den Server weiter', async () => {
  const block = /location ~\* \^\/t\/ \{([\s\S]*?)\}/.exec(await read('docker/nginx.conf'))![1]!;
  for (const part of ['include /etc/nginx/headers.conf;', 'proxy_pass $backend;', 'proxy_set_header Host $http_host;']) expect(block).toContain(part);
});
