import { describe, expect, it } from 'vitest';
import { caricaConfig, ErroreConfigurazione } from '../src/config.ts';

const completo = {
  HOLOTALLY_API_URL: 'https://holotally.prova.workers.dev/',
  INDICIZZATORE_TOKEN: 'segreto',
  SOLANA_RPC_URL: 'https://sol.test/chiave',
  POLYGON_RPC_URL: 'https://polygon.test/chiave',
  BASE_RPC_URL: 'https://base.test/chiave',
};

const erroreDi = (env: Record<string, string | undefined>) => {
  try {
    caricaConfig(env);
  } catch (e) {
    return e as Error;
  }
  throw new Error('nessun errore');
};

describe('caricaConfig', () => {
  it('legge le variabili d\'ambiente e toglie la barra finale dall\'URL del Worker', () => {
    const c = caricaConfig(completo);
    expect(c.apiUrl).toBe('https://holotally.prova.workers.dev');
    expect(c.token).toBe('segreto');
    expect(c.rpc).toEqual({ solana: completo.SOLANA_RPC_URL, polygon: completo.POLYGON_RPC_URL, base: completo.BASE_RPC_URL });
    expect(c.avvisi).toEqual([]);
  });

  it('fallisce con un errore chiaro se mancano le variabili dell\'API, senza mostrarne i valori', () => {
    const errore = erroreDi({ HOLOTALLY_API_URL: 'https://x.workers.dev' });
    expect(errore).toBeInstanceOf(ErroreConfigurazione);
    expect(errore.message).toContain('INDICIZZATORE_TOKEN');
    expect(errore.message).not.toContain('x.workers.dev');
    expect(erroreDi({ INDICIZZATORE_TOKEN: 'segreto' }).message).toContain('HOLOTALLY_API_URL');
    expect(erroreDi({ INDICIZZATORE_TOKEN: 'segreto' }).message).not.toContain('segreto');
  });

  it('non chiede più le variabili di Supabase', () => {
    expect(() => caricaConfig(completo)).not.toThrow();
    expect(erroreDi({}).message).not.toContain('SUPABASE');
  });

  it('accetta http solo in locale: il token non viaggia in chiaro su Internet', () => {
    expect(caricaConfig({ ...completo, HOLOTALLY_API_URL: 'http://localhost:8787' }).apiUrl).toBe('http://localhost:8787');
    expect(caricaConfig({ ...completo, HOLOTALLY_API_URL: 'http://127.0.0.1:8787' }).apiUrl).toBe('http://127.0.0.1:8787');
    const e = erroreDi({ ...completo, HOLOTALLY_API_URL: 'http://holotally.prova.workers.dev' });
    expect(e).toBeInstanceOf(ErroreConfigurazione);
    expect(e.message).toContain('HOLOTALLY_API_URL');
    expect(e.message).not.toContain('prova');
  });

  it('salta le chain senza URL con un avviso', () => {
    const c = caricaConfig({ ...completo, POLYGON_RPC_URL: '', BASE_RPC_URL: undefined });
    expect(c.rpc).toEqual({ solana: completo.SOLANA_RPC_URL });
    expect(c.avvisi).toEqual(['POLYGON_RPC_URL assente: polygon saltata', 'BASE_RPC_URL assente: base saltata']);
  });

  it('rifiuta un URL non valido', () => {
    expect(() => caricaConfig({ ...completo, SOLANA_RPC_URL: 'nodo-locale' })).toThrow(ErroreConfigurazione);
    expect(() => caricaConfig({ ...completo, HOLOTALLY_API_URL: 'holotally' })).toThrow(ErroreConfigurazione);
  });
});
