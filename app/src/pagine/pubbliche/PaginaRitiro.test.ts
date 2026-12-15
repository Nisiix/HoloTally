/**
 * Costo di ritiro: il calcolatore pubblico resta per tutti; confronto tra piattaforme e carte salvate
 * sono Pro (ordine fisso delle piattaforme, "Tariffa non disponibile" senza numeri).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, type VueWrapper } from '@vue/test-utils';
import PaginaRitiro from './PaginaRitiro.vue';
import { monta } from '../../test/monta.ts';
import { CONFRONTO_RITIRO } from '../../test/fixture-pro.ts';
import { maiRisposta, rispostaErrore, rispostePiano, scritture, senzaCorpo, simulaApi, type RispostaApi } from '../../test/api.ts';
import { azzeraRegistro, registro } from '../../test/ionic-finto.ts';
import { azzeraPiano } from '../../composables/usePiano.ts';
import { impostaSessionePerTest } from '../../composables/useSessione.ts';

vi.mock('../../servizi/ionic.ts', () => import('../../test/ionic-finto.ts'));

const ID = '00000000-0000-4000-8000-0000000000aa';
const TARIFFA = { id: 1, piattaforma: 'courtyard', paese: 'IT', spedizione_eur: 20, commissioni_eur: 5, sdoganamento_eur: 3, dazio_quota: 0, iva_quota: 0.22, origine_ue: false, fonte: 'https://courtyard.io', valido_dal: '2026-11-01' };
const SALVATA = { id: ID, carta_id: null, etichetta: 'Mew PSA 10', nome: null, valore_eur: 250, creato: '2026-12-01T00:00:00Z', aggiornato: '2026-12-01T00:00:00Z' };

function api(piano: 'free' | 'pro', extra: Record<string, RispostaApi> = {}) {
  return simulaApi({
    ...rispostePiano(piano, true),
    'GET /api/dati/tariffe-ritiro': [TARIFFA],
    'GET /api/dati/ritiro/confronto': CONFRONTO_RITIRO,
    'GET /api/dati/carte-ritiro': [SALVATA],
    'POST /api/dati/carte-ritiro': SALVATA,
    [`PUT /api/dati/carte-ritiro/${ID}`]: senzaCorpo,
    [`DELETE /api/dati/carte-ritiro/${ID}`]: senzaCorpo,
    [`GET /api/dati/carte-ritiro/${ID}/confronto`]: CONFRONTO_RITIRO,
    ...extra,
  });
}

const conAccesso = () => impostaSessionePerTest({ idUtente: 'u1', email: 'anna@example.com' });

async function scriviValore(wrapper: VueWrapper, valore: string) {
  await wrapper.find('[data-test="calcolatore"] input[inputmode="decimal"]').setValue(valore);
}

beforeEach(() => {
  azzeraPiano();
  azzeraRegistro();
});

describe('costo di ritiro: calcolatore pubblico', () => {
  it('senza accesso il calcolatore funziona, il confronto mostra l\'avviso Pro e nessuna rotta dell\'utente è chiamata', async () => {
    impostaSessionePerTest(null);
    const chiamate = api('pro');
    const { wrapper } = await monta(PaginaRitiro);
    await scriviValore(wrapper, '100');
    expect(wrapper.find('#titolo-risultato').exists()).toBe(true);
    expect(wrapper.text()).toContain('Costo totale del ritiro');
    expect(wrapper.find('[data-test="confronto"] [data-test="avviso-pro"]').text()).toContain('inclusi nel Pro');
    expect(wrapper.find('[data-test="confronta"]').exists()).toBe(false);
    expect(wrapper.find('[data-test="carte-salvate"]').exists()).toBe(false);
    expect(chiamate.map((c) => c.percorso)).toEqual(['/api/dati/tariffe-ritiro']);
  });
});

describe('costo di ritiro: confronto tra piattaforme (Pro)', () => {
  it('confronta il valore scritto: ordine fisso, fonte e data, "Tariffa non disponibile" senza numeri', async () => {
    conAccesso();
    const chiamate = api('pro');
    const { wrapper } = await monta(PaginaRitiro);
    expect(wrapper.find('[data-test="confronta"]').attributes('disabled')).toBeDefined();
    await scriviValore(wrapper, '150,5');
    await wrapper.find('[data-test="confronta"]').trigger('click');
    await flushPromises();
    expect(chiamate.find((c) => c.percorso === '/api/dati/ritiro/confronto')?.query).toBe('?valoreEur=150.5&paese=IT');
    const righe = wrapper.findAll('[data-test="confronto"] [data-test="voce-confronto"]');
    expect(righe.map((r) => r.find('th').text())).toEqual(['Collector Crypt', 'Courtyard', 'Phygitals', 'Beezie']);
    expect(righe[0]?.text()).toContain('Tariffa non disponibile');
    expect(righe[0]?.text()).not.toMatch(/\d/);
    expect(righe[1]?.text()).toContain('65,40');
    expect(righe[1]?.text()).toContain('Tariffa del 1 nov 2026 · Fonte: courtyard.io');
    expect(righe[2]?.text()).toContain('Tariffa non disponibile');
    expect(wrapper.find('[data-test="confronto"]').text()).toContain('non è una classifica');
  });

  it('errore del confronto: messaggio e Riprova', async () => {
    conAccesso();
    let fallisce = true;
    const chiamate = api('pro', { 'GET /api/dati/ritiro/confronto': () => (fallisce ? rispostaErrore(500, 'errore_interno') : CONFRONTO_RITIRO) });
    const { wrapper } = await monta(PaginaRitiro);
    await scriviValore(wrapper, '150');
    await wrapper.find('[data-test="confronta"]').trigger('click');
    await flushPromises();
    expect(wrapper.find('[data-test="confronto"] [role="alert"]').exists()).toBe(true);
    fallisce = false;
    await wrapper.find('[data-test="confronto"] [role="alert"] button').trigger('click');
    await flushPromises();
    expect(wrapper.findAll('[data-test="confronto"] [data-test="voce-confronto"]')).toHaveLength(4);
    expect(chiamate.filter((c) => c.percorso === '/api/dati/ritiro/confronto')).toHaveLength(2);
  });

  it('Free con l\'accesso: avviso Pro con il link ai Piani al posto del confronto', async () => {
    conAccesso();
    const chiamate = api('free', { 'GET /api/dati/carte-ritiro': [] });
    const { wrapper } = await monta(PaginaRitiro);
    expect(wrapper.find('[data-test="confronta"]').exists()).toBe(false);
    expect(wrapper.find('[data-test="confronto"] [data-test="avviso-pro"] a[href="/piani"]').exists()).toBe(true);
    expect(wrapper.find('[data-test="carte-salvate"]').exists()).toBe(false);
    expect(chiamate.some((c) => c.percorso === '/api/dati/ritiro/confronto')).toBe(false);
  });
});

describe('costo di ritiro: carte salvate', () => {
  it('caricamento: indicatore finché l\'elenco non arriva', async () => {
    conAccesso();
    api('pro', { 'GET /api/dati/carte-ritiro': maiRisposta });
    const { wrapper } = await monta(PaginaRitiro);
    expect(wrapper.find('[data-test="carte-salvate"] [role="status"]').exists()).toBe(true);
  });

  it('vuoto (Pro): spiega a cosa servono e mostra il modulo', async () => {
    conAccesso();
    api('pro', { 'GET /api/dati/carte-ritiro': [] });
    const { wrapper } = await monta(PaginaRitiro);
    const sezione = wrapper.find('[data-test="carte-salvate"]');
    expect(sezione.text()).toContain('Nessuna carta salvata');
    expect(sezione.find('form[data-test="modulo-carta-ritiro"]').exists()).toBe(true);
  });

  it('errore dell\'elenco: messaggio e Riprova', async () => {
    conAccesso();
    api('pro', { 'GET /api/dati/carte-ritiro': rispostaErrore(500, 'errore_interno') });
    const { wrapper } = await monta(PaginaRitiro);
    expect(wrapper.find('[data-test="carte-salvate"] [role="alert"]').text()).toContain('Riprova');
  });

  it('Pro: elenco con valore e conteggio, salva (validazione), modifica, elimina, confronto della carta', async () => {
    conAccesso();
    const chiamate = api('pro');
    const { wrapper } = await monta(PaginaRitiro);
    const sezione = () => wrapper.find('[data-test="carte-salvate"]');
    const voce = () => sezione().find('[data-test="carta-salvata"]');
    expect(voce().text()).toContain('Mew PSA 10');
    expect(voce().text()).toContain('250,00');
    expect(sezione().find('[data-test="conteggio-salvate"]').text()).toBe('1 di 50');

    const modulo = () => sezione().find('form[data-test="modulo-carta-ritiro"]');
    await modulo().trigger('submit');
    expect(modulo().text()).toContain('Scrivi un nome per la carta.');
    expect(scritture(chiamate)).toEqual([]);
    await modulo().find('[data-test="campo-etichetta"] input').setValue('Lugia PSA 9');
    await modulo().find('[data-test="campo-valore"] input').setValue('80');
    await modulo().trigger('submit');
    await flushPromises();
    expect(chiamate.find((c) => c.metodo === 'POST')?.corpo).toEqual({ cartaId: null, etichetta: 'Lugia PSA 9', valoreEur: 80 });
    expect(registro.messaggi).toContain('Carta salvata');

    await voce().find('[data-test="modifica"]').trigger('click');
    expect((modulo().find('[data-test="campo-etichetta"] input').element as HTMLInputElement).value).toBe('Mew PSA 10');
    await modulo().find('[data-test="campo-valore"] input').setValue('300');
    await modulo().trigger('submit');
    await flushPromises();
    expect(chiamate.find((c) => c.metodo === 'PUT')?.corpo).toEqual({ cartaId: null, etichetta: 'Mew PSA 10', valoreEur: 300 });

    await voce().find('[data-test="confronta-salvata"]').trigger('click');
    await flushPromises();
    expect(voce().findAll('[data-test="voce-confronto"]')).toHaveLength(4);
    expect(voce().find('[data-test="confronta-salvata"]').attributes('aria-expanded')).toBe('true');

    await voce().find('[data-test="elimina"]').trigger('click');
    await flushPromises();
    expect(registro.conferme).toEqual(['Eliminare questa carta salvata?']);
    expect(scritture(chiamate)).toEqual(['POST /api/dati/carte-ritiro', `PUT /api/dati/carte-ritiro/${ID}`, `DELETE /api/dati/carte-ritiro/${ID}`]);
  });

  it('Pro oltre il massimo: il messaggio dice il massimo del piano', async () => {
    conAccesso();
    api('pro', { 'POST /api/dati/carte-ritiro': rispostaErrore(409, 'numero_massimo', { massimo: 50 }) });
    const { wrapper } = await monta(PaginaRitiro);
    const modulo = wrapper.find('form[data-test="modulo-carta-ritiro"]');
    await modulo.find('[data-test="campo-etichetta"] input').setValue('Lugia');
    await modulo.find('[data-test="campo-valore"] input').setValue('80');
    await modulo.trigger('submit');
    await flushPromises();
    expect(registro.messaggi).toEqual(['Hai raggiunto il massimo del tuo piano (50). Rimuovine uno per aggiungerne un altro.']);
  });

  it('Free con carte salvate (dopo il Pro): le vede e le elimina, ma non le modifica né le confronta', async () => {
    conAccesso();
    const chiamate = api('free');
    const { wrapper } = await monta(PaginaRitiro);
    const sezione = wrapper.find('[data-test="carte-salvate"]');
    expect(sezione.text()).toContain('Mew PSA 10');
    expect(sezione.text()).toContain('Per aggiungerne, modificarle o confrontarle serve il Pro.');
    expect(sezione.find('[data-test="modifica"]').exists()).toBe(false);
    expect(sezione.find('[data-test="confronta-salvata"]').exists()).toBe(false);
    expect(sezione.find('form').exists()).toBe(false);
    await sezione.find('[data-test="elimina"]').trigger('click');
    await flushPromises();
    expect(scritture(chiamate)).toEqual([`DELETE /api/dati/carte-ritiro/${ID}`]);
  });
});
