/**
 * Avvisi su carte e pack seguiti (Pro), eseguiti da un Cron Trigger dedicato ogni 15 minuti, sfasato di
 * 7 minuti rispetto a quello dei limiti, così ogni giro ha per sé i 10 ms di CPU, le 50 richieste esterne e
 * le query D1 del piano gratuito. Rileva gli eventi dalle righe che l'indicizzatore ha già scritto in D1:
 *
 * 1. carte seguite: nuovi `passaggi_carta` (cambio di proprietario, vendita, rivendita alla piattaforma, ritiro);
 * 2. pack seguiti: nuova versione in `regole_pack` con cambi di prezzo, buyback o distribuzione (`cambiRegole`);
 * 3. differenza di prezzo tra piattaforme della stessa carta graduata oltre la soglia (`differenzaPrezzi`).
 *
 * Un solo messaggio per utente e per giro, sui canali con il consenso (email e/o push). Idempotenza: gli
 * indicatori si spostano con un confronto-e-scambio *prima* dell'invio e solo gli eventi segnati partono;
 * se nessun canale riesce la segnatura si annulla e l'evento riparte al giro dopo (l'email ha in più la
 * chiave di idempotenza di Resend). Eventi di utenti non Pro o senza consenso si consumano senza invio,
 * così un consenso dato più tardi non porta avvisi vecchi.
 */
import {
  cambiRegole,
  eventoPassaggio,
  superaSoglia,
  type DifferenzaPrezzi,
} from '@holotally/core';
import type { MittenteEmail } from '../../../supabase/functions/_shared/email.ts';
import type { Log } from '../../../supabase/functions/_shared/log.ts';
import { inviaATutte, type InvioPush } from '../../../supabase/functions/_shared/push.ts';
import { urlApp } from '../../../supabase/functions/_shared/url-app.ts';
import { valore, type Dipendenze, type Env } from '../ambiente.ts';
import {
  carteConSoglia,
  chiaveCarta,
  chiaveDifferenza,
  chiavePack,
  destinatari,
  differenzeDiPrezzo,
  eliminaIscrizionePush,
  eventiCarteSeguite,
  eventiPackSeguiti,
  iscrizioniDegliUtenti,
  segnaEventi,
  type IscrizioneDiUtente,
  type Segnature,
} from '../dati/index.ts';
import { emailDa, pushDa } from './index.ts';
import { PERCORSO_SEGUITI, testiAvvisoSeguiti, type EventoAvviso } from './testi-seguiti.ts';

/** Righe di eventi lette per tipo a ogni giro (carte, pack). Il resto resta per il giro dopo. */
export const LOTTO_EVENTI = 100;
/** Carte seguite valutate per la differenza di prezzo a ogni giro, a rotazione. */
export const LOTTO_DIFFERENZE = 25;
/** Richieste esterne al massimo per giro (email + una per iscrizione push), sotto le 50 del piano gratuito. */
export const BUDGET_RICHIESTE = 30;
const QUARTO_DORA_MS = 15 * 60 * 1000;

export interface RiepilogoSeguiti {
  /** Eventi rilevati in questo giro (carte, pack, differenze). */
  eventi: number;
  /** Utenti a cui è partito un messaggio. */
  avvisati: number;
  /** Utenti Pro con eventi ma senza consenso su alcun canale: eventi consumati senza invio. */
  senzaConsenso: number;
  /** Utenti non Pro con eventi: consumati senza invio. */
  nonPro: number;
  /** Utenti rimandati al giro dopo per il limite di richieste esterne. */
  rinviati: number;
  errori: number;
}

export interface DipendenzeSeguiti {
  db: D1Database;
  email: MittenteEmail | null;
  push: InvioPush | null;
  appUrl: string | undefined;
  log: Log;
  ora: () => Date;
  lottoEventi?: number;
  lottoDifferenze?: number;
  budgetRichieste?: number;
}

/** Un evento con la sua segnatura e, se va notificato, la riga del messaggio. */
interface Voce {
  /** Riga segnata (come le chiavi restituite da segnaEventi). */
  riga: string;
  /** Evento preciso (riga + nuovo valore), per la chiave di idempotenza dell'email. */
  chiave: string;
  avviso: EventoAvviso | null;
  segna: Partial<Segnature>;
  annulla: Partial<Segnature>;
}

function unisci(voci: readonly Voce[], campo: 'segna' | 'annulla'): Segnature {
  const s: Segnature = { carte: [], pack: [], differenze: [] };
  for (const v of voci) {
    s.carte.push(...(v[campo].carte ?? []));
    s.pack.push(...(v[campo].pack ?? []));
    s.differenze.push(...(v[campo].differenze ?? []));
  }
  return s;
}

