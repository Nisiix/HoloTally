import { describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Movimento } from '@holotally/core';
import { RepositorySupabase } from '../src/repository/supabase.ts';

interface Operazione { tabella: string; passi: Array<[string, unknown[]]> }
type Risposta = { data?: unknown; error?: { message: string } | null };

/** Finto client Supabase: registra la catena di chiamate e risponde con il gestore. */
function fintoSupabase(gestore: (op: Operazione) => Risposta = () => ({ data: [] })) {
  const operazioni: Operazione[] = [];
  const client = {
    from(tabella: string) {
      const op: Operazione = { tabella, passi: [] };
      operazioni.push(op);
      const builder: any = new Proxy({}, {
        get(_t, nome: string) {
          if (nome === 'then') {
            const r = gestore(op);
            return (ok: (v: unknown) => unknown) => Promise.resolve({ data: r.data ?? null, error: r.error ?? null }).then(ok);
          }
          return (...argomenti: unknown[]) => { op.passi.push([nome, argomenti]); return builder; };
        },
      });
      return builder;
    },
  };
  return { client: client as unknown as SupabaseClient, operazioni };
}

const passo = (op: Operazione, nome: string) => op.passi.find(([n]) => n === nome)?.[1];

const mov = (v: Partial<Movimento> = {}): Movimento => ({
  chain: 'polygon', tx: '0xt', indiceEvento: 3, data: '2026-12-01T10:00:00.000Z', wallet: '0xw', piattaforma: 'courtyard',
  tipo: 'acquisto_pack', importoMicro: 30_000_000, token: 'USDC', stimato: false, cartaRif: '0xc:7', controparte: '0xm', ...v,
});

