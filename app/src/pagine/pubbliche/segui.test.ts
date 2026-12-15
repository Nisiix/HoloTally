/**
 * "Segui" / "Non seguire più" sulla pagina di una carta e sulle Regole dei pack: solo con l'accesso;
 * nel Free un avviso Pro neutro al posto dell'azione, mai un pulsante che non funziona.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises } from '@vue/test-utils';
import PaginaCarta from './PaginaCarta.vue';
import PaginaRegole from './PaginaRegole.vue';
import { monta } from '../../test/monta.ts';
import { RIGA_CARTA_SEGUITA } from '../../test/fixture-pro.ts';
import { rispostaErrore, rispostePiano, scritture, senzaCorpo, simulaApi, type RispostaApi } from '../../test/api.ts';
import { azzeraRegistro, registro } from '../../test/ionic-finto.ts';
import { azzeraPiano } from '../../composables/usePiano.ts';
import { impostaSessionePerTest } from '../../composables/useSessione.ts';

vi.mock('../../servizi/ionic.ts', () => import('../../test/ionic-finto.ts'));

const CARTA = { id: 7, piattaforma: 'courtyard', chain: 'polygon', contratto: '0xc', token_id: '1', nome: 'Charizard', metadati: {} };
const REGOLA = { id: 1, piattaforma: 'courtyard', pack_slug: 'base.v2', nome: 'Pack base', url_fonte: 'https://courtyard.io/regole', letto_il: '2026-12-14T00:00:00Z', prezzo_micro: 25_000_000, hash: 'h' };

function apiCarta(piano: 'free' | 'pro', seguite: unknown[] = [], extra: Record<string, RispostaApi> = {}) {
  return simulaApi({
    ...rispostePiano(piano, true),
    'GET /api/dati/carte/7': CARTA,
    'GET /api/dati/carte/7/passaggi': [],
    'GET /api/dati/carte-seguite': seguite,
    'POST /api/dati/carte-seguite': RIGA_CARTA_SEGUITA,
    'DELETE /api/dati/carte-seguite/7': senzaCorpo,
    ...extra,
  });
}

beforeEach(() => {
  azzeraPiano();
  azzeraRegistro();
});

describe('Segui sulla pagina di una carta', () => {
  it('senza accesso: nessun pulsante e nessuna chiamata alle rotte dell\'utente', async () => {
    impostaSessionePerTest(null);
    const chiamate = apiCarta('pro');
    const { wrapper } = await monta(PaginaCarta, { props: { id: '7' } });
    expect(wrapper.find('h1').text()).toBe('Charizard');
    expect(wrapper.find('[data-test="segui"]').exists()).toBe(false);
    expect(wrapper.find('[data-test="avviso-pro"]').exists()).toBe(false);
    expect(chiamate.some((c) => c.percorso.endsWith('/carte-seguite') || c.percorso.endsWith('/piano'))).toBe(false);
  });

  it('Pro: Segui la aggiunge, poi Non seguire più la toglie', async () => {
    impostaSessionePerTest({ idUtente: 'u1', email: 'anna@example.com' });
    const chiamate = apiCarta('pro');
    const { wrapper } = await monta(PaginaCarta, { props: { id: '7' } });
    expect(wrapper.find('[data-test="segui"]').text()).toBe('Segui');
    await wrapper.find('[data-test="segui"]').trigger('click');
    await flushPromises();
    expect(wrapper.find('[data-test="segui"]').text()).toBe('Non seguire più');
    expect(wrapper.find('a[href="/app/seguiti"]').exists()).toBe(true);
    await wrapper.find('[data-test="segui"]').trigger('click');
    await flushPromises();
    expect(wrapper.find('[data-test="segui"]').text()).toBe('Segui');
    expect(scritture(chiamate)).toEqual(['POST /api/dati/carte-seguite', 'DELETE /api/dati/carte-seguite/7']);
    expect(registro.conferme).toEqual([]);
    expect(chiamate.find((c) => c.metodo === 'POST')?.corpo).toEqual({ cartaId: 7 });
    expect(registro.messaggi).toEqual(['Ora segui questa carta', 'Non segui più questa carta']);
  });

  it('Pro oltre il massimo: messaggio con il massimo del piano e pulsante invariato', async () => {
    impostaSessionePerTest({ idUtente: 'u1', email: 'anna@example.com' });
    apiCarta('pro', [], { 'POST /api/dati/carte-seguite': rispostaErrore(409, 'numero_massimo', { massimo: 100 }) });
    const { wrapper } = await monta(PaginaCarta, { props: { id: '7' } });
    await wrapper.find('[data-test="segui"]').trigger('click');
    await flushPromises();
    expect(registro.messaggi).toEqual(['Hai raggiunto il massimo del tuo piano (100). Rimuovine uno per aggiungerne un altro.']);
    expect(wrapper.find('[data-test="segui"]').text()).toBe('Segui');
  });

  it('Free: avviso Pro al posto del pulsante', async () => {
    impostaSessionePerTest({ idUtente: 'u1', email: 'anna@example.com' });
    const chiamate = apiCarta('free');
    const { wrapper } = await monta(PaginaCarta, { props: { id: '7' } });
    expect(wrapper.find('[data-test="segui"]').exists()).toBe(false);
    expect(wrapper.find('[data-test="avviso-pro"]').text()).toContain('Seguire una carta');
    expect(wrapper.find('[data-test="avviso-pro"] a[href="/piani"]').exists()).toBe(true);
    expect(scritture(chiamate)).toEqual([]);
  });

  it('Free che la seguiva già (dopo il Pro): può smettere di seguirla', async () => {
    impostaSessionePerTest({ idUtente: 'u1', email: 'anna@example.com' });
    const chiamate = apiCarta('free', [RIGA_CARTA_SEGUITA]);
    const { wrapper } = await monta(PaginaCarta, { props: { id: '7' } });
    expect(wrapper.find('[data-test="segui"]').text()).toBe('Non seguire più');
    await wrapper.find('[data-test="segui"]').trigger('click');
    await flushPromises();
    expect(registro.conferme).toEqual(['Non seguire più questa carta?']);
    expect(scritture(chiamate)).toEqual(['DELETE /api/dati/carte-seguite/7']);
    expect(wrapper.find('[data-test="segui"]').exists()).toBe(false);
    expect(wrapper.find('[data-test="avviso-pro"]').exists()).toBe(true);
  });

  it('errore nel leggere le carte seguite: messaggio e Riprova, senza azioni rotte', async () => {
    impostaSessionePerTest({ idUtente: 'u1', email: 'anna@example.com' });
    let fallisce = true;
    apiCarta('pro', [], { 'GET /api/dati/carte-seguite': () => (fallisce ? rispostaErrore(500, 'errore_interno') : []) });
    const { wrapper } = await monta(PaginaCarta, { props: { id: '7' } });
    expect(wrapper.find('[data-test="segui"]').exists()).toBe(false);
    expect(wrapper.find('[data-test="segui-errore"]').text()).toContain('Non riusciamo a leggere');
    fallisce = false;
    await wrapper.find('[data-test="segui-errore"] button').trigger('click');
    await flushPromises();
    expect(wrapper.find('[data-test="segui"]').text()).toBe('Segui');
  });
});

describe('Segui nelle Regole dei pack', () => {
  function apiRegole(piano: 'free' | 'pro', seguiti: unknown[] = []) {
    return simulaApi({
      ...rispostePiano(piano, true),
      'GET /api/dati/regole': [REGOLA, { ...REGOLA, id: 2, pack_slug: 'altro', nome: 'Pack altro' }],
      'GET /api/dati/pack-seguiti': seguiti,
      'POST /api/dati/pack-seguiti': { piattaforma: 'courtyard', pack_slug: 'base.v2', creato: '2026-12-15T00:00:00Z', nome: 'Pack base', ultima_modifica: null },
      'DELETE /api/dati/pack-seguiti/courtyard/base.v2': senzaCorpo,
    });
  }

  it('ogni pack ha un\'ancora per il link da Carte e pack seguiti', async () => {
    impostaSessionePerTest(null);
    apiRegole('pro');
    const { wrapper } = await monta(PaginaRegole);
    expect(wrapper.find('#pack-courtyard-base\\.v2').exists()).toBe(true);
    expect(wrapper.find('[data-test="segui-pack"]').exists()).toBe(false);
  });

  it('Pro: Segui su un pack e Non seguire più', async () => {
    impostaSessionePerTest({ idUtente: 'u1', email: 'anna@example.com' });
    const chiamate = apiRegole('pro');
    const { wrapper } = await monta(PaginaRegole);
    const pulsante = () => wrapper.find('#pack-courtyard-base\\.v2 [data-test="segui-pack"]');
    expect(pulsante().text()).toBe('Segui');
    await pulsante().trigger('click');
    await flushPromises();
    expect(pulsante().text()).toBe('Non seguire più');
    await pulsante().trigger('click');
    await flushPromises();
    expect(scritture(chiamate)).toEqual(['POST /api/dati/pack-seguiti', 'DELETE /api/dati/pack-seguiti/courtyard/base.v2']);
    expect(chiamate.find((c) => c.metodo === 'POST')?.corpo).toEqual({ piattaforma: 'courtyard', packSlug: 'base.v2' });
  });

  it('Free: un solo avviso Pro, Non seguire più solo sui pack che seguiva già', async () => {
    impostaSessionePerTest({ idUtente: 'u1', email: 'anna@example.com' });
    apiRegole('free', [{ piattaforma: 'courtyard', pack_slug: 'altro', creato: '2026-12-01T00:00:00Z', nome: 'Pack altro', ultima_modifica: null }]);
    const { wrapper } = await monta(PaginaRegole);
    expect(wrapper.findAll('[data-test="avviso-pro"]')).toHaveLength(1);
    expect(wrapper.find('[data-test="avviso-pro"]').text()).toContain('Seguire un pack');
    expect(wrapper.find('#pack-courtyard-base\\.v2 [data-test="segui-pack"]').exists()).toBe(false);
    expect(wrapper.find('#pack-courtyard-altro [data-test="segui-pack"]').text()).toBe('Non seguire più');
  });
});
