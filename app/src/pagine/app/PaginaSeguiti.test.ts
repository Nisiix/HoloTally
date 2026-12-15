import { beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises } from '@vue/test-utils';
import App from '../../App.vue';
import PaginaSeguiti from './PaginaSeguiti.vue';
import { monta } from '../../test/monta.ts';
import { maiRisposta, rispostaErrore, senzaCorpo, rispostePiano, scritture, simulaApi, type RispostaApi } from '../../test/api.ts';
import { azzeraRegistro, registro } from '../../test/ionic-finto.ts';
import { azzeraPiano } from '../../composables/usePiano.ts';
import { impostaSessionePerTest } from '../../composables/useSessione.ts';
import { RIGA_CARTA_SEGUITA } from '../../test/fixture-pro.ts';

vi.mock('../../servizi/ionic.ts', () => import('../../test/ionic-finto.ts'));

const PACK = { piattaforma: 'courtyard', pack_slug: 'base.v2', creato: '2026-12-01T00:00:00Z', nome: 'Pack base', ultima_modifica: '2026-12-14T00:00:00Z' };

function api(piano: 'free' | 'pro', extra: Record<string, RispostaApi> = {}, proAttivo = piano === 'pro') {
  return simulaApi({
    ...rispostePiano(piano, proAttivo),
    'GET /api/dati/carte-seguite': [RIGA_CARTA_SEGUITA],
    'GET /api/dati/pack-seguiti': [PACK],
    'PUT /api/dati/carte-seguite/7': senzaCorpo,
    'DELETE /api/dati/carte-seguite/7': senzaCorpo,
    'DELETE /api/dati/pack-seguiti/courtyard/base.v2': senzaCorpo,
    ...extra,
  });
}

