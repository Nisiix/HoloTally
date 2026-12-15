/**
 * Testi degli avvisi su carte e pack seguiti (email e push), in italiano e inglese.
 * Un solo messaggio per utente e per giro con tutti gli eventi. Linguaggio neutro: descrive il fatto
 * (vecchio → nuovo), mai un invito ad acquistare o ad aprire pack (docs/VINCOLI-LEGALI.md); nessun
 * indirizzo di wallet; piè di pagina con il Telefono Verde Nazionale dell'ISS come negli avvisi dei limiti.
 */
import {
  formattaData,
  formattaUsdc,
  type CambioRegola,
  type DifferenzaPrezzi,
  type EventoPassaggio,
  type FontePrezzo,
  type Lingua,
  type Piattaforma,
} from '@holotally/core';
import type { NotificaPush } from '../../../supabase/functions/_shared/push.ts';
import { escapeHtml } from '../../../supabase/functions/avvisi/testi.ts';

/** Pagina dell'app con carte e pack seguiti (link degli avvisi). */
export const PERCORSO_SEGUITI = '/app/seguiti';
/** Righe al massimo in un messaggio; gli altri eventi sono contati in fondo. */
export const MAX_RIGHE_AVVISO = 20;

export type EventoAvviso =
  | {
      tipo: 'carta';
      cartaId: number;
      nome: string | null;
      evento: EventoPassaggio;
      piattaforma: Piattaforma | null;
      prezzoMicro: number | null;
      data: string;
      /** Altri passaggi nuovi oltre a quello descritto. */
      altri: number;
    }
  | { tipo: 'pack'; piattaforma: Piattaforma; nome: string; data: string; cambi: CambioRegola[] }
  | { tipo: 'differenza'; cartaId: number; nome: string | null; differenza: DifferenzaPrezzi; sogliaPct: number };

