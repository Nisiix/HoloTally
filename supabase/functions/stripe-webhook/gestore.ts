/**
 * POST stripe-webhook (senza JWT, autenticato dalla firma Stripe-Signature)
 * Aggiorna la tabella abbonamenti con checkout.session.completed e customer.subscription.created|updated|deleted.
 * Lo stato si rilegge da Stripe quando la chiave è disponibile, così l'ordine di arrivo degli eventi non conta;
 * ogni scrittura imposta valori assoluti, quindi ripetere un evento non cambia il risultato.
 */
import type { ConfigCors } from '../_shared/cors.ts';
import { ErroreApi, gestisci } from '../_shared/http.ts';
import type { Log } from '../_shared/log.ts';
import { verificaFirmaWebhook, type ClientStripe } from '../_shared/stripe.ts';
import { eUuid } from '../_shared/validazione.ts';

export const MAX_BYTE_EVENTO = 512 * 1024;

export interface DatiAbbonamento {
  stato: string;
  intervallo: 'mese' | 'anno' | null;
  scadenza: string | null;
  stripeCustomer: string | null;
  stripeSubscription: string;
  /** Vero se l'abbonamento ha avuto una prova: il repository non lo riporta mai a falso. */
  provaUsata: boolean;
}

export interface RepoWebhook {
  utenteDaCliente(cliente: string): Promise<string | null>;
  aggiornaAbbonamento(utente: string, dati: DatiAbbonamento): Promise<void>;
  salvaCliente(utente: string, cliente: string): Promise<void>;
}

export interface DipendenzeStripeWebhook {
  cors: ConfigCors;
  log: Log;
  segreto: string | undefined;
  stripe: ClientStripe | null;
  repo: RepoWebhook;
  ora?: () => Date;
}

interface Sottoscrizione {
  id: string;
  customer: string | { id: string } | null;
  status: string;
  metadata?: Record<string, string> | null;
  trial_start?: number | null;
  trial_end?: number | null;
  current_period_end?: number | null;
  items?: { data?: { current_period_end?: number | null; price?: { recurring?: { interval?: string } | null } }[] };
}

interface SessioneCheckout {
  mode?: string;
  client_reference_id?: string | null;
  metadata?: Record<string, string> | null;
  customer?: string | { id: string } | null;
  subscription?: string | { id: string } | null;
}

const EVENTI_SOTTOSCRIZIONE = ['customer.subscription.created', 'customer.subscription.updated', 'customer.subscription.deleted'];

const idDi = (v: string | { id: string } | null | undefined): string | null => (typeof v === 'string' ? v : v?.id ?? null);

/** Dalla versione API 2025-03-31 la fine del periodo sta sulle voci dell'abbonamento, non più sull'abbonamento. */
function finePeriodo(s: Sottoscrizione): string | null {
  const voci = (s.items?.data ?? []).map((v) => v.current_period_end).filter((x): x is number => typeof x === 'number');
  const secondi = typeof s.current_period_end === 'number' ? s.current_period_end : voci.length ? Math.max(...voci) : null;
  return secondi === null ? null : new Date(secondi * 1000).toISOString();
}

function intervallo(s: Sottoscrizione): 'mese' | 'anno' | null {
  const i = s.items?.data?.[0]?.price?.recurring?.interval;
  return i === 'month' ? 'mese' : i === 'year' ? 'anno' : null;
}

export function datiAbbonamento(s: Sottoscrizione): DatiAbbonamento {
  return {
    stato: s.status,
    intervallo: intervallo(s),
    scadenza: finePeriodo(s),
    stripeCustomer: idDi(s.customer),
    stripeSubscription: s.id,
    provaUsata: Boolean(s.trial_start || s.trial_end),
  };
}

export function creaGestoreStripeWebhook(d: DipendenzeStripeWebhook) {
  const ora = d.ora ?? (() => new Date());

  function statoAttuale(id: string, dallEvento: Sottoscrizione | null): Promise<Sottoscrizione> {
    if (!d.stripe) {
      return dallEvento ? Promise.resolve(dallEvento) : Promise.reject(new ErroreApi('servizio_non_configurato'));
    }
    return d.stripe.richiesta<Sottoscrizione>('GET', `/v1/subscriptions/${encodeURIComponent(id)}`);
  }

  async function applica(utente: string, s: Sottoscrizione, tipo: string): Promise<void> {
    const dati = datiAbbonamento(s);
    await d.repo.aggiornaAbbonamento(utente, dati);
    d.log.info('abbonamento_aggiornato', { tipo, stato: dati.stato, intervallo: dati.intervallo });
  }

  async function checkoutCompletato(sessione: SessioneCheckout): Promise<void> {
    if (sessione.mode !== 'subscription') return;
    const candidato = sessione.client_reference_id ?? sessione.metadata?.utente;
    if (!eUuid(candidato)) {
      d.log.avviso('checkout_senza_utente');
      return;
    }
    const sottoscrizione = idDi(sessione.subscription);
    const cliente = idDi(sessione.customer);
    if (sottoscrizione) await applica(candidato, await statoAttuale(sottoscrizione, null), 'checkout.session.completed');
    else if (cliente) await d.repo.salvaCliente(candidato, cliente);
  }

  async function sottoscrizioneCambiata(evento: Sottoscrizione, tipo: string): Promise<void> {
    const s = await statoAttuale(evento.id, evento);
    const daMetadati = s.metadata?.utente ?? evento.metadata?.utente;
    const cliente = idDi(s.customer);
    const utente = eUuid(daMetadati) ? daMetadati : cliente ? await d.repo.utenteDaCliente(cliente) : null;
    if (!utente) {
      d.log.avviso('abbonamento_senza_utente', { tipo });
      return;
    }
    await applica(utente, s, tipo);
  }

  return gestisci({ metodi: ['POST'], cors: d.cors, log: d.log }, async (req) => {
    if (!d.segreto) throw new ErroreApi('servizio_non_configurato');
    const corpo = await req.text();
    if (corpo.length > MAX_BYTE_EVENTO) throw new ErroreApi('input_non_valido');
    const valida = await verificaFirmaWebhook(corpo, req.headers.get('Stripe-Signature'), d.segreto, Math.floor(ora().getTime() / 1000));
    if (!valida) throw new ErroreApi('firma_non_valida');

    let evento: { type?: string; data?: { object?: unknown } };
    try {
      evento = JSON.parse(corpo);
    } catch {
      throw new ErroreApi('input_non_valido');
    }
    const tipo = evento.type ?? '';
    const oggetto = evento.data?.object;
    if (tipo === 'checkout.session.completed') await checkoutCompletato(oggetto as SessioneCheckout);
    else if (EVENTI_SOTTOSCRIZIONE.includes(tipo)) await sottoscrizioneCambiata(oggetto as Sottoscrizione, tipo);
    else d.log.info('evento_ignorato', { tipo });
    return { ricevuto: true };
  });
}
