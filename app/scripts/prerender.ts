/**
 * Pre-genera in HTML statico le pagine pubbliche indicizzabili (landing, Guida, privacy,
 * termini, piani) dopo `vite build` e `vite build --ssr src/entry-server.ts`.
 * Usa il modello dist/200.html (la pagina vuota dell'app) e scrive dist/<pagina>/index.html.
 * Nel browser l'app si monta sopra il contenuto pre-generato e lo sostituisce.
 */
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

interface ModuloServer {
  PAGINE_PRERENDER: readonly string[];
  rendi(url: string): Promise<{ html: string; titolo: string; descrizione: string }>;
}

const cartellaApp = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dist = resolve(cartellaApp, 'dist');
const distServer = resolve(cartellaApp, 'dist-ssr');

function escapeHtml(testo: string): string {
  return testo.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

async function main(): Promise<void> {
  const modello = await readFile(resolve(dist, '200.html'), 'utf8');
  if (!modello.includes('<!--app-html-->')) throw new Error('Segnaposto <!--app-html--> assente in dist/200.html');
  const server = (await import(pathToFileURL(resolve(distServer, 'entry-server.js')).href)) as ModuloServer;
  const sito = (process.env.VITE_SITE_URL ?? '').replace(/\/+$/, '');

  for (const url of server.PAGINE_PRERENDER) {
    const { html, titolo, descrizione } = await server.rendi(url);
    const canonico = sito ? `\n    <link rel="canonical" href="${escapeHtml(sito + url)}" />` : '';
    const pagina = modello
      .replace('<!--app-html-->', html)
      .replace(/<title>[^<]*<\/title>/, `<title>${escapeHtml(titolo)}</title>${canonico}`)
      .replace(/<meta name="description" content="[^"]*"/, `<meta name="description" content="${escapeHtml(descrizione)}"`);
    const destinazione = url === '/' ? resolve(dist, 'index.html') : resolve(dist, url.slice(1), 'index.html');
    await mkdir(dirname(destinazione), { recursive: true });
    await writeFile(destinazione, pagina, 'utf8');
    console.log(JSON.stringify({ livello: 'info', operazione: 'prerender', pagina: url }));
  }

  if (sito) {
    const voci = server.PAGINE_PRERENDER.map((u) => `  <url><loc>${escapeHtml(sito + u)}</loc></url>`).join('\n');
    await writeFile(
      resolve(dist, 'sitemap.xml'),
      `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${voci}\n</urlset>\n`,
      'utf8',
    );
  }
  await rm(distServer, { recursive: true, force: true });
}

main().catch((errore: unknown) => {
  console.error(JSON.stringify({ livello: 'error', operazione: 'prerender', messaggio: String(errore) }));
  process.exit(1);
});
