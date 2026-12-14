/**
 * Percorso in cui è pubblicata l'app: `/` sul Worker; una sottocartella (es. `/HoloTally/`) solo con BASE_PATH.
 * Accetta il valore di BASE_PATH con o senza barre e restituisce sempre `/…/`.
 */
export function percorsoBase(valore: string | undefined): string {
  const pulito = (valore ?? '').trim().replace(/^\/+|\/+$/g, '');
  return pulito ? `/${pulito}/` : '/';
}

/**
 * Risolve un percorso dell'app (`/app/limiti`, `app/limiti`) rispetto alla radice in cui è
 * pubblicata, senza uscire dal suo ambito. Gli indirizzi assoluti di altri siti sono rifiutati.
 */
export function risolviNellAmbito(percorso: string | undefined, ambito: string, ripiego: string): string {
  const radice = new URL(ambito);
  const relativo = (percorso ?? ripiego).replace(/^\/+/, '');
  const url = new URL(relativo, radice);
  if (url.origin !== radice.origin || !url.pathname.startsWith(radice.pathname)) {
    return new URL(ripiego.replace(/^\/+/, ''), radice).href;
  }
  return url.href;
}
