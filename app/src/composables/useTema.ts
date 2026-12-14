import { computed, ref } from 'vue';

export type SceltaTema = 'light' | 'dark' | 'sistema';
export const CHIAVE_TEMA = 'ht-tema';

const scelta = ref<SceltaTema>('sistema');
const sistemaScuro = ref(false);
let inizializzato = false;

function leggiSalvata(): SceltaTema {
  try {
    const v = localStorage.getItem(CHIAVE_TEMA);
    return v === 'light' || v === 'dark' ? v : 'sistema';
  } catch {
    return 'sistema';
  }
}

/** Imposta `data-theme` su <html>: senza scelta il tema segue il sistema (tokens.css). */
export function applicaTema(s: SceltaTema): void {
  if (typeof document === 'undefined') return;
  const html = document.documentElement;
  if (s === 'sistema') html.removeAttribute('data-theme');
  else html.setAttribute('data-theme', s);
}

function inizializza(): void {
  if (inizializzato || typeof window === 'undefined') return;
  inizializzato = true;
  scelta.value = leggiSalvata();
  const media = window.matchMedia?.('(prefers-color-scheme: dark)');
  if (media) {
    sistemaScuro.value = media.matches;
    media.addEventListener?.('change', (e) => (sistemaScuro.value = e.matches));
  }
  applicaTema(scelta.value);
}

export function useTema() {
  inizializza();
  const scuro = computed(() => scelta.value === 'dark' || (scelta.value === 'sistema' && sistemaScuro.value));

  function imposta(nuova: SceltaTema): void {
    scelta.value = nuova;
    try {
      if (nuova === 'sistema') localStorage.removeItem(CHIAVE_TEMA);
      else localStorage.setItem(CHIAVE_TEMA, nuova);
    } catch {
      // Archiviazione non disponibile: la scelta vale per la sessione.
    }
    applicaTema(nuova);
  }

  function alterna(): void {
    imposta(scuro.value ? 'light' : 'dark');
  }

  return { scelta, scuro, imposta, alterna };
}

/** Solo per i test. */
export function azzeraTemaPerTest(): void {
  inizializzato = false;
  scelta.value = 'sistema';
  sistemaScuro.value = false;
}
