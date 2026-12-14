import { describe, expect, it } from 'vitest';
import type { IndirizzoPiattaforma, Movimento } from '@holotally/core';
import { aLotti, ErroreApiIndicizzatore, PERCORSO_INDICIZZATORE, RepositoryHttp } from '../src/repository/http.ts';
import type { StatoIndirizzo } from '../src/repository/tipi.ts';
import { senzaAttesa } from './aiuti.ts';

const API = 'https://holotally.prova.workers.dev';
const TOKEN = 'token-segreto-di-prova-0123456789abcdef';
const WALLET = '0x1111111111111111111111111111111111111111';

interface Chiamata { metodo: string; percorso: string; auth: string | null; tipo: string | null; corpo: any; byte: number }
type Gestore = (c: Chiamata, n: number) => Response | Promise<Response>;

/** Finto Worker: registra ogni richiesta e risponde con il gestore (per percorso). */
function fintoWorker(gestore: Gestore = () => Response.json({ ok: true })) {
  const chiamate: Chiamata[] = [];
  const f = (async (u: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(u));
    const intestazioni = new Headers(init?.headers);
    const testo = typeof init?.body === 'string' ? init.body : '';
    const c: Chiamata = {
      metodo: init?.method ?? 'GET', percorso: url.pathname.slice(PERCORSO_INDICIZZATORE.length), auth: intestazioni.get('authorization'),
      tipo: intestazioni.get('content-type'), corpo: testo ? JSON.parse(testo) : undefined, byte: new TextEncoder().encode(testo).length,
    };
    chiamate.push(c);
    return gestore(c, chiamate.length);
  }) as typeof fetch;
  const repo = new RepositoryHttp({ apiUrl: `${API}/`, token: TOKEN, fetch: f, attendi: senzaAttesa });
  return { repo, chiamate };
}

const errore = (stato: number, codice: string, messaggio?: string) =>
  Response.json({ errore: { codice, ...(messaggio ? { messaggio } : {}) } }, { status: stato });

const mov = (i: number, v: Partial<Movimento> = {}): Movimento => ({
  chain: 'polygon', tx: `0x${i.toString(16).padStart(64, '0')}`, indiceEvento: i, data: '2026-12-01T10:00:00.000Z', wallet: WALLET,
  piattaforma: 'courtyard', tipo: 'acquisto_pack', importoMicro: 30_000_000, token: 'USDC', stimato: false, ...v,
});

const stato: StatoIndirizzo = {
  chain: 'polygon', indirizzo: WALLET, ultimoCursore: '100', storicoCompleto: true, ultimaLettura: '2026-12-14T10:00:00.000Z',
  prossimaLettura: '2026-12-14T11:00:00.000Z', erroriConsecutivi: 0, ultimoErrore: null,
};

