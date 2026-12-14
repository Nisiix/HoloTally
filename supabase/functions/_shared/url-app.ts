/** URL assoluti delle pagine dell'app, costruiti da APP_URL. */
import { ErroreApi } from './http.ts';

export function urlApp(appUrl: string | undefined, percorso: string): string {
  try {
    const base = new URL(appUrl ?? '');
    return `${base.origin}${base.pathname.replace(/\/$/, '')}${percorso}`;
  } catch {
    throw new ErroreApi('servizio_non_configurato');
  }
}
