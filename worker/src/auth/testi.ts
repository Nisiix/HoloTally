/** Testi dell'email con il codice di accesso, in italiano e in inglese. Nessun invito a giocare. */
import type { Lingua } from '@holotally/core';

export interface TestiCodice {
  oggetto: string;
  testo: string;
  html: string;
}

const TESTI: Record<Lingua, { oggetto: string; intro: string; scadenza: string; ignora: string }> = {
  it: {
    oggetto: 'Il tuo codice di accesso a HoloTally',
    intro: 'Ecco il codice per accedere a HoloTally:',
    scadenza: 'Il codice scade tra 10 minuti e si può usare una sola volta.',
    ignora: 'Se non hai chiesto tu di accedere, ignora questa email: senza il codice nessuno può entrare nel tuo account.',
  },
  en: {
    oggetto: 'Your HoloTally sign-in code',
    intro: 'Here is your code to sign in to HoloTally:',
    scadenza: 'The code expires in 10 minutes and can be used only once.',
    ignora: 'If you did not ask to sign in, ignore this email: without the code nobody can access your account.',
  },
};

/** Lingua dall'intestazione Accept-Language: inglese solo se preferito, altrimenti italiano. */
export function linguaDa(acceptLanguage: string | null | undefined): Lingua {
  const prima = (acceptLanguage ?? '').split(',')[0]?.trim().toLowerCase() ?? '';
  return prima.startsWith('en') ? 'en' : 'it';
}

export function testiCodice(codice: string, lingua: Lingua): TestiCodice {
  if (!/^\d{4,10}$/.test(codice)) throw new RangeError('Codice non valido');
  const t = TESTI[lingua];
  return {
    oggetto: t.oggetto,
    testo: `${t.intro}\n\n${codice}\n\n${t.scadenza}\n\n${t.ignora}\n`,
    html:
      `<!doctype html><html lang="${lingua}"><body style="font-family:system-ui,sans-serif;color:#1b1b1f">` +
      `<p>${t.intro}</p>` +
      `<p style="font-size:28px;font-weight:700;letter-spacing:6px">${codice}</p>` +
      `<p>${t.scadenza}</p><p style="color:#5b5b66">${t.ignora}</p></body></html>`,
  };
}
