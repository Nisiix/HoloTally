/**
 * Repository Supabase dell'indicizzatore (chiave service role, solo lato server).
 * Le scritture usano upsert sulle chiavi univoche dello schema, quindi rieseguire un lavoro
 * non duplica nulla. Ogni errore del database viene propagato.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { pianoEffettivo, type Chain, type IndirizzoPiattaforma, type Movimento, type Piano, type Piattaforma } from '@holotally/core';
import { separaRifCarta } from '../carte-rif.ts';
import { passaggioDaMovimento } from './passaggi.ts';
import type {
  CambioGiorno, CartaDaAggiornare, ControlloTotale, DatiCarta, NuovaRegola, RepositoryIndicizzatore, SorgenteRegole, StatoIndirizzo,
} from './tipi.ts';

export class ErroreDatabase extends Error {
  constructor(operazione: string, messaggio: string) {
    super(`${operazione}: ${messaggio}`);
    this.name = 'ErroreDatabase';
  }
}

const LOTTO = 500;
const PAGINA = 1000;

interface Esito<T> { data: T | null; error: { message: string } | null }

function controlla<T>(operazione: string, r: Esito<T>): T {
  if (r.error) throw new ErroreDatabase(operazione, r.error.message);
  return r.data as T;
}

function aLotti<T>(righe: readonly T[], dimensione = LOTTO): T[][] {
  const lotti: T[][] = [];
  for (let i = 0; i < righe.length; i += dimensione) lotti.push(righe.slice(i, i + dimensione));
  return lotti;
}

interface RigaStato {
  chain: Chain; indirizzo: string; ultimo_cursore: string | null; storico_completo: boolean; ultima_lettura: string | null;
  prossima_lettura: string; errori_consecutivi: number; ultimo_errore: string | null;
}

export class RepositorySupabase implements RepositoryIndicizzatore {
  readonly #db: SupabaseClient;

  constructor(db: SupabaseClient) {
    this.#db = db;
  }

  /** Legge tutte le righe di una query paginando (PostgREST limita le righe per risposta). */
  async #tutte<T>(operazione: string, query: (da: number, a: number) => PromiseLike<Esito<T[]>>): Promise<T[]> {
    const righe: T[] = [];
    for (let da = 0; ; da += PAGINA) {
      const pagina = controlla(operazione, await query(da, da + PAGINA - 1)) ?? [];
      righe.push(...pagina);
      if (pagina.length < PAGINA) return righe;
    }
  }

  // ───────── Registro ─────────
  async caricaRegistro(): Promise<IndirizzoPiattaforma[]> {
    const righe = await this.#tutte<Record<string, string | null>>('registro', (da, a) =>
      this.#db.from('indirizzi_piattaforma').select('piattaforma,chain,indirizzo,ruolo,valido_da,valido_a,fonte').order('id').range(da, a));
    return righe.map((r) => ({
      piattaforma: r.piattaforma as Piattaforma, chain: r.chain as Chain, indirizzo: r.indirizzo!,
      ruolo: r.ruolo as IndirizzoPiattaforma['ruolo'], validoDa: r.valido_da ?? null, validoA: r.valido_a ?? null, fonte: r.fonte!,
    }));
  }

  async salvaIndirizzi(voci: readonly IndirizzoPiattaforma[]): Promise<void> {
    for (const lotto of aLotti(voci)) {
      controlla('salva_indirizzi', await this.#db.from('indirizzi_piattaforma').upsert(
        lotto.map((v) => ({ piattaforma: v.piattaforma, chain: v.chain, indirizzo: v.indirizzo, ruolo: v.ruolo, valido_da: v.validoDa, valido_a: v.validoA, fonte: v.fonte })),
        { onConflict: 'piattaforma,chain,indirizzo,ruolo', ignoreDuplicates: true },
      ));
    }
  }

  // ───────── Movimenti, carte e passaggi ─────────
  async #idCarte(movimenti: readonly Movimento[]): Promise<Map<string, number>> {
    const carte = new Map<string, { piattaforma: Piattaforma; chain: Chain; contratto: string; token_id: string }>();
    for (const m of movimenti) {
      if (!m.cartaRif) continue;
      const { contratto, tokenId } = separaRifCarta(m.chain, m.cartaRif);
      carte.set(`${m.chain}|${contratto}|${tokenId}`, { piattaforma: m.piattaforma, chain: m.chain, contratto, token_id: tokenId });
    }
    const ids = new Map<string, number>();
    if (carte.size === 0) return ids;
    // Lotti piccoli: gli elenchi finiscono nell'URL della lettura degli id.
    for (const lotto of aLotti([...carte.values()], 100)) {
      controlla('salva_carte', await this.#db.from('carte').upsert(lotto, { onConflict: 'chain,contratto,token_id', ignoreDuplicates: true }));
      for (const chain of new Set(lotto.map((c) => c.chain))) {
        const della = lotto.filter((c) => c.chain === chain);
        const righe = controlla('leggi_carte', await this.#db.from('carte').select('id,chain,contratto,token_id').eq('chain', chain)
          .in('contratto', [...new Set(della.map((c) => c.contratto))]).in('token_id', [...new Set(della.map((c) => c.token_id))])) as
          Array<{ id: number; chain: Chain; contratto: string; token_id: string }>;
        for (const r of righe ?? []) ids.set(`${r.chain}|${r.contratto}|${r.token_id}`, r.id);
      }
    }
    return ids;
  }

  async salvaMovimenti(movimenti: readonly Movimento[]): Promise<void> {
    if (movimenti.length === 0) return;
    const ids = await this.#idCarte(movimenti);
    const idDi = (m: Movimento) => {
      if (!m.cartaRif) return null;
      const { contratto, tokenId } = separaRifCarta(m.chain, m.cartaRif);
      return ids.get(`${m.chain}|${contratto}|${tokenId}`) ?? null;
    };
    for (const lotto of aLotti(movimenti)) {
      controlla('salva_movimenti', await this.#db.from('movimenti').upsert(lotto.map((m) => ({
        chain: m.chain, tx: m.tx, indice_evento: m.indiceEvento, data: m.data, wallet: m.wallet, piattaforma: m.piattaforma,
        tipo: m.tipo, importo_micro: m.importoMicro, token: m.token, stimato: m.stimato, carta_id: idDi(m), controparte: m.controparte ?? null,
      })), { onConflict: 'chain,tx,indice_evento,wallet' }));
    }
    const passaggi = new Map<string, Record<string, unknown>>();
    for (const m of movimenti) {
      const p = passaggioDaMovimento(m);
      const cartaId = idDi(m);
      if (!p || cartaId === null) continue;
      passaggi.set(`${cartaId}|${p.chain}|${p.tx}|${p.indiceEvento}`, {
        carta_id: cartaId, chain: p.chain, tx: p.tx, indice_evento: p.indiceEvento, data: p.data, da: p.da, a: p.a,
        tipo: p.tipo, piattaforma: p.piattaforma, prezzo_micro: p.prezzoMicro,
      });
    }
    for (const lotto of aLotti([...passaggi.values()])) {
      controlla('salva_passaggi', await this.#db.from('passaggi_carta').upsert(lotto, { onConflict: 'carta_id,chain,tx,indice_evento' }));
    }
  }

  async haAcquistiPack(wallet: string, piattaforma: Piattaforma): Promise<boolean> {
    const righe = controlla('acquisti', await this.#db.from('movimenti').select('id')
      .eq('wallet', wallet).eq('piattaforma', piattaforma).eq('tipo', 'acquisto_pack').limit(1)) as unknown[];
    return (righe ?? []).length > 0;
  }

  // ───────── Stato dell'indicizzatore ─────────
  async statiDaLeggere(ora: Date, limite: number, chain: readonly Chain[]): Promise<StatoIndirizzo[]> {
    if (chain.length === 0) return [];
    const righe = controlla('stati', await this.#db.from('stato_indicizzatore').select('*')
      .lte('prossima_lettura', ora.toISOString()).in('chain', [...chain]).order('prossima_lettura').limit(limite)) as RigaStato[];
    return (righe ?? []).map((r) => ({
      chain: r.chain, indirizzo: r.indirizzo, ultimoCursore: r.ultimo_cursore, storicoCompleto: r.storico_completo,
      ultimaLettura: r.ultima_lettura, prossimaLettura: r.prossima_lettura, erroriConsecutivi: r.errori_consecutivi, ultimoErrore: r.ultimo_errore,
    }));
  }

  async aggiornaStato(s: StatoIndirizzo): Promise<void> {
    controlla('aggiorna_stato', await this.#db.from('stato_indicizzatore').update({
      ultimo_cursore: s.ultimoCursore, storico_completo: s.storicoCompleto, ultima_lettura: s.ultimaLettura,
      prossima_lettura: s.prossimaLettura, errori_consecutivi: s.erroriConsecutivi, ultimo_errore: s.ultimoErrore,
    }).eq('chain', s.chain).eq('indirizzo', s.indirizzo));
  }

  async pianoMigliore(chain: Chain, indirizzo: string): Promise<Piano | null> {
    const seguaci = controlla('seguaci', await this.#db.from('wallet_utente').select('utente')
      .eq('famiglia', chain === 'solana' ? 'solana' : 'evm').eq('indirizzo', indirizzo)) as Array<{ utente: string }>;
    const utenti = [...new Set((seguaci ?? []).map((s) => s.utente))];
    if (utenti.length === 0) return null;
    const proAttivo = (await this.leggiImpostazione<boolean>('pro_attivo')) === true;
    if (!proAttivo) return 'free';
    const abbonamenti = controlla('abbonamenti', await this.#db.from('abbonamenti').select('utente,stato,scadenza,prova_fino').in('utente', utenti)) as
      Array<{ utente: string; stato: string | null; scadenza: string | null; prova_fino: string | null }>;
    const ora = new Date();
    const pro = (abbonamenti ?? []).some((a) => pianoEffettivo({ stato: a.stato, scadenza: a.scadenza, provaFino: a.prova_fino }, ora, proAttivo) === 'pro');
    return pro ? 'pro' : 'free';
  }

  // ───────── Impostazioni ─────────
  async leggiImpostazione<T>(chiave: string): Promise<T | null> {
    const riga = controlla('leggi_impostazione', await this.#db.from('impostazioni').select('valore').eq('chiave', chiave).maybeSingle()) as { valore: T } | null;
    return riga?.valore ?? null;
  }

  async scriviImpostazione(chiave: string, valore: unknown): Promise<void> {
    controlla('scrivi_impostazione', await this.#db.from('impostazioni').upsert(
      { chiave, valore, aggiornato: new Date().toISOString() }, { onConflict: 'chiave' },
    ));
  }

  // ───────── Cambi ─────────
  async ultimoGiornoCambio(): Promise<string | null> {
    const righe = controlla('ultimo_cambio', await this.#db.from('cambi_eur').select('giorno').order('giorno', { ascending: false }).limit(1)) as Array<{ giorno: string }>;
    return righe?.[0]?.giorno ?? null;
  }

  async salvaCambi(cambi: readonly CambioGiorno[]): Promise<void> {
    for (const lotto of aLotti(cambi)) {
      controlla('salva_cambi', await this.#db.from('cambi_eur').upsert(
        lotto.map((c) => ({ giorno: c.giorno, eur_per_usd: c.eurPerUsd, fonte: c.fonte })), { onConflict: 'giorno' },
      ));
    }
  }

  // ───────── Controllo dei totali ─────────
  async totaleAcquistiGiorno(giorno: string, piattaforma: Piattaforma): Promise<number> {
    const inizio = new Date(`${giorno}T00:00:00Z`);
    const fine = new Date(inizio.getTime() + 86_400_000);
    const righe = await this.#tutte<{ importo_micro: number | string }>('totale_giorno', (da, a) =>
      this.#db.from('movimenti').select('importo_micro').eq('piattaforma', piattaforma).eq('tipo', 'acquisto_pack').eq('stimato', false)
        .gte('data', inizio.toISOString()).lt('data', fine.toISOString()).order('id').range(da, a));
    return righe.reduce((s, r) => s + Number(r.importo_micro), 0);
  }

  async salvaControlli(controlli: readonly ControlloTotale[]): Promise<void> {
    controlla('salva_controlli', await this.#db.from('controlli_totali').upsert(controlli.map((c) => ({
      giorno: c.giorno, piattaforma: c.piattaforma, totale_indice_micro: c.totaleIndiceMicro, totale_defillama_usd: c.totaleDefillamaUsd,
      scarto_quota: c.scartoQuota, allarme: c.allarme,
    })), { onConflict: 'giorno,piattaforma' }));
  }

  // ───────── Regole dei pack ─────────
  async sorgentiAttive(): Promise<SorgenteRegole[]> {
    const righe = controlla('sorgenti', await this.#db.from('sorgenti_regole').select('url,piattaforma,pack_slug,ultima_lettura').eq('attiva', true)) as
      Array<{ url: string; piattaforma: Piattaforma; pack_slug: string; ultima_lettura: string | null }>;
    return (righe ?? []).map((r) => ({ url: r.url, piattaforma: r.piattaforma, packSlug: r.pack_slug, ultimaLettura: r.ultima_lettura }));
  }

  async ultimoHash(piattaforma: Piattaforma, packSlug: string): Promise<string | null> {
    const righe = controlla('ultimo_hash', await this.#db.from('regole_pack').select('hash').eq('piattaforma', piattaforma).eq('pack_slug', packSlug)
      .order('letto_il', { ascending: false }).limit(1)) as Array<{ hash: string }>;
    return righe?.[0]?.hash ?? null;
  }

  async inserisciRegola(r: NuovaRegola): Promise<void> {
    controlla('inserisci_regola', await this.#db.from('regole_pack').upsert({
      piattaforma: r.piattaforma, pack_slug: r.packSlug, nome: r.nome, url_fonte: r.urlFonte, letto_il: r.lettoIl,
      prezzo_micro: r.prezzoMicro, hash: r.hash,
    }, { onConflict: 'piattaforma,pack_slug,hash' }));
  }

  async segnaLettura(url: string, ora: Date): Promise<void> {
    controlla('segna_lettura', await this.#db.from('sorgenti_regole').update({ ultima_lettura: ora.toISOString() }).eq('url', url));
  }

  // ───────── Carte ─────────
  async carteDaAggiornare(limite: number, primaDi: Date): Promise<CartaDaAggiornare[]> {
    const righe = controlla('carte_da_aggiornare', await this.#db.from('carte').select('id,piattaforma,chain,contratto,token_id')
      .or(`metadati.eq.{},aggiornato.lt."${primaDi.toISOString()}"`).order('aggiornato').limit(limite)) as
      Array<{ id: number; piattaforma: Piattaforma; chain: Chain; contratto: string; token_id: string }>;
    return (righe ?? []).map((r) => ({ id: r.id, piattaforma: r.piattaforma, chain: r.chain, contratto: r.contratto, tokenId: r.token_id }));
  }

  async aggiornaCarta(id: number, d: DatiCarta, ora: Date): Promise<void> {
    controlla('aggiorna_carta', await this.#db.from('carte').update({
      nome: d.nome, grader: d.grader, voto: d.voto, certificato: d.certificato, valore_dichiarato_micro: d.valoreDichiaratoMicro,
      metadati: d.metadati, aggiornato: ora.toISOString(),
    }).eq('id', id));
  }
}
