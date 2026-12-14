/**
 * Accesso ai dati (pattern Repository): le pagine non conoscono le tabelle né supabase-js.
 * Tutte le letture passano dalla chiave pubblicabile e dalla sicurezza a livello di riga.
 */
import type { CanaleAvviso, FamigliaIndirizzo, Limite, Movimento, PeriodoLimite, Piano, Piattaforma } from '@holotally/core';
import { controlla, ErroreServizio } from './errori.ts';
import { supabase } from './supabase.ts';
import {
  aAbbonamento,
  aCarta,
  aLimite,
  aMovimenti,
  aPassaggio,
  aPreferenze,
  aRegola,
  aTabellaCambi,
  aTariffa,
  aWallet,
  type Abbonamento,
  type Carta,
  type PassaggioCarta,
  type Preferenze,
  type RegolaPack,
  type Riga,
  type TariffaRitiroRiga,
  type WalletUtente,
} from './modelli.ts';

const PAGINA = 1000;

/** Legge tutte le righe di una query a blocchi, oltre il limite di righe per risposta. */
async function leggiTutto(
  query: (da: number, a: number) => PromiseLike<{ data: Riga[] | null; error: unknown }>,
): Promise<Riga[]> {
  const tutte: Riga[] = [];
  for (let da = 0; ; da += PAGINA) {
    const blocco = controlla(await query(da, da + PAGINA - 1)) ?? [];
    tutte.push(...blocco);
    if (blocco.length < PAGINA) return tutte;
  }
}

// ── Impostazioni e piano ──

export async function leggiProAttivo(): Promise<boolean> {
  const db = await supabase();
  const r = controlla(
    await db.from('impostazioni').select('valore').eq('chiave', 'pro_attivo').maybeSingle(),
  ) as Riga | null;
  return r?.valore === true || r?.valore === 'true';
}

export async function leggiPiano(): Promise<Piano> {
  const db = await supabase();
  const piano = controlla(await db.rpc('piano_utente'));
  return piano === 'pro' ? 'pro' : 'free';
}

export async function leggiAbbonamento(): Promise<Abbonamento | null> {
  const db = await supabase();
  const r = controlla(await db.from('abbonamenti').select('*').maybeSingle()) as Riga | null;
  return aAbbonamento(r);
}

export async function avviaProva(): Promise<string> {
  const db = await supabase();
  return String(controlla(await db.rpc('avvia_prova')));
}

export async function esportaDati(): Promise<unknown> {
  const db = await supabase();
  return controlla(await db.rpc('esporta_dati'));
}

// ── Cambi ──

/** Cambi dal giorno indicato (o tutti), con l'ultimo giorno precedente per coprire l'inizio. */
export async function leggiCambi(dal?: string): Promise<Map<string, number>> {
  const db = await supabase();
  const righe = await leggiTutto((da, a) => {
    let q = db.from('cambi_eur').select('giorno, eur_per_usd').order('giorno', { ascending: true });
    if (dal) q = q.gte('giorno', dal.slice(0, 10));
    return q.range(da, a) as unknown as PromiseLike<{ data: Riga[] | null; error: unknown }>;
  });
  if (dal) {
    const prima = controlla(
      await db.from('cambi_eur').select('giorno, eur_per_usd').lt('giorno', dal.slice(0, 10)).order('giorno', { ascending: false }).limit(1),
    ) as Riga[] | null;
    righe.unshift(...(prima ?? []));
  }
  const tabella = aTabellaCambi(righe);
  if (tabella.size === 0) throw new ErroreServizio('cambi_mancanti');
  return tabella;
}

// ── Wallet ──

export async function elencaWallet(): Promise<WalletUtente[]> {
  const db = await supabase();
  const righe = controlla(await db.from('wallet_utente').select('*').order('creato')) as Riga[] | null;
  return (righe ?? []).map(aWallet);
}

export async function aggiungiWalletSolaLettura(
  famiglia: FamigliaIndirizzo,
  indirizzo: string,
  etichetta: string | null,
): Promise<WalletUtente> {
  const db = await supabase();
  const r = controlla(
    await db
      .from('wallet_utente')
      .insert({ famiglia, indirizzo, etichetta, stato: 'sola_lettura' })
      .select('*')
      .single(),
  ) as Riga;
  return aWallet(r);
}

export async function rinominaWallet(id: string, etichetta: string | null): Promise<void> {
  const db = await supabase();
  controlla(await db.from('wallet_utente').update({ etichetta }).eq('id', id));
}

export async function rimuoviWallet(id: string): Promise<void> {
  const db = await supabase();
  controlla(await db.from('wallet_utente').delete().eq('id', id));
}

// ── Movimenti ──

/** Movimenti dei wallet dell'utente (la sicurezza per riga limita già ai propri e, nel Free, a 12 mesi). */
export async function leggiMovimenti(dal?: string, al?: string): Promise<Movimento[]> {
  const db = await supabase();
  const righe = await leggiTutto((da, a) => {
    let q = db.from('movimenti').select('*').order('data', { ascending: true });
    if (dal) q = q.gte('data', dal);
    if (al) q = q.lt('data', al);
    return q.range(da, a) as unknown as PromiseLike<{ data: Riga[] | null; error: unknown }>;
  });
  return aMovimenti(righe);
}