export interface TestiAvvisoSeguiti {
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

function percentuale(valore: number, lingua: Lingua): string {
  return `${new Intl.NumberFormat(LOCALE[lingua], { maximumFractionDigits: 1 }).format(valore)}%`;
}

const TESTI = {
  it: {
    oggetto: 'Aggiornamenti su carte e pack che segui',
    titoloPush: 'Carte e pack seguiti',
    carta: (id: number) => `Carta n. ${id}`,
    vendita: (n: string, p: string, prezzo: string, d: string) => `${n}: venduta${p ? ` su ${p}` : ''} per ${prezzo} il ${d}.`,
    buyback: (n: string, p: string, prezzo: string | null, d: string) =>
      `${n}: rivenduta alla piattaforma${p ? ` ${p}` : ''}${prezzo ? ` per ${prezzo}` : ''} il ${d}.`,
    ritiro: (n: string, d: string) => `${n}: ritirata come carta fisica il ${d}.`,
    proprietario: (n: string, d: string) => `${n}: ha cambiato proprietario il ${d}.`,
    altri: (k: number) => ` Altri passaggi registrati: ${k}.`,
    pack: (n: string, p: string, d: string) => `${n} (${p}): nuova versione delle regole letta il ${d}.`,
    campi: { prezzo: 'Prezzo', quota_buyback: 'Percentuale di buyback', finestra_buyback: 'Finestra di buyback', distribuzione: 'Distribuzione dei valori' },
    modificata: 'modificata',
    nonIndicato: 'non indicato',
    differenza: (n: string, pct: string, soglia: string) => `${n}: differenza di prezzo tra piattaforme del ${pct} (la tua soglia è ${soglia}).`,
    fonti: { vendita: 'ultima vendita', valore_dichiarato: 'valore dichiarato' } satisfies Record<FontePrezzo, string>,
    ancora: (k: number) => `Altri aggiornamenti: ${k}.`,
    dati: "I dati vengono dalla blockchain e dalle pagine pubbliche delle piattaforme. Sono solo informazioni, non consigli.",
    apri: 'Carte e pack seguiti, con le impostazioni degli avvisi:',
    consenso: 'Ricevi questo messaggio perché segui carte o pack su HoloTally e hai attivato gli avvisi nelle impostazioni.',
    aiuto:
      "Se senti che il gioco sta diventando un problema, il Telefono Verde Nazionale per le problematiche legate al gioco d'azzardo dell'Istituto Superiore di Sanità risponde al numero 800 558 822: gratuito e anonimo, dal lunedì al venerdì, dalle 10 alle 16.",
  },
  en: {
    oggetto: 'Updates on the cards and packs you follow',
    titoloPush: 'Followed cards and packs',
    carta: (id: number) => `Card no. ${id}`,
    vendita: (n: string, p: string, prezzo: string, d: string) => `${n}: sold${p ? ` on ${p}` : ''} for ${prezzo} on ${d}.`,
    buyback: (n: string, p: string, prezzo: string | null, d: string) =>
      `${n}: sold back to the platform${p ? ` ${p}` : ''}${prezzo ? ` for ${prezzo}` : ''} on ${d}.`,
    ritiro: (n: string, d: string) => `${n}: redeemed as a physical card on ${d}.`,
    proprietario: (n: string, d: string) => `${n}: changed owner on ${d}.`,
    altri: (k: number) => ` Other transfers recorded: ${k}.`,
    pack: (n: string, p: string, d: string) => `${n} (${p}): new version of the rules read on ${d}.`,
    campi: { prezzo: 'Price', quota_buyback: 'Buyback percentage', finestra_buyback: 'Buyback window', distribuzione: 'Value distribution' },
    modificata: 'changed',
    nonIndicato: 'not stated',
    differenza: (n: string, pct: string, soglia: string) => `${n}: price difference between platforms of ${pct} (your threshold is ${soglia}).`,
    fonti: { vendita: 'last sale', valore_dichiarato: 'declared value' } satisfies Record<FontePrezzo, string>,
    ancora: (k: number) => `More updates: ${k}.`,
    dati: 'The data comes from the blockchain and from the public pages of the platforms. It is information only, not advice.',
    apri: 'Followed cards and packs, with the alert settings:',
    consenso: 'You are receiving this message because you follow cards or packs on HoloTally and turned on alerts in your settings.',
    aiuto:
      "If you feel that gambling is becoming a problem, Italy's national gambling helpline (Telefono Verde Nazionale, Istituto Superiore di Sanità) answers on 800 558 822: free and anonymous, Monday to Friday, 10:00 to 16:00.",
  },
} as const;

function valoreCambio(c: CambioRegola, valore: unknown, lingua: Lingua): string {
  const t = TESTI[lingua];
  if (valore === null || valore === undefined) return t.nonIndicato;
  if (c.campo === 'prezzo') return formattaUsdc(valore as number, lingua);
  if (c.campo === 'quota_buyback') return percentuale((valore as number) * 100, lingua);
  return String(valore);
}

function descriviCambio(c: CambioRegola, lingua: Lingua): string {
  const t = TESTI[lingua];
  if (c.campo === 'distribuzione') return `${t.campi.distribuzione}: ${t.modificata}`;
  return `${t.campi[c.campo]}: ${valoreCambio(c, c.prima, lingua)} → ${valoreCambio(c, c.dopo, lingua)}`;
}

/** Una riga di testo semplice per ogni evento. */
export function rigaEvento(e: EventoAvviso, lingua: Lingua): string {
  const t = TESTI[lingua];
  if (e.tipo === 'pack') {
    const cambi = e.cambi.map((c) => descriviCambio(c, lingua)).join('; ');
    return `${t.pack(e.nome, NOMI_PIATTAFORMA[e.piattaforma], formattaData(e.data, lingua))} ${cambi}.`;
  }
  const nome = e.nome?.trim() || t.carta(e.cartaId);
  if (e.tipo === 'differenza') {
    const prezzi = e.differenza.prezzi
      .map((p) => `${NOMI_PIATTAFORMA[p.piattaforma]} ${formattaUsdc(p.micro, lingua)} (${t.fonti[p.fonte]})`)
      .join(', ');
    return `${t.differenza(nome, percentuale(e.differenza.differenzaPct, lingua), percentuale(e.sogliaPct, lingua))} ${prezzi}.`;
  }
  const piattaforma = e.piattaforma ? NOMI_PIATTAFORMA[e.piattaforma] : '';
  const data = formattaData(e.data, lingua);
  const prezzo = e.prezzoMicro === null ? null : formattaUsdc(e.prezzoMicro, lingua);
  let riga: string;
  if (e.evento === 'vendita' && prezzo) riga = t.vendita(nome, piattaforma, prezzo, data);
  else if (e.evento === 'buyback') riga = t.buyback(nome, piattaforma, prezzo, data);
  else if (e.evento === 'ritiro') riga = t.ritiro(nome, data);
  else riga = t.proprietario(nome, data);
  return e.altri > 0 ? `${riga}${t.altri(e.altri)}` : riga;
}

/** Email e notifica push con tutti gli eventi di un utente. `url` null se APP_URL non è configurato. */
export function testiAvvisoSeguiti(d: { lingua: Lingua; eventi: readonly EventoAvviso[]; url: string | null }): TestiAvvisoSeguiti {
  const t = TESTI[d.lingua];
  const righe = d.eventi.slice(0, MAX_RIGHE_AVVISO).map((e) => rigaEvento(e, d.lingua));
  const resto = d.eventi.length - righe.length;
  if (resto > 0) righe.push(t.ancora(resto));
  const link = d.url ? [`${t.apri} ${d.url}`, ''] : [];
  const testo = [...righe, '', t.dati, '', ...link, '—', t.consenso, '', t.aiuto].join('\n');
  const e = escapeHtml;
  const html = `<!DOCTYPE html>
<html lang="${d.lingua}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${e(t.oggetto)}</title></head>
<body style="margin:0;padding:24px;font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;color:#1b1b1f;background:#ffffff;line-height:1.5">
<ul style="margin:0 0 16px;padding-left:20px">
${righe.map((r) => `<li style="margin:0 0 8px">${e(r)}</li>`).join('\n')}
</ul>
<p style="margin:0 0 12px;color:#46464f">${e(t.dati)}</p>
${d.url ? `<p style="margin:0 0 24px">${e(t.apri)} <a href="${e(d.url)}">${e(d.url)}</a></p>` : ''}
<hr style="border:none;border-top:1px solid #c7c5d0;margin:0 0 16px">
<p style="font-size:13px;color:#46464f;margin:0 0 8px">${e(t.consenso)}</p>
<p style="font-size:13px;color:#46464f;margin:0">${e(t.aiuto)}</p>
</body>
</html>`;
  const primo = righe[0] ?? '';
  const altri = d.eventi.length - 1;
  return {
    oggetto: t.oggetto,
    testo,
    html,
    push: { titolo: t.titoloPush, testo: altri > 0 ? `${primo} ${t.ancora(altri)}` : primo, url: d.url ?? '', tag: 'seguiti' },
  };
}
