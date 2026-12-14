/**
 * Testi degli avvisi di limite (email e push) in italiano e inglese.
 * Linguaggio neutro: nessun invito a giocare o a comprare (docs/VINCOLI-LEGALI.md),
 * piè di pagina con il Telefono Verde Nazionale dell'ISS per i problemi legati al gioco.
 */
import { formattaEuro, type Lingua, type PeriodoLimite, type Piattaforma } from '@holotally/core';
import type { NotificaPush } from '../_shared/push.ts';

export interface DatiAvviso {
  lingua: Lingua;
  periodo: PeriodoLimite;
  /** Inizio del periodo del limite. */
  inizio: Date;
  importoEur: number;
  spesoEur: number;
  piattaforma: Piattaforma | null;
  urlLimiti: string;
  tag: string;
}

export interface TestiAvviso {
  oggetto: string;
  testo: string;
  html: string;
  push: NotificaPush;
}

const NOMI_PIATTAFORMA: Record<Piattaforma, string> = {
  collector_crypt: 'Collector Crypt',
  courtyard: 'Courtyard',
  phygitals: 'Phygitals',
  beezie: 'Beezie',
};

const LOCALE: Record<Lingua, string> = { it: 'it-IT', en: 'en-IE' };
const FUSO = 'Europe/Rome';

function data(inizio: Date, lingua: Lingua, opzioni: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat(LOCALE[lingua], { ...opzioni, timeZone: FUSO }).format(inizio);
}

function descriviPeriodo(periodo: PeriodoLimite, inizio: Date, lingua: Lingua): string {
  const giorno = data(inizio, lingua, { day: 'numeric', month: 'long' });
  if (lingua === 'en') {
    if (periodo === 'mese') return `for ${data(inizio, lingua, { month: 'long' })}`;
    if (periodo === 'settimana') return `for the week starting ${giorno}`;
    return `for ${giorno}`;
  }
  if (periodo === 'mese') return `per ${data(inizio, lingua, { month: 'long' })}`;
  if (periodo === 'settimana') return `per la settimana dal ${giorno}`;
  return `per il ${giorno}`;
}

const TESTI = {
  it: {
    oggetto: 'Hai raggiunto il limite di spesa',
    titoloPush: 'Limite di spesa raggiunto',
    frase: (importo: string, periodo: string, su: string) => `Hai raggiunto il limite di ${importo} che hai impostato ${periodo}${su}.`,
    su: (p: string) => ` su ${p}`,
    speso: (s: string) => `Spesa registrata nel periodo: ${s}.`,
    calcolo: 'Il calcolo usa gli acquisti on-chain dei wallet che hai collegato; alcuni importi possono essere stimati.',
    modifica: 'Puoi modificare o disattivare il limite qui:',
    consenso: 'Ricevi questa email perché hai attivato gli avvisi via email nelle impostazioni di HoloTally.',
    aiuto:
      "Se senti che il gioco sta diventando un problema, il Telefono Verde Nazionale per le problematiche legate al gioco d'azzardo dell'Istituto Superiore di Sanità risponde al numero 800 558 822: gratuito e anonimo, dal lunedì al venerdì, dalle 10 alle 16.",
  },
  en: {
    oggetto: 'You have reached your spending limit',
    titoloPush: 'Spending limit reached',
    frase: (importo: string, periodo: string, su: string) => `You have reached the ${importo} limit you set ${periodo}${su}.`,
    su: (p: string) => ` on ${p}`,
    speso: (s: string) => `Spending recorded in this period: ${s}.`,
    calcolo: 'The total uses the on-chain purchases of the wallets you linked; some amounts may be estimated.',
    modifica: 'You can change or turn off this limit here:',
    consenso: 'You are receiving this email because you turned on email alerts in your HoloTally settings.',
    aiuto:
      "If you feel that gambling is becoming a problem, Italy's national gambling helpline (Telefono Verde Nazionale, Istituto Superiore di Sanità) answers on 800 558 822: free and anonymous, Monday to Friday, 10:00 to 16:00.",
  },
} as const;

export function escapeHtml(testo: string): string {
  return testo.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

export function testiAvviso(d: DatiAvviso): TestiAvviso {
  const t = TESTI[d.lingua];
  const su = d.piattaforma ? t.su(NOMI_PIATTAFORMA[d.piattaforma]) : '';
  const frase = t.frase(formattaEuro(d.importoEur, d.lingua), descriviPeriodo(d.periodo, d.inizio, d.lingua), su);
  const speso = t.speso(formattaEuro(d.spesoEur, d.lingua));
  const testo = [frase, speso, '', t.calcolo, '', `${t.modifica} ${d.urlLimiti}`, '', '—', t.consenso, '', t.aiuto].join('\n');
  const e = escapeHtml;
  const html = `<!DOCTYPE html>
<html lang="${d.lingua}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${e(t.oggetto)}</title></head>
<body style="margin:0;padding:24px;font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;color:#1b1b1f;background:#ffffff;line-height:1.5">
<p style="font-size:18px;margin:0 0 12px">${e(frase)}</p>
<p style="margin:0 0 12px">${e(speso)}</p>
<p style="margin:0 0 12px;color:#46464f">${e(t.calcolo)}</p>
<p style="margin:0 0 24px">${e(t.modifica)} <a href="${e(d.urlLimiti)}">${e(d.urlLimiti)}</a></p>
<hr style="border:none;border-top:1px solid #c7c5d0;margin:0 0 16px">
<p style="font-size:13px;color:#46464f;margin:0 0 8px">${e(t.consenso)}</p>
<p style="font-size:13px;color:#46464f;margin:0">${e(t.aiuto)}</p>
</body>
</html>`;
  return { oggetto: t.oggetto, testo, html, push: { titolo: t.titoloPush, testo: frase, url: d.urlLimiti, tag: d.tag } };
}
