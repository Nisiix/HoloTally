/** Repository in memoria per i test: stessa semantica dell'API del Worker su D1 (chiavi univoche, upsert). */
import type { Chain, IndirizzoPiattaforma, Movimento, Piano, Piattaforma } from '@holotally/core';
import { normalizzaIndirizzo } from '@holotally/core';
import { chiaveMovimento } from '../decodificatori/tipi.ts';
import { separaRifCarta } from '../carte-rif.ts';
import { passaggioDaMovimento } from './passaggi.ts';
import type {
  CambioGiorno, CartaDaAggiornare, ControlloTotale, DatiCarta, IndirizzoChain, NuovaRegola, Passaggio, RepositoryIndicizzatore,
  SorgenteRegole, StatoIndirizzo,
} from './tipi.ts';

export interface CartaMemoria extends CartaDaAggiornare {
  dati: DatiCarta | null;
  aggiornato: string | null;
}

export interface SeguaceMemoria {
  chain: Chain;
  indirizzo: string;
  piano: Piano;
}

export class RepositoryMemoria implements RepositoryIndicizzatore {
  registro: IndirizzoPiattaforma[] = [];
  movimenti: Movimento[] = [];
  carte: CartaMemoria[] = [];
  passaggi: Array<Passaggio & { cartaId: number }> = [];
  stati: StatoIndirizzo[] = [];
  seguaci: SeguaceMemoria[] = [];
  impostazioni = new Map<string, unknown>();
  cambi: CambioGiorno[] = [];
  controlli: ControlloTotale[] = [];
  sorgenti: Array<SorgenteRegole & { attiva: boolean }> = [];
  regole: NuovaRegola[] = [];
  /** Chiamate alle scritture a lotti: nei test verificano che un'esecuzione non scriva voce per voce. */
  chiamate = { aggiornaStati: 0, pianiMigliori: 0, aggiornaCarte: 0 };

  async caricaRegistro(): Promise<IndirizzoPiattaforma[]> {
    return this.registro.map((v) => ({ ...v }));
  }

  async salvaIndirizzi(voci: readonly IndirizzoPiattaforma[]): Promise<void> {
    const chiave = (v: IndirizzoPiattaforma) => `${v.piattaforma}|${v.chain}|${normalizzaIndirizzo(v.indirizzo)}|${v.ruolo}`;
    const presenti = new Set(this.registro.map(chiave));
    for (const v of voci) if (!presenti.has(chiave(v))) { this.registro.push({ ...v }); presenti.add(chiave(v)); }
  }

  async salvaMovimenti(movimenti: readonly Movimento[]): Promise<void> {
    for (const m of movimenti) {
      const i = this.movimenti.findIndex((x) => chiaveMovimento(x) === chiaveMovimento(m));
      if (i >= 0) this.movimenti[i] = { ...m };
      else this.movimenti.push({ ...m });
      const passaggio = passaggioDaMovimento(m);
      if (!passaggio || !m.cartaRif) continue;
      const cartaId = this.#cartaPer(m);
      const j = this.passaggi.findIndex(
        (p) => p.cartaId === cartaId && p.chain === passaggio.chain && p.tx === passaggio.tx && p.indiceEvento === passaggio.indiceEvento,
      );
      if (j >= 0) this.passaggi[j] = { ...passaggio, cartaId };
      else this.passaggi.push({ ...passaggio, cartaId });
    }
  }