describe('RepositoryHttp: richieste', () => {
  it('chiama l\'API interna del Worker con il token Bearer e corpi JSON', async () => {
    const w = fintoWorker(() => Response.json({ presenti: true }));
    await expect(w.repo.haAcquistiPack(WALLET, 'courtyard')).resolves.toBe(true);
    expect(w.chiamate).toEqual([{
      metodo: 'POST', percorso: '/acquisti-pack', auth: `Bearer ${TOKEN}`, tipo: 'application/json',
      corpo: { wallet: WALLET, piattaforma: 'courtyard' }, byte: expect.any(Number),
    }]);
  });

  it('usa l\'URL del Worker senza barre finali', async () => {
    const urls: string[] = [];
    const f = (async (u: string | URL | Request) => { urls.push(String(u)); return Response.json({ indirizzi: [] }); }) as typeof fetch;
    await new RepositoryHttp({ apiUrl: `${API}//`, token: TOKEN, fetch: f }).caricaRegistro();
    expect(urls).toEqual([`${API}/api/interno/indicizzatore/registro`]);
  });

  it('carica il registro e le sorgenti delle regole con GET', async () => {
    const voce: IndirizzoPiattaforma = { piattaforma: 'courtyard', chain: 'polygon', indirizzo: '0xabc', ruolo: 'minter', validoDa: null, validoA: null, fonte: 'test' };
    const w = fintoWorker((c) => c.percorso === '/registro' ? Response.json({ indirizzi: [voce] })
      : Response.json({ sorgenti: [{ url: 'https://p.test/x', piattaforma: 'beezie', packSlug: 'x', ultimaLettura: null }] }));
    await expect(w.repo.caricaRegistro()).resolves.toEqual([voce]);
    await expect(w.repo.sorgentiAttive()).resolves.toHaveLength(1);
    expect(w.chiamate.map((c) => [c.metodo, c.percorso, c.corpo])).toEqual([['GET', '/registro', undefined], ['GET', '/regole/sorgenti', undefined]]);
  });

  it('stati da leggere: istante ISO, limite al massimo 500, nessuna chiamata senza chain', async () => {
    const w = fintoWorker(() => Response.json({ stati: [stato] }));
    await expect(w.repo.statiDaLeggere(new Date('2026-12-14T12:00:00Z'), 900, ['solana', 'polygon'])).resolves.toEqual([stato]);
    expect(w.chiamate[0]!.corpo).toEqual({ ora: '2026-12-14T12:00:00.000Z', limite: 500, chain: ['solana', 'polygon'] });
    await expect(w.repo.statiDaLeggere(new Date(), 10, [])).resolves.toEqual([]);
    await expect(w.repo.statiDaLeggere(new Date(), 0, ['base'])).resolves.toEqual([]);
    expect(w.chiamate).toHaveLength(1);
  });

  it('aggiorna gli stati e chiede i piani migliori con una chiamata ciascuno', async () => {
    const w = fintoWorker((c) => c.percorso === '/piani' ? Response.json({ piani: ['pro', null] }) : Response.json({ aggiornati: 2 }));
    const altro = { ...stato, chain: 'solana' as const, indirizzo: 'So1ana' };
    await w.repo.aggiornaStati([stato, altro]);
    await expect(w.repo.pianiMigliori([{ chain: 'polygon', indirizzo: WALLET }, { chain: 'solana', indirizzo: 'So1ana' }]))
      .resolves.toEqual(['pro', null]);
    expect(w.chiamate.map((c) => [c.percorso, c.corpo])).toEqual([
      ['/stati', { stati: [stato, altro] }],
      ['/piani', { indirizzi: [{ chain: 'polygon', indirizzo: WALLET }, { chain: 'solana', indirizzo: 'So1ana' }] }],
    ]);
  });

  it('piani migliori: risposta di lunghezza diversa o con piani sconosciuti rifiutata', async () => {
    const corta = fintoWorker(() => Response.json({ piani: ['pro'] }));
    await expect(corta.repo.pianiMigliori([{ chain: 'base', indirizzo: WALLET }, { chain: 'polygon', indirizzo: WALLET }]))
      .rejects.toThrow('piani_migliori: risposta non valida');
    const strana = fintoWorker(() => Response.json({ piani: ['oro'] }));
    await expect(strana.repo.pianiMigliori([{ chain: 'base', indirizzo: WALLET }])).rejects.toThrow('risposta non valida');
  });

  it('impostazioni: GET e PUT sulla chiave codificata', async () => {
    const w = fintoWorker((c) => (c.metodo === 'GET' ? Response.json({ valore: { blocco: 7 } }) : Response.json({ ok: true })));
    await expect(w.repo.leggiImpostazione<{ blocco: number }>('indicizzatore_scoperta_claw_beezie')).resolves.toEqual({ blocco: 7 });
    await w.repo.scriviImpostazione('indicizzatore_scoperta_claw_beezie', { blocco: 9 });
    expect(w.chiamate.map((c) => [c.metodo, c.percorso, c.corpo])).toEqual([
      ['GET', '/impostazioni/indicizzatore_scoperta_claw_beezie', undefined],
      ['PUT', '/impostazioni/indicizzatore_scoperta_claw_beezie', { valore: { blocco: 9 } }],
    ]);
  });

  it('impostazione assente: null', async () => {
    const w = fintoWorker(() => Response.json({ valore: null }));
    await expect(w.repo.leggiImpostazione('indicizzatore_x')).resolves.toBeNull();
  });

  it('cambi, controlli, regole e carte con i corpi del contratto', async () => {
    const w = fintoWorker((c) => {
      switch (c.percorso) {
        case '/cambi/ultimo': return Response.json({ giorno: '2026-12-12' });
        case '/controlli/totale-giorno': return Response.json({ totaleMicro: 1_500_000 });
        case '/regole/ultimo-hash': return Response.json({ hash: 'abc' });
        case '/carte/da-aggiornare': return Response.json({ carte: [{ id: 1, piattaforma: 'courtyard', chain: 'polygon', contratto: '0xc', tokenId: '7' }] });
        default: return Response.json({ ok: true });
      }
    });
    const ora = new Date('2026-12-14T03:00:00Z');
    await expect(w.repo.ultimoGiornoCambio()).resolves.toBe('2026-12-12');
    await w.repo.salvaCambi([{ giorno: '2026-12-13', eurPerUsd: 0.95, fonte: 'BCE' }]);
    await expect(w.repo.totaleAcquistiGiorno('2026-12-13', 'beezie')).resolves.toBe(1_500_000);
    await w.repo.salvaControlli([{ giorno: '2026-12-13', piattaforma: 'beezie', totaleIndiceMicro: 1, totaleDefillamaUsd: null, scartoQuota: null, allarme: false }]);
    await expect(w.repo.ultimoHash('beezie', 'pack')).resolves.toBe('abc');
    await w.repo.inserisciRegola({ piattaforma: 'beezie', packSlug: 'pack', nome: 'Pack', urlFonte: 'https://p.test', lettoIl: ora.toISOString(), prezzoMicro: null, hash: 'def' });
    await w.repo.segnaLettura('https://p.test', ora);
    await expect(w.repo.carteDaAggiornare(200, ora)).resolves.toHaveLength(1);
    const dati = { nome: 'Carta', grader: 'PSA', voto: '10', certificato: '123', valoreDichiaratoMicro: null, metadati: { fonte: 'tokenURI' } };
    await w.repo.aggiornaCarte([{ id: 1, dati }], ora);
    expect(w.chiamate.map((c) => [c.metodo, c.percorso, c.corpo])).toEqual([
      ['GET', '/cambi/ultimo', undefined],
      ['POST', '/cambi', { cambi: [{ giorno: '2026-12-13', eurPerUsd: 0.95, fonte: 'BCE' }] }],
      ['POST', '/controlli/totale-giorno', { giorno: '2026-12-13', piattaforma: 'beezie' }],
      ['POST', '/controlli', { controlli: [expect.objectContaining({ giorno: '2026-12-13', piattaforma: 'beezie' })] }],
      ['POST', '/regole/ultimo-hash', { piattaforma: 'beezie', packSlug: 'pack' }],
      ['POST', '/regole', { regola: expect.objectContaining({ hash: 'def', prezzoMicro: null }) }],
      ['POST', '/regole/lettura', { url: 'https://p.test', ora: '2026-12-14T03:00:00.000Z' }],
      ['POST', '/carte/da-aggiornare', { limite: 200, primaDi: '2026-12-14T03:00:00.000Z' }],
      ['POST', '/carte', { carte: [{ id: 1, dati, ora: '2026-12-14T03:00:00.000Z' }] }],
    ]);
  });

  it('acquisti di pack: ricorda solo le risposte positive', async () => {
    let presenti = false;
    const w = fintoWorker(() => Response.json({ presenti }));
    await expect(w.repo.haAcquistiPack(WALLET, 'courtyard')).resolves.toBe(false);
    presenti = true;
    await expect(w.repo.haAcquistiPack(WALLET, 'courtyard')).resolves.toBe(true);
    await expect(w.repo.haAcquistiPack(WALLET, 'courtyard')).resolves.toBe(true);
    expect(w.chiamate).toHaveLength(2);
  });
});