describe('pagina Carte e pack seguiti', () => {
  beforeEach(() => {
    azzeraPiano();
    azzeraRegistro();
    impostaSessionePerTest({ idUtente: 'u1', email: 'anna@example.com' });
  });

  it('caricamento: indicatore finché l\'API non risponde', async () => {
    api('pro', { 'GET /api/dati/carte-seguite': maiRisposta });
    const { wrapper } = await monta(PaginaSeguiti);
    expect(wrapper.find('h1').text()).toBe('Carte e pack seguiti');
    expect(wrapper.find('[role="status"]').exists()).toBe(true);
  });

  it('vuoto: spiega come seguire e porta a certificati e regole', async () => {
    api('pro', { 'GET /api/dati/carte-seguite': [], 'GET /api/dati/pack-seguiti': [] });
    const { wrapper } = await monta(PaginaSeguiti);
    expect(wrapper.text()).toContain('Non segui ancora carte o pack');
    expect(wrapper.find('a[href="/certificato"]').exists()).toBe(true);
    expect(wrapper.find('a[href="/regole"]').exists()).toBe(true);
    expect(wrapper.find('[data-test="avviso-pro"]').exists()).toBe(false);
  });

  it('errore: messaggio e Riprova, che ricarica i dati', async () => {
    let fallisce = true;
    api('pro', { 'GET /api/dati/carte-seguite': () => (fallisce ? rispostaErrore(500, 'errore_interno') : [RIGA_CARTA_SEGUITA]) });
    const { wrapper } = await monta(PaginaSeguiti);
    expect(wrapper.find('[role="alert"]').text()).toContain('Errore del servizio');
    fallisce = false;
    await wrapper.find('[role="alert"] button').trigger('click');
    await flushPromises();
    expect(wrapper.findAll('[data-test="carta-seguita"]')).toHaveLength(1);
  });

  it('Pro: proprietario, ultima vendita, prezzo per piattaforma con la fonte, differenza e conteggio', async () => {
    api('pro');
    const { wrapper } = await monta(PaginaSeguiti);
    const carta = wrapper.find('[data-test="carta-seguita"]');
    expect(carta.find('a[href="/carta/7"]').text()).toBe('Charizard');
    expect(carta.text()).toContain('0x3c49…c3359');
    expect(carta.text()).toContain('120,00 USDC su Courtyard il 5 dic 2026');
    const righe = carta.findAll('[data-test="prezzi-piattaforma"] tbody tr').map((r) => r.text());
    expect(righe[0]).toContain('Collector Crypt');
    expect(righe[0]).toContain('130,00 USDC');
    expect(righe[0]).toContain('Valore dichiarato al 9 dic 2026');
    expect(righe[1]).toContain('Ultima vendita del 5 dic 2026');
    expect(carta.text()).toContain('30%');
    expect(carta.text()).toContain('La differenza raggiunge la tua soglia.');
    expect(wrapper.text()).toContain('Gli annunci in vendita non vengono letti.');
    expect(wrapper.find('[data-test="conteggio-carte"]').text()).toBe('1 di 100');
    expect(wrapper.find('[data-test="conteggio-pack"]').text()).toBe('1 di 50');
    expect(wrapper.find('[data-test="avviso-pro"]').exists()).toBe(false);
  });

  it('carta con un prezzo su una sola piattaforma: nessun confronto, detto in chiaro', async () => {
    api('pro', { 'GET /api/dati/carte-seguite': [{ ...RIGA_CARTA_SEGUITA, differenza: null, ultima_vendita: null, carta: { ...RIGA_CARTA_SEGUITA.carta, proprietario: null } }] });
    const { wrapper } = await monta(PaginaSeguiti);
    const carta = wrapper.find('[data-test="carta-seguita"]');
    expect(carta.text()).toContain('Nessun confronto');
    expect(carta.text()).toContain('Nessuna vendita registrata');
    expect(carta.find('[data-test="prezzi-piattaforma"]').exists()).toBe(false);
  });

  it('Pro: cambia la soglia, la spegne e rifiuta un valore fuori intervallo', async () => {
    const chiamate = api('pro');
    const { wrapper } = await monta(PaginaSeguiti);
    const soglia = () => wrapper.find('[data-test="soglia"]');
    expect((soglia().find('input[inputmode="numeric"]').element as HTMLInputElement).value).toBe('20');

    await soglia().find('input[inputmode="numeric"]').setValue('3');
    await soglia().trigger('submit');
    expect(soglia().text()).toContain('Scrivi un numero intero da 5 a 200.');
    expect(scritture(chiamate)).toEqual([]);

    await soglia().find('input[inputmode="numeric"]').setValue('35');
    await soglia().trigger('submit');
    await flushPromises();
    await soglia().find('input[type="checkbox"]').setValue(false);
    await soglia().trigger('submit');
    await flushPromises();
    expect(chiamate.filter((c) => c.metodo === 'PUT').map((c) => c.corpo)).toEqual([{ sogliaDifferenzaPct: 35 }, { sogliaDifferenzaPct: null }]);
    expect(registro.messaggi).toEqual(['Avviso aggiornato', 'Avviso aggiornato']);
  });

  it('Free con il Pro attivo: avviso Pro con il link ai Piani, nessuna modifica, ma può togliere carte e pack', async () => {
    const chiamate = api('free', {}, true);
    const { wrapper } = await monta(PaginaSeguiti);
    const avviso = wrapper.find('[data-test="avviso-pro"]');
    expect(avviso.text()).toContain('incluso nel Pro');
    expect(avviso.find('a[href="/piani"]').exists()).toBe(true);
    expect(avviso.text()).not.toContain('non è ancora attivo');
    expect(wrapper.find('[data-test="soglia"]').exists()).toBe(false);
    expect(wrapper.find('[data-test="carta-seguita"]').text()).toContain('Avviso sulla differenza di prezzo: dal 20%');

    await wrapper.find('[data-test="carta-seguita"] [data-test="rimuovi"]').trigger('click');
    await flushPromises();
    await wrapper.find('[data-test="pack-seguito"] [data-test="rimuovi"]').trigger('click');
    await flushPromises();
    expect(registro.conferme).toEqual(['Non seguire più questa carta?', 'Non seguire più questo pack?']);
    expect(scritture(chiamate)).toEqual(['DELETE /api/dati/carte-seguite/7', 'DELETE /api/dati/pack-seguiti/courtyard/base.v2']);
    expect(registro.messaggi).toEqual(['Non segui più questa carta', 'Non segui più questo pack']);
  });

  it('se l\'utente annulla la conferma non toglie nulla', async () => {
    const chiamate = api('pro');
    registro.conferma = false;
    const { wrapper } = await monta(PaginaSeguiti);
    await wrapper.find('[data-test="carta-seguita"] [data-test="rimuovi"]').trigger('click');
    await flushPromises();
    expect(scritture(chiamate)).toEqual([]);
  });

  it('Pro non ancora attivo: avviso Pro che lo dice', async () => {
    api('free', {}, false);
    const { wrapper } = await monta(PaginaSeguiti);
    expect(wrapper.find('[data-test="avviso-pro"]').text()).toContain('Il Pro non è ancora attivo');
  });

  it('pack seguito: nome, data delle regole e link alla scheda del pack nelle Regole', async () => {
    api('pro', { 'GET /api/dati/pack-seguiti': [PACK, { ...PACK, pack_slug: 'nuovo', nome: null, ultima_modifica: null }] });
    const { wrapper } = await monta(PaginaSeguiti);
    const [primo, secondo] = wrapper.findAll('[data-test="pack-seguito"]');
    expect(primo?.text()).toContain('Pack base');
    expect(primo?.text()).toContain('Ultima modifica: 14 dic 2026');
    expect(primo?.find('a').attributes('href')).toBe('/regole#pack-courtyard-base.v2');
    expect(secondo?.text()).toContain('nuovo');
    expect(secondo?.text()).toContain('Regole non ancora lette');
  });

  it('è nella navigazione dell\'area personale e si apre da /app/seguiti', async () => {
    api('pro');
    const { wrapper, router } = await monta(App, { percorso: '/app/seguiti' });
    expect(router.currentRoute.value.path).toBe('/app/seguiti');
    expect(wrapper.find('h1').text()).toBe('Carte e pack seguiti');
    expect(wrapper.find('nav a[href="/app/seguiti"]').text()).toContain('Seguiti');
  });
});
