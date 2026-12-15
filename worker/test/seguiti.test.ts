/** Livello dati delle funzioni Pro: carte e pack seguiti, prezzi tra piattaforme, carte salvate per il ritiro. */
import { beforeEach, describe, expect, it } from 'vitest';
import { REGOLE_PIANO, SOGLIA_DIFFERENZA_PCT } from '@holotally/core';
import {
  aggiornaCartaRitiro,
  confrontoCartaRitiro,
  confrontoRitiro,
  differenzeDiPrezzo,
  elencaCarteRitiro,
  elencaCarteSeguiteDettaglio,
  elencaPackSeguiti,
  eliminaCartaRitiro,
  ErroreDati,
  esportaDati,
  impostaSogliaCarta,
  salvaCartaRitiro,
  seguiCarta,
  seguiPack,
} from '../src/dati/index.ts';
import { attivaPro, rendiPro } from './d1.ts';
import { A, ADESSO, B, conta, databaseConUtenti, EVM_1, inserisciCarta, inserisciPassaggio, inserisciRegola } from './aiuti.ts';

let db: D1Database;
const ORA = new Date('2026-12-14T10:00:00.000Z');

beforeEach(async () => {
  ({ db } = await databaseConUtenti());
  await attivaPro(db, true);
  await rendiPro(db, A);
});

async function erroreDati(promessa: Promise<unknown>, codice: string): Promise<ErroreDati> {
  const e = await promessa.then(() => null, (x: unknown) => x);
  expect(e).toBeInstanceOf(ErroreDati);
  expect((e as ErroreDati).codice).toBe(codice);
  return e as ErroreDati;
}

describe('carte seguite', () => {
  it('seguire una carta parte dall\'ultimo passaggio già registrato, con la soglia predefinita', async () => {
    const carta = await inserisciCarta(db, { tokenId: '1' });
    const vecchio = await inserisciPassaggio(db, { cartaId: carta, tx: 'vecchio' });
    await seguiCarta(db, A, carta);
    const riga = await db.prepare('select * from carte_seguite where utente = ?1').bind(A).first();
    expect(riga).toMatchObject({ ultimo_passaggio_visto: vecchio, soglia_differenza_pct: SOGLIA_DIFFERENZA_PCT.predefinita, differenza_avvisata: 0 });
    // Seguirla di nuovo non sposta l'indicatore.
    await inserisciPassaggio(db, { cartaId: carta, tx: 'nuovo' });
    await seguiCarta(db, A, carta, null);
    expect(await db.prepare('select ultimo_passaggio_visto from carte_seguite where utente = ?1').bind(A).first('ultimo_passaggio_visto')).toBe(vecchio);
  });

  it('al massimo REGOLE_PIANO.pro.maxCarteSeguite carte, con il massimo nell\'errore', async () => {
    const ids: number[] = [];
    for (let i = 0; i <= REGOLE_PIANO.pro.maxCarteSeguite; i++) ids.push(await inserisciCarta(db, { tokenId: String(i) }));
    await db.prepare('insert into carte_seguite (utente, carta_id) select ?1, value from json_each(?2)')
      .bind(A, JSON.stringify(ids.slice(0, REGOLE_PIANO.pro.maxCarteSeguite))).run();
    const e = await erroreDati(seguiCarta(db, A, ids.at(-1)!), 'numero_massimo');
    expect(e.massimo).toBe(REGOLE_PIANO.pro.maxCarteSeguite);
    // Una carta già seguita non conta come nuova.
    await expect(seguiCarta(db, A, ids[0]!)).resolves.toBeUndefined();
  });

  it('soglia: valori tra i limiti o null; cambiarla riarma l\'avviso; solo Pro', async () => {
    const carta = await inserisciCarta(db, { tokenId: '1' });
    await seguiCarta(db, A, carta, 30);
    await db.prepare('update carte_seguite set differenza_avvisata = 1 where utente = ?1').bind(A).run();
    expect(await impostaSogliaCarta(db, A, carta, 40)).toBe(true);
    expect(await db.prepare('select soglia_differenza_pct as s, differenza_avvisata as d from carte_seguite').first()).toEqual({ s: 40, d: 0 });
    expect(await impostaSogliaCarta(db, A, carta, null)).toBe(true);
    await erroreDati(impostaSogliaCarta(db, A, carta, 2), 'input_non_valido');
    expect(await impostaSogliaCarta(db, A, 999, 30)).toBe(false);
    await erroreDati(impostaSogliaCarta(db, B, carta, 30), 'limite_solo_pro');
  });

  it('dettaglio: proprietario attuale, ultima vendita e differenza di prezzo tra piattaforme', async () => {
    const carta = await inserisciCarta(db, { tokenId: '1', nome: 'Charizard', certificato: '111', valoreDichiaratoMicro: 90_000_000 });
    const altra = await inserisciCarta(db, {
      tokenId: '2', chain: 'solana', contratto: 'mint', piattaforma: 'collector_crypt', certificato: '111', valoreDichiaratoMicro: 130_000_000,
    });
    await seguiCarta(db, A, carta);
    await inserisciPassaggio(db, { cartaId: carta, tx: 'pack', tipo: 'acquisto_pack', prezzoMicro: 25_000_000, data: '2026-12-01T00:00:00.000Z' });
    await inserisciPassaggio(db, { cartaId: carta, tx: 'vendita', tipo: 'acquisto_mercato', prezzoMicro: 100_000_000, data: '2026-12-10T00:00:00.000Z', a: EVM_1 });
    const [riga] = await elencaCarteSeguiteDettaglio(db, A, ORA);
    expect(riga).toMatchObject({
      carta_id: carta,
      soglia_differenza_pct: 20,
      carta: { id: carta, nome: 'Charizard', certificato: '111', proprietario: EVM_1.toLowerCase(), valore_dichiarato_micro: 90_000_000 },
      ultima_vendita: { prezzo_micro: 100_000_000, data: '2026-12-10T00:00:00.000Z', piattaforma: 'courtyard', tipo: 'acquisto_mercato' },
    });
    expect(riga!.differenza).toMatchObject({ minimoMicro: 100_000_000, massimoMicro: 130_000_000, differenzaPct: 30 });
    expect(riga!.differenza!.prezzi).toEqual([
      expect.objectContaining({ piattaforma: 'collector_crypt', cartaId: altra, fonte: 'valore_dichiarato' }),
      expect.objectContaining({ piattaforma: 'courtyard', cartaId: carta, fonte: 'vendita' }),
    ]);
    expect(await elencaCarteSeguiteDettaglio(db, A, ORA, 999)).toEqual([]);
  });

  it('differenze di prezzo: nessuna senza certificato o con una sola piattaforma', async () => {
    const senza = await inserisciCarta(db, { tokenId: '1', valoreDichiaratoMicro: 1 });
    const sola = await inserisciCarta(db, { tokenId: '2', certificato: '222', valoreDichiaratoMicro: 5 });
    const mappa = await differenzeDiPrezzo(db, [senza, sola], ORA);
    expect([...mappa.entries()]).toEqual([[senza, null], [sola, null]]);
    expect((await differenzeDiPrezzo(db, [], ORA)).size).toBe(0);
  });
});

