/** Avvisi dei limiti a lotti piccoli: Cron Trigger, chiamata dell'indicizzatore e pulizia dei nonce. */
import { describe, expect, it } from 'vitest';
import type { LimiteAttivo } from '../../supabase/functions/avvisi/gestore.ts';
import { CRON_AVVISI, CRON_PULIZIA } from '../src/app.ts';
import { LOTTO_AVVISI, lottoDiLimiti } from '../src/servizi/avvisi.ts';
import { inserisciMovimento, SOL_1 } from './aiuti.ts';
import { corpo, creaBanco, TOKEN_INDICIZZATORE, type Banco } from './api.ts';

const ORA = new Date('2026-12-14T10:00:00.000Z');

function limite(i: number, ultimoAvviso: string | null = null): LimiteAttivo {
  return { id: `l${i}`, utente: 'u', periodo: 'mese', piattaforma: null, importoEur: 1, canale: 'email', attivo: true, ultimoAvviso };
}

async function preparaUtenteOltreIlLimite(b: Banco) {
  const { cookie, id } = await b.accedi('a@esempio.it');
  await b.richiesta('POST', '/api/dati/wallet', { cookie, corpo: { indirizzo: SOL_1 } });
  await b.richiesta('POST', '/api/dati/limiti', { cookie, corpo: { periodo: 'mese', piattaforma: null, importoEur: 10, canale: 'email', attivo: true } });
  await b.richiesta('PUT', '/api/dati/preferenze', { cookie, corpo: { lingua: 'it', consensoEmail: true, consensoPush: false } });
  await b.db.prepare(`insert into cambi_eur (giorno, eur_per_usd) values ('2026-12-01', 0.9)`).run();
  await inserisciMovimento(b.db, { wallet: SOL_1, data: '2026-12-05T10:00:00.000Z', importo: 50_000_000 });
  return { cookie, id };
}

describe('lotto di limiti', () => {
  it('esclude quelli già avvisati nel periodo corrente', () => {
    const scelti = lottoDiLimiti([limite(1, '2026-12-02T00:00:00Z'), limite(2, '2026-11-20T00:00:00Z'), limite(3)], ORA);
    expect(scelti.map((l) => l.id)).toEqual(['l2', 'l3']);
  });

  it('al massimo LOTTO_AVVISI, con una finestra che ruota ogni quarto d\'ora', () => {
    const tutti = Array.from({ length: 50 }, (_, i) => limite(i));
    const primo = lottoDiLimiti(tutti, ORA);
    const dopo = lottoDiLimiti(tutti, new Date(ORA.getTime() + 15 * 60_000));
    expect(primo).toHaveLength(LOTTO_AVVISI);
    expect(new Set(primo.map((l) => l.id))).not.toEqual(new Set(dopo.map((l) => l.id)));
    // In abbastanza turni ogni limite viene valutato.
    const visti = new Set<string>();
    for (let t = 0; t < 10; t++) for (const l of lottoDiLimiti(tutti, new Date(ORA.getTime() + t * 15 * 60_000))) visti.add(l.id);
    expect(visti.size).toBe(50);
  });
});

describe('esecuzione', () => {
  it('Cron Trigger: invia l\'email di avviso una volta sola nel periodo', async () => {
    const b = creaBanco();
    b.ora.valore = ORA;
    const { id } = await preparaUtenteOltreIlLimite(b);
    const prima = b.chiamate.length;
    await b.worker.scheduled({ cron: CRON_AVVISI }, b.env);
    const email = b.chiamate.slice(prima).filter((c) => c.url === 'https://api.resend.com/emails');
    expect(email).toHaveLength(1);
    expect(JSON.parse(email[0]!.corpo).to).toEqual(['a@esempio.it']);
    expect(await b.db.prepare('select ultimo_avviso from limiti where utente = ?1').bind(id).first<string>('ultimo_avviso')).toBe(ORA.toISOString());
    await b.worker.scheduled({ cron: CRON_AVVISI }, b.env);
    expect(b.chiamate.slice(prima).filter((c) => c.url === 'https://api.resend.com/emails')).toHaveLength(1);
    expect(b.log.join('\n')).not.toContain('a@esempio.it');
  });

  it('chiamata dell\'indicizzatore: stesso giro, con il riepilogo', async () => {
    const b = creaBanco();
    b.ora.valore = ORA;
    await preparaUtenteOltreIlLimite(b);
    const r = await b.richiesta('POST', '/api/interno/indicizzatore/avvisi', { intestazioni: { Authorization: `Bearer ${TOKEN_INDICIZZATORE}` }, corpo: {} });
    expect(await corpo(r)).toEqual({ limiti: 1, avvisati: 1, senzaConsenso: 0, errori: 0 });
  });

  it('pulizia giornaliera: elimina i nonce scaduti da più di un giorno', async () => {
    const b = creaBanco();
    const { id } = await b.accedi('a@esempio.it');
    await b.db.prepare(`insert into nonce_firma (utente, famiglia, indirizzo, messaggio, scade) values (?1, 'solana', ?2, 'm', '2020-01-01T00:00:00.000Z')`)
      .bind(id, SOL_1).run();
    await b.worker.scheduled({ cron: CRON_PULIZIA }, b.env);
    expect(await b.db.prepare('select count(*) as n from nonce_firma').first<number>('n')).toBe(0);
  });
});
