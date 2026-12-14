import { copyFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import vue from '@vitejs/plugin-vue';
import { percorsoBase } from './src/percorso-base.ts';
import { VitePWA } from 'vite-plugin-pwa';

const cartellaApp = fileURLToPath(new URL('.', import.meta.url));
const radiceMonorepo = resolve(cartellaApp, '..');

// `/` sul Worker, che serve sito e API alla radice dello stesso dominio. BASE_PATH (al build) resta solo per un
// eventuale hosting statico in una sottocartella, senza API.
const base = percorsoBase(process.env.BASE_PATH);

/**
 * Copia la pagina vuota dell'app in 200.html e 404.html prima che il prerender sovrascriva
 * index.html con la landing: l'hosting la usa come ripiego per le rotte dell'app
 * (200.html per il Worker, tramite public/_redirects; 404.html per gli hosting statici che usano quella;
 * vedi docs/DEPLOY.md).
 */
function copiaGuscio(): Plugin {
  return {
    name: 'holotally:copia-guscio',
    apply: 'build',
    async writeBundle(opzioni) {
      const dir = opzioni.dir ?? resolve(cartellaApp, 'dist');
      await copyFile(resolve(dir, 'index.html'), resolve(dir, '200.html'));
      await copyFile(resolve(dir, 'index.html'), resolve(dir, '404.html'));
    },
  };
}

export default defineConfig(({ isSsrBuild }) => ({
  base,
  // Un solo file .env nella radice del monorepo, come in .env.example.
  envDir: radiceMonorepo,
  plugins: [
    // Gli elementi ion-* sono i web component di @ionic/core, definiti in src/servizi/ionic.ts.
    vue({ template: { compilerOptions: { isCustomElement: (tag) => tag.startsWith('ion-') } } }),
    ...(isSsrBuild
      ? []
      : [
          copiaGuscio(),
          VitePWA({
            strategies: 'injectManifest',
            srcDir: 'src',
            filename: 'sw.ts',
            injectRegister: false,
            registerType: 'autoUpdate',
            includeAssets: ['favicon.svg', 'favicon-32.png', 'apple-touch-icon.png'],
            injectManifest: { globPatterns: ['**/*.{js,css,html,svg,png,woff2}'], rollupFormat: 'iife' },
            manifest: {
              name: 'HoloTally',
              short_name: 'HoloTally',
              description: 'Spese, carte e prezzi dei tuoi pack digitali, dai dati pubblici della blockchain.',
              lang: 'it',
              start_url: `${base}app`,
              scope: base,
              display: 'standalone',
              background_color: '#F7F8FA',
              theme_color: '#3E5A78',
              icons: [
                { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
                { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
                { src: 'icons/icon-maskable-192.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
                { src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
              ],
            },
          }),
        ]),
  ],
  define: {
    __VUE_I18N_FULL_INSTALL__: true,
    __VUE_I18N_LEGACY_API__: false,
    __INTLIFY_PROD_DEVTOOLS__: false,
  },
  // I CSS del design system stanno in ../design: Vite li importa direttamente dalla radice del monorepo.
  server: { fs: { allow: [radiceMonorepo] } },
  build: { target: 'es2022' },
}));