/** Utenti in un ordine che ruota a ogni quarto d'ora: col budget esaurito non restano sempre gli stessi in coda. */
export function ordineUtenti(utenti: readonly string[], ora: Date): string[] {
  if (utenti.length === 0) return [];
  const inizio = Math.floor(ora.getTime() / QUARTO_DORA_MS) % utenti.length;
  return [...utenti.slice(inizio), ...utenti.slice(0, inizio)];
}

async function chiaveIdempotenza(utente: string, chiavi: readonly string[]): Promise<string> {
  const dati = new TextEncoder().encode(`${utente}\n${[...chiavi].sort().join('\n')}`);
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', dati));
  return `seguiti-${[...hash].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 40)}`;
}

export async function eseguiAvvisiSeguiti(d: DipendenzeSeguiti): Promise<RiepilogoSeguiti> {
  const adesso = d.ora();
  const lottoDifferenze = d.lottoDifferenze ?? LOTTO_DIFFERENZE;
  const turno = Math.floor(adesso.getTime() / QUARTO_DORA_MS);
  const [carte, pack, soglie] = await Promise.all([
    eventiCarteSeguite(d.db, d.lottoEventi ?? LOTTO_EVENTI),
    eventiPackSeguiti(d.db, d.lottoEventi ?? LOTTO_EVENTI),
    carteConSoglia(d.db, lottoDifferenze, turno * lottoDifferenze),
  ]);
  const differenze: Map<number, DifferenzaPrezzi | null> = soglie.length
    ? await differenzeDiPrezzo(d.db, soglie.map((s) => s.cartaId), adesso)
    : new Map();

  // ── Eventi per utente ──
  const perUtente = new Map<string, Voce[]>();
  const aggiungi = (utente: string, v: Voce) => (perUtente.get(utente) ?? perUtente.set(utente, []).get(utente)!).push(v);

  for (const e of carte) {
    const segna = { carte: [{ utente: e.utente, cartaId: e.cartaId, da: e.visto, a: e.ultimo }] };
    const annulla = { carte: [{ utente: e.utente, cartaId: e.cartaId, da: e.ultimo, a: e.visto }] };
    aggiungi(e.utente, {
      riga: chiaveCarta(e.utente, e.cartaId),
      chiave: `${chiaveCarta(e.utente, e.cartaId)}|${e.ultimo}`,
      avviso: {
        tipo: 'carta', cartaId: e.cartaId, nome: e.nome, evento: eventoPassaggio(e.tipo, e.prezzoMicro), piattaforma: e.piattaforma,
        prezzoMicro: e.prezzoMicro, data: e.data, altri: e.numero - 1,
      },
      segna,
      annulla,
    });
  }
  for (const e of pack) {
    const cambi = e.precedente ? cambiRegole(e.precedente, e.nuova) : [];
    aggiungi(e.utente, {
      riga: chiavePack(e.utente, e.piattaforma, e.packSlug),
      chiave: `${chiavePack(e.utente, e.piattaforma, e.packSlug)}|${e.attuale}`,
      // Nessuna versione vista o nessun cambio rilevante: si segna come vista senza avviso.
      avviso: cambi.length ? { tipo: 'pack', piattaforma: e.piattaforma, nome: e.nome, data: e.lettoIl, cambi } : null,
      segna: { pack: [{ utente: e.utente, piattaforma: e.piattaforma, packSlug: e.packSlug, da: e.vista, a: e.attuale }] },
      annulla: { pack: [{ utente: e.utente, piattaforma: e.piattaforma, packSlug: e.packSlug, da: e.attuale, a: e.vista }] },
    });
  }
  let cambiDifferenza = 0;
  for (const s of soglie) {
    const differenza = differenze.get(s.cartaId) ?? null;
    const sopra = superaSoglia(differenza, s.sogliaPct);
    if (sopra === s.avvisata) continue; // Nessun passaggio di stato: niente da fare.
    cambiDifferenza++;
    aggiungi(s.utente, {
      riga: chiaveDifferenza(s.utente, s.cartaId),
      chiave: `${chiaveDifferenza(s.utente, s.cartaId)}|${differenza?.differenzaPct ?? ''}`,
      // Tornata sotto la soglia: si riarma l'avviso senza inviare nulla.
      avviso: sopra && differenza ? { tipo: 'differenza', cartaId: s.cartaId, nome: s.nome, differenza, sogliaPct: s.sogliaPct } : null,
      segna: { differenze: [{ utente: s.utente, cartaId: s.cartaId, da: s.avvisata, a: sopra }] },
      annulla: { differenze: [{ utente: s.utente, cartaId: s.cartaId, da: sopra, a: s.avvisata }] },
    });
  }

  const riepilogo: RiepilogoSeguiti = {
    eventi: carte.length + pack.length + cambiDifferenza, avvisati: 0, senzaConsenso: 0, nonPro: 0, rinviati: 0, errori: 0,
  };
  if (perUtente.size === 0) return riepilogo;

  // ── Destinatari e canali, entro il budget di richieste esterne ──
  const utenti = ordineUtenti([...perUtente.keys()].sort(), adesso);
  const info = await destinatari(d.db, utenti);
  const daNotificare = utenti.filter((u) => info.get(u)?.piano === 'pro' && perUtente.get(u)!.some((v) => v.avviso));
  const iscrizioni = new Map<string, IscrizioneDiUtente[]>();
  if (d.push) {
    const conPush = daNotificare.filter((u) => info.get(u)?.consensoPush);
    for (const i of await iscrizioniDegliUtenti(d.db, conPush)) (iscrizioni.get(i.utente) ?? iscrizioni.set(i.utente, []).get(i.utente)!).push(i);
  }

  let budget = d.budgetRichieste ?? BUDGET_RICHIESTE;
  const silenziosi: Voce[] = [];
  const invii: { utente: string; voci: Voce[]; email: boolean; push: IscrizioneDiUtente[] }[] = [];
  for (const utente of utenti) {
    const voci = perUtente.get(utente)!;
    const dest = info.get(utente);
    if (!dest || dest.piano !== 'pro') {
      riepilogo.nonPro++;
      silenziosi.push(...voci);
      continue;
    }
    if (!voci.some((v) => v.avviso)) {
      silenziosi.push(...voci);
      continue;
    }
    const email = Boolean(d.email && dest.consensoEmail && dest.email);
    const push = dest.consensoPush && d.push ? (iscrizioni.get(utente) ?? []) : [];
    if (!email && push.length === 0) {
      riepilogo.senzaConsenso++;
      silenziosi.push(...voci);
      continue;
    }
    const costo = (email ? 1 : 0) + push.length;
    if (costo > budget) {
      riepilogo.rinviati++;
      continue; // Indicatori fermi: l'evento resta per il giro dopo.
    }
    budget -= costo;
    invii.push({ utente, voci, email, push });
  }

  // ── Segnatura (compare-and-swap) di tutti gli eventi del giro in un solo batch ──
  const segnate = await segnaEventi(d.db, unisci([...silenziosi, ...invii.flatMap((i) => i.voci)], 'segna'));

  let url: string | null = null;
  try {
    url = urlApp(d.appUrl, PERCORSO_SEGUITI);
  } catch {
    url = null;
  }

  const daAnnullare: Voce[] = [];
  for (const invio of invii) {
    const proprie = invio.voci.filter((v) => segnate.has(v.riga));
    const avvisi = proprie.flatMap((v) => (v.avviso ? [v.avviso] : []));
    if (avvisi.length === 0) continue; // Già segnati da un altro giro.
    const dest = info.get(invio.utente)!;
    const testi = testiAvvisoSeguiti({ lingua: dest.lingua, eventi: avvisi, url });
    let riuscito = false;
    if (invio.email && d.email && dest.email) {
      try {
        await d.email.invia({
          a: dest.email, oggetto: testi.oggetto, testo: testi.testo, html: testi.html,
          idempotenza: await chiaveIdempotenza(invio.utente, proprie.map((v) => v.chiave)),
        });
        riuscito = true;
      } catch (e) {
        d.log.errore('avviso_seguiti_non_inviato', { canale: 'email', tipo: e instanceof Error ? e.name : 'sconosciuto' });
      }
    }
    if (invio.push.length && d.push) {
      const esito = await inviaATutte(d.push, invio.push, JSON.stringify(testi.push), (id) => eliminaIscrizionePush(d.db, id));
      if (esito.scadute) d.log.info('iscrizioni_scadute_eliminate', { numero: esito.scadute });
      if (esito.inviate > 0) riuscito = true;
      else d.log.errore('avviso_seguiti_non_inviato', { canale: 'push', motivo: 'nessuna_iscrizione_raggiunta' });
    }
    if (riuscito) riepilogo.avvisati++;
    else {
      riepilogo.errori++;
      daAnnullare.push(...proprie);
    }
  }
  // Nessun canale riuscito: gli indicatori tornano indietro e l'evento riparte al giro dopo.
  if (daAnnullare.length) await segnaEventi(d.db, unisci(daAnnullare, 'annulla'));
  return riepilogo;
}

/** Giro del Cron Trigger con i servizi configurati nell'ambiente. */
export async function eseguiAvvisiSeguitiDaEnv(env: Env, d: Dipendenze, log: Log): Promise<RiepilogoSeguiti> {
  const riepilogo = await eseguiAvvisiSeguiti({
    db: env.DB,
    email: emailDa(env, d),
    push: await pushDa(env, d, log),
    appUrl: valore(env, 'APP_URL'),
    log,
    ora: d.ora,
  });
  log.info('avvisi_seguiti_completati', { ...riepilogo });
  return riepilogo;
}