describe('pack seguiti', () => {
  it('solo pack noti (regole o sorgenti), con la versione attuale già vista', async () => {
    await erroreDati(seguiPack(db, A, 'courtyard', 'ignoto'), 'non_trovato');
    await inserisciRegola(db, { packSlug: 'base', hash: 'h1', lettoIl: '2026-12-01T00:00:00.000Z', nome: 'Base' });
    const attuale = await inserisciRegola(db, { packSlug: 'base', hash: 'h2', lettoIl: '2026-12-05T00:00:00.000Z', nome: 'Base v2' });
    await seguiPack(db, A, 'courtyard', 'base');
    await seguiPack(db, A, 'courtyard', 'base');
    expect(await db.prepare('select ultima_versione_vista from pack_seguiti where utente = ?1').bind(A).first('ultima_versione_vista')).toBe(attuale);
    await db.prepare(`insert into sorgenti_regole (url, piattaforma, pack_slug) values ('https://esempio/n', 'beezie', 'nuovo')`).run();
    await seguiPack(db, A, 'beezie', 'nuovo');
    expect(await elencaPackSeguiti(db, A)).toEqual([
      { piattaforma: 'courtyard', pack_slug: 'base', creato: expect.any(String), nome: 'Base v2', ultima_modifica: '2026-12-05T00:00:00.000Z' },
      { piattaforma: 'beezie', pack_slug: 'nuovo', creato: expect.any(String), nome: null, ultima_modifica: null },
    ]);
  });

  it('al massimo REGOLE_PIANO.pro.maxPackSeguiti pack', async () => {
    const slug = Array.from({ length: REGOLE_PIANO.pro.maxPackSeguiti }, (_, i) => `p${i}`);
    await db.prepare(`insert into pack_seguiti (utente, piattaforma, pack_slug) select ?1, 'courtyard', value from json_each(?2)`)
      .bind(A, JSON.stringify(slug)).run();
    await inserisciRegola(db, { packSlug: 'oltre', hash: 'h', lettoIl: ADESSO() });
    const e = await erroreDati(seguiPack(db, A, 'courtyard', 'oltre'), 'numero_massimo');
    expect(e.massimo).toBe(REGOLE_PIANO.pro.maxPackSeguiti);
  });
});