describe('RepositorySupabase', () => {
  it('salva carte, movimenti e passaggi con upsert sulle chiavi univoche', async () => {
    const f = fintoSupabase((op) => {
      if (op.tabella === 'carte' && passo(op, 'select')) return { data: [{ id: 42, chain: 'polygon', contratto: '0xc', token_id: '7' }] };
      return { data: null };
    });
    await new RepositorySupabase(f.client).salvaMovimenti([mov(), mov({ wallet: '0xw2', tipo: 'vendita', cartaRif: null })]);
    const [carte, idCarte, movimenti, passaggi] = f.operazioni;
    expect(carte!.tabella).toBe('carte');
    expect(passo(carte!, 'upsert')).toEqual([
      [{ piattaforma: 'courtyard', chain: 'polygon', contratto: '0xc', token_id: '7' }],
      { onConflict: 'chain,contratto,token_id', ignoreDuplicates: true },
    ]);
    expect(idCarte!.tabella).toBe('carte');
    expect(movimenti!.tabella).toBe('movimenti');
    const [righe, opzioni] = passo(movimenti!, 'upsert') as [Array<Record<string, unknown>>, unknown];
    expect(opzioni).toEqual({ onConflict: 'chain,tx,indice_evento,wallet' });
    expect(righe[0]).toEqual({
      chain: 'polygon', tx: '0xt', indice_evento: 3, data: '2026-12-01T10:00:00.000Z', wallet: '0xw', piattaforma: 'courtyard',
      tipo: 'acquisto_pack', importo_micro: 30_000_000, token: 'USDC', stimato: false, carta_id: 42, controparte: '0xm',
    });
    expect(righe[1]!.carta_id).toBeNull();
    expect(passaggi!.tabella).toBe('passaggi_carta');
    expect(passo(passaggi!, 'upsert')).toEqual([
      [{ carta_id: 42, chain: 'polygon', tx: '0xt', indice_evento: 3, data: '2026-12-01T10:00:00.000Z', da: '0xm', a: '0xw', tipo: 'acquisto_pack', piattaforma: 'courtyard', prezzo_micro: 30_000_000 }],
      { onConflict: 'carta_id,chain,tx,indice_evento' },
    ]);
  });

  it('non fa nulla con un elenco vuoto', async () => {
    const f = fintoSupabase();
    await new RepositorySupabase(f.client).salvaMovimenti([]);
    expect(f.operazioni).toEqual([]);
  });

  it('propaga gli errori del database', async () => {
    const f = fintoSupabase(() => ({ error: { message: 'permission denied' } }));
    await expect(new RepositorySupabase(f.client).caricaRegistro()).rejects.toThrow('permission denied');
  });

  it('carica il registro convertendo i nomi delle colonne', async () => {
    const f = fintoSupabase(() => ({ data: [{ piattaforma: 'courtyard', chain: 'polygon', indirizzo: '0xa', ruolo: 'minter', valido_da: '2026-01-01', valido_a: null, fonte: 'x' }] }));
    await expect(new RepositorySupabase(f.client).caricaRegistro()).resolves.toEqual([
      { piattaforma: 'courtyard', chain: 'polygon', indirizzo: '0xa', ruolo: 'minter', validoDa: '2026-01-01', validoA: null, fonte: 'x' },
    ]);
  });

  it('salva gli indirizzi scoperti senza toccare quelli esistenti', async () => {
    const f = fintoSupabase();
    await new RepositorySupabase(f.client).salvaIndirizzi([
      { piattaforma: 'courtyard', chain: 'polygon', indirizzo: '0xa', ruolo: 'minter', validoDa: null, validoA: null, fonte: 'listMinterRoleMembers()' },
    ]);
    expect(passo(f.operazioni[0]!, 'upsert')![1]).toEqual({ onConflict: 'piattaforma,chain,indirizzo,ruolo', ignoreDuplicates: true });
  });

  it('piano migliore: stesse regole di pianoEffettivo tra tutti gli utenti che seguono l\'indirizzo', async () => {
    const futuro = '2099-01-01T00:00:00Z';
    const f = fintoSupabase((op) => {
      if (op.tabella === 'wallet_utente') return { data: [{ utente: 'u1' }, { utente: 'u2' }] };
      if (op.tabella === 'impostazioni') return { data: { valore: true } };
      if (op.tabella === 'abbonamenti') return { data: [{ utente: 'u2', stato: 'active', scadenza: futuro, prova_fino: null }] };
      return { data: [] };
    });
    const repo = new RepositorySupabase(f.client);
    await expect(repo.pianoMigliore('base', '0xw')).resolves.toBe('pro');
    expect(passo(f.operazioni[0]!, 'eq')).toEqual(['famiglia', 'evm']);
  });

  it('piano migliore: null se nessuno segue l\'indirizzo', async () => {
    const f = fintoSupabase(() => ({ data: [] }));
    await expect(new RepositorySupabase(f.client).pianoMigliore('solana', 'W')).resolves.toBeNull();
  });

  it('legge gli stati in scadenza filtrando per chain e convertendo le colonne', async () => {
    const f = fintoSupabase(() => ({ data: [{
      chain: 'solana', indirizzo: 'W', ultimo_cursore: null, storico_completo: false, ultima_lettura: null,
      prossima_lettura: '2026-12-14T09:00:00+00:00', errori_consecutivi: 0, ultimo_errore: null,
    }] }));
    const stati = await new RepositorySupabase(f.client).statiDaLeggere(new Date('2026-12-14T10:00:00Z'), 50, ['solana']);
    expect(stati[0]).toMatchObject({ chain: 'solana', storicoCompleto: false, prossimaLettura: '2026-12-14T09:00:00+00:00' });
    expect(passo(f.operazioni[0]!, 'in')).toEqual(['chain', ['solana']]);
    expect(passo(f.operazioni[0]!, 'limit')).toEqual([50]);
  });

  it('somma gli acquisti non stimati del giorno', async () => {
    const f = fintoSupabase(() => ({ data: [{ importo_micro: 1_000_000 }, { importo_micro: '2500000' }] }));
    await expect(new RepositorySupabase(f.client).totaleAcquistiGiorno('2026-12-13', 'courtyard')).resolves.toBe(3_500_000);
    const op = f.operazioni[0]!;
    expect(passo(op, 'gte')).toEqual(['data', '2026-12-13T00:00:00.000Z']);
    expect(passo(op, 'lt')).toEqual(['data', '2026-12-14T00:00:00.000Z']);
  });
});
