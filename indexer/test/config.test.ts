import { describe, expect, it } from 'vitest';
import { caricaConfig, ErroreConfigurazione } from '../src/config.ts';

const completo = {
  SUPABASE_URL: 'https://progetto.supabase.co',
  SUPABASE_SERVICE_ROLE_KEY: 'segreto',
  SOLANA_RPC_URL: 'https://sol.test/chiave',
  POLYGON_RPC_URL: 'https://polygon.test/chiave',
  BASE_RPC_URL: 'https://base.test/chiave',
};

describe('caricaConfig', () => {
  it('legge le variabili d\'ambiente', () => {
    const c = caricaConfig(completo);
    expect(c.supabaseUrl).toBe('https://progetto.supabase.co');
    expect(c.rpc).toEqual({ solana: completo.SOLANA_RPC_URL, polygon: completo.POLYGON_RPC_URL, base: completo.BASE_RPC_URL });
    expect(c.avvisi).toEqual([]);
  });

  it('fallisce con un errore chiaro se mancano le variabili di Supabase, senza mostrarne i valori', () => {
    const errore = (() => { try { caricaConfig({ SUPABASE_URL: 'https://x.supabase.co' }); } catch (e) { return e; } })();
    expect(errore).toBeInstanceOf(ErroreConfigurazione);
    expect((errore as Error).message).toContain('SUPABASE_SERVICE_ROLE_KEY');
    expect((errore as Error).message).not.toContain('x.supabase.co');
  });

  it('salta le chain senza URL con un avviso', () => {
    const c = caricaConfig({ ...completo, POLYGON_RPC_URL: '', BASE_RPC_URL: undefined });
    expect(c.rpc).toEqual({ solana: completo.SOLANA_RPC_URL });
    expect(c.avvisi).toEqual(['POLYGON_RPC_URL assente: polygon saltata', 'BASE_RPC_URL assente: base saltata']);
  });

  it('rifiuta un URL non valido', () => {
    expect(() => caricaConfig({ ...completo, SOLANA_RPC_URL: 'nodo-locale' })).toThrow(ErroreConfigurazione);
  });
});
