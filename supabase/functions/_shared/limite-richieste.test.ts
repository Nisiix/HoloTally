import { describe, expect, it } from 'vitest';
import { createHmac } from 'node:crypto';
import { ipDaRichiesta, limitaAnonimo } from './limite-richieste.ts';

const conIntestazioni = (h: Record<string, string>) => new Request('https://f.example', { headers: h });

describe('limite delle richieste anonime', () => {
  it("ricava l'IP preferendo l'intestazione del proxy", () => {
    expect(ipDaRichiesta(conIntestazioni({ 'cf-connecting-ip': '1.1.1.1', 'x-forwarded-for': '2.2.2.2, 3.3.3.3' }))).toBe('1.1.1.1');
    expect(ipDaRichiesta(conIntestazioni({ 'x-real-ip': '4.4.4.4', 'x-forwarded-for': '2.2.2.2' }))).toBe('4.4.4.4');
    expect(ipDaRichiesta(conIntestazioni({ 'x-forwarded-for': ' 2.2.2.2 , 3.3.3.3' }))).toBe('2.2.2.2');
    expect(ipDaRichiesta(conIntestazioni({}))).toBeNull();
  });
  it("consuma una richiesta con la chiave HMAC dell'IP, mai l'IP in chiaro", async () => {
    const chiamate: unknown[][] = [];
    await limitaAnonimo(conIntestazioni({ 'cf-connecting-ip': '1.1.1.1' }), {
      contatore: { consuma: async (...a) => { chiamate.push(a); return true; } },
      sale: 'sale', prefisso: 'anteprima', massimo: 5, finestraSecondi: 3600,
    });
    const atteso = `anteprima:${createHmac('sha256', 'sale').update('1.1.1.1').digest('hex')}`;
    expect(chiamate).toEqual([[atteso, 5, 3600]]);
  });
  it('oltre il limite: troppe_richieste', async () => {
    await expect(limitaAnonimo(conIntestazioni({}), {
      contatore: { consuma: async () => false }, sale: 's', prefisso: 'p', massimo: 5, finestraSecondi: 3600,
    })).rejects.toMatchObject({ codice: 'troppe_richieste' });
  });
  it('senza sale: servizio_non_configurato', async () => {
    await expect(limitaAnonimo(conIntestazioni({}), {
      contatore: { consuma: async () => true }, sale: undefined, prefisso: 'p', massimo: 5, finestraSecondi: 3600,
    })).rejects.toMatchObject({ codice: 'servizio_non_configurato' });
  });
});