// ── Carte ──

export async function carteDiProprietari(indirizzi: readonly string[]): Promise<Carta[]> {
  if (indirizzi.length === 0) return [];
  const db = await supabase();
  const righe = controlla(
    await db.from('carte').select('*').in('proprietario', [...indirizzi]).order('nome'),
  ) as Riga[] | null;
  return (righe ?? []).map(aCarta);
}

export async function leggiCarta(id: number): Promise<Carta | null> {
  const db = await supabase();
  const r = controlla(await db.from('carte').select('*').eq('id', id).maybeSingle()) as Riga | null;
  return r ? aCarta(r) : null;
}

export async function passaggiCarta(id: number): Promise<PassaggioCarta[]> {
  const db = await supabase();
  const righe = controlla(
    await db.from('passaggi_carta').select('*').eq('carta_id', id).order('data', { ascending: false }),
  ) as Riga[] | null;
  return (righe ?? []).map(aPassaggio);
}

export async function carteConCertificato(certificato: string): Promise<Carta[]> {
  const db = await supabase();
  const righe = controlla(
    await db.from('carte').select('*').eq('certificato', certificato).order('piattaforma'),
  ) as Riga[] | null;
  return (righe ?? []).map(aCarta);
}

// ── Regole dei pack ──

export async function leggiRegole(): Promise<RegolaPack[]> {
  const db = await supabase();
  const righe = await leggiTutto(
    (da, a) =>
      db.from('regole_pack').select('*').order('letto_il', { ascending: false }).range(da, a) as unknown as PromiseLike<{
        data: Riga[] | null;
        error: unknown;
      }>,
  );
  return righe.map(aRegola);
}

export async function regolaAttuale(piattaforma: Piattaforma, packSlug: string): Promise<RegolaPack | null> {
  const db = await supabase();
  const righe = controlla(
    await db
      .from('regole_pack')
      .select('*')
      .eq('piattaforma', piattaforma)
      .eq('pack_slug', packSlug)
      .order('letto_il', { ascending: false })
      .limit(1),
  ) as Riga[] | null;
  const prima = righe?.[0];
  return prima ? aRegola(prima) : null;
}

// ── Tariffe di ritiro ──

export async function leggiTariffe(): Promise<TariffaRitiroRiga[]> {
  const db = await supabase();
  const righe = controlla(
    await db.from('tariffe_ritiro').select('*').eq('paese', 'IT').order('valido_dal', { ascending: false }),
  ) as Riga[] | null;
  // Una sola tariffa per piattaforma: la più recente.
  const viste = new Set<string>();
  return (righe ?? []).map(aTariffa).filter((t) => (viste.has(t.piattaforma) ? false : (viste.add(t.piattaforma), true)));
}

// ── Limiti ──

export async function elencaLimiti(): Promise<Limite[]> {
  const db = await supabase();
  const righe = controlla(await db.from('limiti').select('*').order('creato')) as Riga[] | null;
  return (righe ?? []).map(aLimite);
}

export interface DatiLimite {
  periodo: PeriodoLimite;
  piattaforma: Piattaforma | null;
  importoEur: number;
  canale: CanaleAvviso;
  attivo: boolean;
}

function rigaLimite(d: DatiLimite): Riga {
  return { periodo: d.periodo, piattaforma: d.piattaforma, importo_eur: d.importoEur, canale: d.canale, attivo: d.attivo };
}

export async function creaLimite(d: DatiLimite): Promise<void> {
  const db = await supabase();
  controlla(await db.from('limiti').insert(rigaLimite(d)));
}

export async function aggiornaLimite(id: string, d: DatiLimite): Promise<void> {
  const db = await supabase();
  controlla(await db.from('limiti').update(rigaLimite(d)).eq('id', id));
}

export async function eliminaLimite(id: string): Promise<void> {
  const db = await supabase();
  controlla(await db.from('limiti').delete().eq('id', id));
}

// ── Preferenze e notifiche push ──

export async function leggiPreferenze(): Promise<Preferenze> {
  const db = await supabase();
  const r = controlla(await db.from('preferenze').select('*').maybeSingle()) as Riga | null;
  return aPreferenze(r);
}

export async function salvaPreferenze(p: Preferenze): Promise<void> {
  const db = await supabase();
  const { data } = await db.auth.getUser();
  if (!data.user) throw new ErroreServizio('non_autenticato');
  controlla(
    await db.from('preferenze').upsert({
      utente: data.user.id,
      lingua: p.lingua,
      consenso_email: p.consensoEmail,
      consenso_push: p.consensoPush,
      aggiornato: new Date().toISOString(),
    }),
  );
}

export interface DatiIscrizionePush {
  endpoint: string;
  p256dh: string;
  auth: string;
}

export async function salvaIscrizionePush(d: DatiIscrizionePush): Promise<void> {
  const db = await supabase();
  controlla(await db.from('iscrizioni_push').upsert(d, { onConflict: 'endpoint' }));
}

export async function rimuoviIscrizionePush(endpoint: string): Promise<void> {
  const db = await supabase();
  controlla(await db.from('iscrizioni_push').delete().eq('endpoint', endpoint));
}
