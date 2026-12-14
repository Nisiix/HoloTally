/**
 * POST avvisi (solo server: Authorization: Bearer <chiave di servizio interna del Worker>)
 * Per ogni limite attivo calcola la spesa del periodo e, se va avvisato, invia l'avviso sul canale scelto
 * solo con il consenso dell'utente; poi aggiorna ultimo_avviso. Pensata per un job pianificato.
 */
import {
  inizioPeriodo,
  spesaDal,
  valutaLimite,
  type Limite,
  type Lingua,
  type Movimento,
  type TabellaCambi,
} from '@holotally/core';
import { urlApp } from '../_shared/url-app.ts';
import { eChiaveServizio } from '../_shared/auth.ts';
import type { ConfigCors } from '../_shared/cors.ts';
import type { MittenteEmail } from '../_shared/email.ts';
import { ErroreApi, gestisci } from '../_shared/http.ts';
import type { Log } from '../_shared/log.ts';
import { inviaATutte, type InvioPush, type IscrizionePush } from '../_shared/push.ts';
import { testiAvviso } from './testi.ts';

export const PERCORSO_LIMITI = '/app/limiti';
/** Giorni di cambi letti prima dell'inizio del periodo: coprono fine settimana e festivi senza quotazione BCE. */
const GIORNI_CAMBI_PRIMA = 10;

export interface LimiteAttivo extends Limite {
  utente: string;
}

export interface Preferenze {
  lingua: Lingua;
  consensoEmail: boolean;
  consensoPush: boolean;
}

export interface RepoAvvisi {
  limitiAttivi(): Promise<LimiteAttivo[]>;
  walletDegliUtenti(utenti: string[]): Promise<{ utente: string; indirizzo: string }[]>;
  /** Solo acquisti di pack (gli unici che contano nella spesa) dei wallet indicati, dalla data indicata. */
  acquistiDal(indirizzi: string[], dal: Date): Promise<Movimento[]>;
  cambiDal(dal: Date): Promise<TabellaCambi>;
  preferenze(utenti: string[]): Promise<Map<string, Preferenze>>;
  emailUtente(utente: string): Promise<string | null>;
  iscrizioniPush(utente: string): Promise<IscrizionePush[]>;
  eliminaIscrizione(id: string): Promise<void>;
  segnaAvvisato(limite: string, quando: string): Promise<void>;
}

export interface DipendenzeAvvisi {
  cors: ConfigCors;
  log: Log;
  chiaveServizio: string | undefined;
  repo: RepoAvvisi;
  email: MittenteEmail | null;
  push: InvioPush | null;
  appUrl: string | undefined;
  ora?: () => Date;
}

const PREFERENZE_PREDEFINITE: Preferenze = { lingua: 'it', consensoEmail: false, consensoPush: false };

type Esito = 'avvisato' | 'non_serve' | 'senza_consenso';

class AvvisoNonInviato extends Error {
  constructor(motivo: string) {
    super(motivo);
    this.name = 'AvvisoNonInviato';
  }
}

export function creaGestoreAvvisi(d: DipendenzeAvvisi) {
  const ora = d.ora ?? (() => new Date());

  async function invia(l: LimiteAttivo, testi: ReturnType<typeof testiAvviso>, chiave: string): Promise<void> {
    if (l.canale === 'email') {
      if (!d.email) throw new AvvisoNonInviato('email_non_configurata');
      const indirizzo = await d.repo.emailUtente(l.utente);
      if (!indirizzo) throw new AvvisoNonInviato('email_assente');
      await d.email.invia({ a: indirizzo, oggetto: testi.oggetto, testo: testi.testo, html: testi.html, idempotenza: chiave });
      return;
    }
    if (!d.push) throw new AvvisoNonInviato('push_non_configurato');
    const esito = await inviaATutte(d.push, await d.repo.iscrizioniPush(l.utente), JSON.stringify(testi.push), (id) => d.repo.eliminaIscrizione(id));
    if (esito.scadute) d.log.info('iscrizioni_scadute_eliminate', { numero: esito.scadute });
    if (esito.inviate === 0) throw new AvvisoNonInviato('nessuna_iscrizione_raggiunta');
  }

  async function valutaEInvia(l: LimiteAttivo, movimenti: Movimento[], cambi: TabellaCambi, pref: Preferenze, adesso: Date): Promise<Esito> {
    const inizio = inizioPeriodo(l.periodo, adesso);
    const stato = valutaLimite(l, movimenti.length ? spesaDal(movimenti, cambi, inizio, l.piattaforma) : 0, adesso);
    if (!stato.daAvvisare) return 'non_serve';
    const consenso = l.canale === 'email' ? pref.consensoEmail : pref.consensoPush;
    if (!consenso) return 'senza_consenso';
    const testi = testiAvviso({
      lingua: pref.lingua,
      periodo: l.periodo,
      inizio,
      importoEur: l.importoEur,
      spesoEur: stato.spesoEur,
      piattaforma: l.piattaforma,
      urlLimiti: urlApp(d.appUrl, PERCORSO_LIMITI),
      tag: `limite-${l.id}`,
    });
    await invia(l, testi, `limite-${l.id}-${inizio.toISOString()}`);
    await d.repo.segnaAvvisato(l.id, adesso.toISOString());
    return 'avvisato';
  }

  return gestisci({ metodi: ['POST'], cors: d.cors, log: d.log }, async (req) => {
    if (!eChiaveServizio(req, d.chiaveServizio)) throw new ErroreApi('non_autenticato');
    const adesso = ora();
    const limiti = (await d.repo.limitiAttivi()).filter((l) => l.attivo);
    const riepilogo = { limiti: limiti.length, avvisati: 0, senzaConsenso: 0, errori: 0 };
    if (limiti.length === 0) return riepilogo;

    const utenti = [...new Set(limiti.map((l) => l.utente))];
    const wallet = await d.repo.walletDegliUtenti(utenti);
    const indirizziDi = new Map<string, Set<string>>();
    for (const w of wallet) (indirizziDi.get(w.utente) ?? indirizziDi.set(w.utente, new Set()).get(w.utente)!).add(w.indirizzo);

    const dal = new Date(Math.min(...limiti.map((l) => inizioPeriodo(l.periodo, adesso).getTime())));
    const indirizzi = [...new Set(wallet.map((w) => w.indirizzo))];
    const [movimenti, cambi, preferenze] = await Promise.all([
      indirizzi.length ? d.repo.acquistiDal(indirizzi, dal) : Promise.resolve([]),
      d.repo.cambiDal(new Date(dal.getTime() - GIORNI_CAMBI_PRIMA * 86_400_000)),
      d.repo.preferenze(utenti),
    ]);

    for (const l of limiti) {
      const propri = indirizziDi.get(l.utente) ?? new Set<string>();
      try {
        const esito = await valutaEInvia(l, movimenti.filter((m) => propri.has(m.wallet)), cambi, preferenze.get(l.utente) ?? PREFERENZE_PREDEFINITE, adesso);
        if (esito === 'avvisato') riepilogo.avvisati++;
        else if (esito === 'senza_consenso') riepilogo.senzaConsenso++;
      } catch (e) {
        riepilogo.errori++;
        d.log.errore('avviso_non_inviato', { canale: l.canale, motivo: e instanceof AvvisoNonInviato ? e.message : e instanceof Error ? e.name : 'sconosciuto' });
      }
    }
    d.log.info('avvisi_completati', riepilogo);
    return riepilogo;
  });
}