describe('carte salvate per il ritiro', () => {
  it('crea, elenca, modifica ed elimina; nome dalla carta indicizzata', async () => {
    const carta = await inserisciCarta(db, { tokenId: '1', nome: 'Pikachu' });
    const salvata = await salvaCartaRitiro(db, A, { cartaId: carta, etichetta: null, valoreEur: 150 }, ORA);
    expect(salvata).toEqual({
      id: expect.stringMatching(/^[0-9a-f-]{36}$/), carta_id: carta, etichetta: null, nome: 'Pikachu', valore_eur: 150,
      creato: ORA.toISOString(), aggiornato: ORA.toISOString(),
    });
    await salvaCartaRitiro(db, A, { cartaId: null, etichetta: 'Slab a mano', valoreEur: 20 }, ORA);
    expect((await elencaCarteRitiro(db, A)).map((c) => c.etichetta ?? c.nome)).toEqual(['Pikachu', 'Slab a mano']);
    expect(await aggiornaCartaRitiro(db, A, salvata.id, { cartaId: carta, etichetta: 'Mia', valoreEur: 175.5 })).toBe(true);
    expect((await elencaCarteRitiro(db, A))[0]).toMatchObject({ etichetta: 'Mia', valore_eur: 175.5 });
    expect(await eliminaCartaRitiro(db, A, salvata.id)).toBe(true);
    expect(await conta(db, 'carte_ritiro', 'utente = ?1', A)).toBe(1);
  });

  it('errori: solo Pro, carta o etichetta obbligatoria, carta inesistente, massimo del piano', async () => {
    await erroreDati(salvaCartaRitiro(db, B, { cartaId: null, etichetta: 'x', valoreEur: 1 }), 'limite_solo_pro');
    await erroreDati(salvaCartaRitiro(db, A, { cartaId: null, etichetta: null, valoreEur: 1 }), 'input_non_valido');
    await erroreDati(salvaCartaRitiro(db, A, { cartaId: 9999, etichetta: null, valoreEur: 1 }), 'input_non_valido');
    await erroreDati(salvaCartaRitiro(db, A, { cartaId: null, etichetta: 'x', valoreEur: -1 }), 'input_non_valido');
    const n = REGOLE_PIANO.pro.maxCarteRitiro;
    await db.prepare(`insert into carte_ritiro (utente, etichetta, valore_eur) select ?1, 'c' || value, 1 from json_each(?2)`)
      .bind(A, JSON.stringify(Array.from({ length: n }, (_, i) => i))).run();
    const e = await erroreDati(salvaCartaRitiro(db, A, { cartaId: null, etichetta: 'oltre', valoreEur: 1 }), 'numero_massimo');
    expect(e.massimo).toBe(n);
  });

  it('confronto tra piattaforme: tariffa più recente, piattaforme senza tariffa non disponibili; solo Pro', async () => {
    await db.batch([
      db.prepare(`insert into tariffe_ritiro (piattaforma, spedizione_eur, iva_quota, fonte, valido_dal) values ('courtyard', 30, 0.22, 'vecchia', '2026-01-01')`),
      db.prepare(`insert into tariffe_ritiro (piattaforma, spedizione_eur, iva_quota, fonte, valido_dal) values ('courtyard', 20, 0.22, 'attuale', '2026-12-01')`),
    ]);
    const confronto = await confrontoRitiro(db, A, 100);
    expect(confronto.valoreEur).toBe(100);
    expect(confronto.paese).toBe('IT');
    expect(confronto.voci).toEqual([
      { piattaforma: 'collector_crypt', stato: 'tariffa_non_disponibile' },
      {
        piattaforma: 'courtyard', stato: 'disponibile', tariffa: { validoDal: '2026-12-01', fonte: 'attuale' },
        costo: { spedizioneEur: 20, commissioniEur: 0, sdoganamentoEur: 0, dazioEur: 0, ivaEur: 26.4, totaleEur: 46.4 },
      },
      { piattaforma: 'phygitals', stato: 'tariffa_non_disponibile' },
      { piattaforma: 'beezie', stato: 'tariffa_non_disponibile' },
    ]);
    await erroreDati(confrontoRitiro(db, B, 100), 'limite_solo_pro');
    const salvata = await salvaCartaRitiro(db, A, { cartaId: null, etichetta: 'x', valoreEur: 100 });
    expect(await confrontoCartaRitiro(db, A, salvata.id)).toEqual(confronto);
    expect(await confrontoCartaRitiro(db, A, '00000000-0000-4000-8000-000000000000')).toBeNull();
  });

  it('l\'esportazione GDPR comprende le carte salvate', async () => {
    await salvaCartaRitiro(db, A, { cartaId: null, etichetta: 'esportata', valoreEur: 12 });
    expect((await esportaDati(db, A)).carte_ritiro).toEqual([
      { id: expect.any(String), carta_id: null, etichetta: 'esportata', valore_eur: 12, creato: expect.any(String) },
    ]);
    expect((await esportaDati(db, B)).carte_ritiro).toEqual([]);
  });
});