describe('RepositoryHttp: lotti', () => {
  it('divide i movimenti in lotti da 500 e invia cartaRif e controparte anche se assenti', async () => {
    const w = fintoWorker((c) => Response.json({ salvati: c.corpo.movimenti.length }));
    await w.repo.salvaMovimenti(Array.from({ length: 1201 }, (_, i) => mov(i)));
    expect(w.chiamate.map((c) => c.corpo.movimenti.length)).toEqual([500, 500, 201]);
    expect(w.chiamate[0]!.corpo.movimenti[0]).toMatchObject({ cartaRif: null, controparte: null });
    expect(w.chiamate.every((c) => c.percorso === '/movimenti')).toBe(true);
  });

  it('nessuna chiamata per elenchi vuoti', async () => {
    const w = fintoWorker();
    await w.repo.salvaMovimenti([]);
    await w.repo.salvaIndirizzi([]);
    await w.repo.salvaCambi([]);
    await w.repo.salvaControlli([]);
    await w.repo.aggiornaStati([]);
    await w.repo.aggiornaCarte([], new Date());
    await expect(w.repo.pianiMigliori([])).resolves.toEqual([]);
    expect(w.chiamate).toHaveLength(0);
  });

  it('rispetta il limite di 256 kB anche sotto le 500 voci (indirizzi con fonti lunghe)', async () => {
    const w = fintoWorker();
    const voci: IndirizzoPiattaforma[] = Array.from({ length: 500 }, (_, i) => ({
      piattaforma: 'courtyard', chain: 'polygon', indirizzo: `0x${i.toString(16).padStart(40, '0')}`, ruolo: 'minter',
      validoDa: null, validoA: null, fonte: 'f'.repeat(500),
    }));
    await w.repo.salvaIndirizzi(voci);
    expect(w.chiamate.length).toBe(2);
    expect(w.chiamate.every((c) => c.percorso === '/indirizzi' && c.byte <= 256_000)).toBe(true);
    expect(w.chiamate.reduce((s, c) => s + c.corpo.voci.length, 0)).toBe(500);
  });

  it('stati e piani di 1200 indirizzi: 3 chiamate ciascuno, piani concatenati nell\'ordine', async () => {
    const w = fintoWorker((c) => c.percorso === '/piani'
      ? Response.json({ piani: c.corpo.indirizzi.map((x: { indirizzo: string }) => (x.indirizzo.endsWith('0') ? 'pro' : null)) })
      : Response.json({ aggiornati: c.corpo.stati.length }));
    const indirizzi = Array.from({ length: 1200 }, (_, i) => ({ chain: 'polygon' as const, indirizzo: `0x${i.toString(16).padStart(40, '0')}` }));
    await w.repo.aggiornaStati(indirizzi.map((x) => ({ ...stato, ...x })));
    const piani = await w.repo.pianiMigliori(indirizzi);
    expect(w.chiamate.map((c) => [c.percorso, (c.corpo.stati ?? c.corpo.indirizzi).length])).toEqual([
      ['/stati', 500], ['/stati', 500], ['/stati', 200], ['/piani', 500], ['/piani', 500], ['/piani', 200],
    ]);
    expect(w.chiamate.every((c) => c.byte <= 256_000)).toBe(true);
    expect(piani).toHaveLength(1200);
    expect(piani.every((p, i) => p === (indirizzi[i]!.indirizzo.endsWith('0') ? 'pro' : null))).toBe(true);
  });

  it('carte a lotti da 100 con un solo istante', async () => {
    const w = fintoWorker();
    const dati = { nome: 'Carta', grader: null, voto: null, certificato: null, valoreDichiaratoMicro: null, metadati: { fonte: 'das' } };
    await w.repo.aggiornaCarte(Array.from({ length: 250 }, (_, i) => ({ id: i + 1, dati })), new Date('2026-12-14T03:00:00Z'));
    expect(w.chiamate.map((c) => [c.percorso, c.corpo.carte.length])).toEqual([['/carte', 100], ['/carte', 100], ['/carte', 50]]);
    expect(w.chiamate[2]!.corpo.carte[49]).toEqual({ id: 250, dati, ora: '2026-12-14T03:00:00.000Z' });
  });

  it('controlli a lotti da 100, cambi da 1000', async () => {
    const w = fintoWorker();
    const controlli = Array.from({ length: 150 }, (_, i) => ({
      giorno: '2026-12-13', piattaforma: 'beezie' as const, totaleIndiceMicro: i, totaleDefillamaUsd: null, scartoQuota: null, allarme: false,
    }));
    await w.repo.salvaControlli(controlli);
    const giorno = (i: number) => new Date(Date.UTC(2020, 0, 1) + i * 86_400_000).toISOString().slice(0, 10);
    await w.repo.salvaCambi(Array.from({ length: 1500 }, (_, i) => ({ giorno: giorno(i), eurPerUsd: 0.9, fonte: 'BCE' })));
    expect(w.chiamate.map((c) => [c.percorso, (c.corpo.controlli ?? c.corpo.cambi).length])).toEqual([
      ['/controlli', 100], ['/controlli', 50], ['/cambi', 1000], ['/cambi', 500],
    ]);
  });

  it('aLotti: conta le voci e i byte, rifiuta una voce troppo grande senza mostrarla', () => {
    expect(aLotti([1, 2, 3, 4, 5], 2, 1000)).toEqual([[1, 2], [3, 4], [5]]);
    expect(aLotti(['a'.repeat(40), 'b'.repeat(40), 'c'.repeat(40)], 10, 100 + 90)).toEqual([['a'.repeat(40), 'b'.repeat(40)], ['c'.repeat(40)]]);
    expect(aLotti([], 10, 1000)).toEqual([]);
    const e = (() => { try { aLotti([`segreto${'x'.repeat(500)}`], 10, 200); } catch (x) { return x as Error; } })();
    expect(e).toBeInstanceOf(RangeError);
    expect(e!.message).not.toContain('segreto');
  });
});

