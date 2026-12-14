/** Normalizza un testo per la ricerca: minuscolo e senza accenti. */
export function normalizzaRicerca(testo: string): string {
  return testo.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}