  #cartaPer(m: Movimento): number {
    const { contratto, tokenId } = separaRifCarta(m.chain, m.cartaRif!);
    const esistente = this.carte.find((c) => c.chain === m.chain && c.contratto === contratto && c.tokenId === tokenId);
    if (esistente) return esistente.id;
    const id = this.carte.length + 1;
    this.carte.push({ id, piattaforma: m.piattaforma, chain: m.chain, contratto, tokenId, dati: null, aggiornato: null });
    return id;
  }

  async haAcquistiPack(wallet: string, piattaforma: Piattaforma): Promise<boolean> {
    return this.movimenti.some((m) => m.wallet === wallet && m.piattaforma === piattaforma && m.tipo === 'acquisto_pack');
  }

  async statiDaLeggere(ora: Date, limite: number, chain: readonly Chain[]): Promise<StatoIndirizzo[]> {
    return this.stati
      .filter((s) => new Date(s.prossimaLettura) <= ora && chain.includes(s.chain))
      .sort((a, b) => a.prossimaLettura.localeCompare(b.prossimaLettura))
      .slice(0, limite)
      .map((s) => ({ ...s }));
  }

  async aggiornaStati(stati: readonly StatoIndirizzo[]): Promise<void> {
    this.chiamate.aggiornaStati++;
    for (const stato of stati) {
      const i = this.stati.findIndex((s) => s.chain === stato.chain && s.indirizzo === stato.indirizzo);
      if (i >= 0) this.stati[i] = { ...stato };
      else this.stati.push({ ...stato });
    }
  }

  async pianiMigliori(indirizzi: readonly IndirizzoChain[]): Promise<(Piano | null)[]> {
    this.chiamate.pianiMigliori++;
    return indirizzi.map(({ chain, indirizzo }) => {
      const piani = this.seguaci.filter((s) => s.chain === chain && s.indirizzo === indirizzo).map((s) => s.piano);
      if (piani.length === 0) return null;
      return piani.includes('pro') ? 'pro' : 'free';
    });
  }

  async leggiImpostazione<T>(chiave: string): Promise<T | null> {
    return (this.impostazioni.get(chiave) as T | undefined) ?? null;
  }

  async scriviImpostazione(chiave: string, valore: unknown): Promise<void> {
    this.impostazioni.set(chiave, valore);
  }

  async ultimoGiornoCambio(): Promise<string | null> {
    return this.cambi.map((c) => c.giorno).sort().at(-1) ?? null;
  }

  async salvaCambi(cambi: readonly CambioGiorno[]): Promise<void> {
    for (const c of cambi) {
      const i = this.cambi.findIndex((x) => x.giorno === c.giorno);
      if (i >= 0) this.cambi[i] = { ...c };
      else this.cambi.push({ ...c });
    }
  }

  async totaleAcquistiGiorno(giorno: string, piattaforma: Piattaforma): Promise<number> {
    return this.movimenti
      .filter((m) => m.piattaforma === piattaforma && m.tipo === 'acquisto_pack' && !m.stimato && m.data.slice(0, 10) === giorno)
      .reduce((s, m) => s + m.importoMicro, 0);
  }

  async salvaControlli(controlli: readonly ControlloTotale[]): Promise<void> {
    for (const c of controlli) {
      const i = this.controlli.findIndex((x) => x.giorno === c.giorno && x.piattaforma === c.piattaforma);
      if (i >= 0) this.controlli[i] = { ...c };
      else this.controlli.push({ ...c });
    }
  }

  async sorgentiAttive(): Promise<SorgenteRegole[]> {
    return this.sorgenti.filter((s) => s.attiva).map(({ attiva: _attiva, ...s }) => s);
  }

  async ultimoHash(piattaforma: Piattaforma, packSlug: string): Promise<string | null> {
    const righe = this.regole.filter((r) => r.piattaforma === piattaforma && r.packSlug === packSlug);
    return righe.sort((a, b) => a.lettoIl.localeCompare(b.lettoIl)).at(-1)?.hash ?? null;
  }

  async inserisciRegola(regola: NuovaRegola): Promise<void> {
    // Come l'upsert su (piattaforma, pack_slug, hash): una versione tornata uguale a una vecchia la aggiorna.
    const i = this.regole.findIndex((r) => r.piattaforma === regola.piattaforma && r.packSlug === regola.packSlug && r.hash === regola.hash);
    if (i >= 0) this.regole[i] = { ...regola };
    else this.regole.push({ ...regola });
  }

  async segnaLettura(url: string, ora: Date): Promise<void> {
    const s = this.sorgenti.find((x) => x.url === url);
    if (s) s.ultimaLettura = ora.toISOString();
  }

  async carteDaAggiornare(limite: number, primaDi: Date): Promise<CartaDaAggiornare[]> {
    return this.carte
      .filter((c) => c.dati === null || (c.aggiornato !== null && new Date(c.aggiornato) < primaDi))
      .slice(0, limite)
      .map(({ dati: _d, aggiornato: _a, ...c }) => c);
  }

  async aggiornaCarte(carte: readonly { id: number; dati: DatiCarta }[], ora: Date): Promise<void> {
    this.chiamate.aggiornaCarte++;
    // Come l'update a lotti del Worker: tutto o niente.
    if (carte.some(({ id }) => !this.carte.some((x) => x.id === id))) throw new RangeError('Carta inesistente');
    for (const { id, dati } of carte) {
      const c = this.carte.find((x) => x.id === id)!;
      c.dati = dati;
      c.aggiornato = ora.toISOString();
    }
  }
}