describe('RepositoryHttp: errori e tentativi', () => {
  it('ritenta su 429 e 5xx con attesa crescente, poi riesce', async () => {
    const attese: number[] = [];
    let n = 0;
    const f = (async () => {
      n++;
      if (n === 1) return new Response('troppe', { status: 429 });
      if (n === 2) return errore(500, 'errore_interno');
      return Response.json({ giorno: null });
    }) as typeof fetch;
    const repo = new RepositoryHttp({ apiUrl: API, token: TOKEN, fetch: f, attendi: async (ms) => { attese.push(ms); }, attesaBaseMs: 100 });
    await expect(repo.ultimoGiornoCambio()).resolves.toBeNull();
    expect(n).toBe(3);
    expect(attese).toEqual([100, 200]);
  });

  it('ritenta gli errori di rete', async () => {
    let n = 0;
    const f = (async () => { if (++n < 3) throw new TypeError('fetch failed'); return Response.json({ ok: true }); }) as typeof fetch;
    await new RepositoryHttp({ apiUrl: API, token: TOKEN, fetch: f, attendi: senzaAttesa }).segnaLettura('https://p.test', new Date());
    expect(n).toBe(3);
  });

  it('dopo l\'ultimo tentativo propaga l\'errore con l\'operazione', async () => {
    const w = fintoWorker(() => new Response('', { status: 503 }));
    const e = await w.repo.salvaMovimenti([mov(1)]).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(ErroreApiIndicizzatore);
    expect((e as ErroreApiIndicizzatore).operazione).toBe('salva_movimenti');
    expect((e as ErroreApiIndicizzatore).stato).toBe(503);
    expect(w.chiamate).toHaveLength(4);
  });

  it('non ritenta un 400 e riporta codice e campo, senza indirizzi', async () => {
    const w = fintoWorker(() => errore(400, 'input_non_valido', 'Campo "wallet" non valido.'));
    const e = (await w.repo.haAcquistiPack(WALLET, 'courtyard').catch((x: unknown) => x)) as ErroreApiIndicizzatore;
    expect(w.chiamate).toHaveLength(1);
    expect(e.codice).toBe('input_non_valido');
    expect(e.message).toContain('acquisti_pack');
    expect(e.message).toContain('Campo "wallet" non valido.');
    expect(e.message).not.toContain(WALLET);
  });

  it('403: token rifiutato, con un messaggio che indica la variabile e non mostra il token né l\'URL', async () => {
    const w = fintoWorker(() => errore(403, 'non_autenticato'));
    const e = (await w.repo.caricaRegistro().catch((x: unknown) => x)) as ErroreApiIndicizzatore;
    expect(w.chiamate).toHaveLength(1);
    expect(e.message).toContain('INDICIZZATORE_TOKEN');
    expect(e.message).not.toContain(TOKEN);
    expect(e.message).not.toContain('workers.dev');
  });

  it('503 servizio_non_configurato: token assente sul Worker, nessun nuovo tentativo', async () => {
    const w = fintoWorker(() => errore(503, 'servizio_non_configurato'));
    const e = (await w.repo.caricaRegistro().catch((x: unknown) => x)) as ErroreApiIndicizzatore;
    expect(w.chiamate).toHaveLength(1);
    expect(e.message).toContain('Worker');
  });

  it('risposta con forma inattesa: errore chiaro', async () => {
    const w = fintoWorker(() => Response.json({ altro: 1 }));
    await expect(w.repo.statiDaLeggere(new Date(), 10, ['base'])).rejects.toThrow('stati_da_leggere: risposta non valida');
  });

  it('il messaggio dell\'API viene ripulito da indirizzi e URL', async () => {
    const w = fintoWorker(() => errore(400, 'input_non_valido', `Valore ${WALLET} su https://x.test/a`));
    const e = (await w.repo.aggiornaStati([stato]).catch((x: unknown) => x)) as Error;
    expect(e.message).not.toContain(WALLET);
    expect(e.message).not.toContain('x.test');
  });
});
