/**
 * Impostazioni, sezione "Account di test": compare solo per gli account di test del manutentore;
 * l'interruttore "Pro di prova" chiama PUT /api/dati/account-test e ricarica il piano, così le funzioni
 * Pro compaiono subito nell'app.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises } from '@vue/test-utils';
import PaginaImpostazioni from './PaginaImpostazioni.vue';
import PaginaSeguiti from './PaginaSeguiti.vue';
import { monta } from '../../test/monta.ts';
import { maiRisposta, rispostaErrore, scritture, simulaApi, type ChiamataApi, type RispostaApi } from '../../test/api.ts';
import { azzeraRegistro, registro } from '../../test/ionic-finto.ts';
import { azzeraPiano, usePiano } from '../../composables/usePiano.ts';
import { impostaSessionePerTest } from '../../composables/useSessione.ts';

vi.mock('../../servizi/ionic.ts', () => import('../../test/ionic-finto.ts'));

const PREFERENZE = { lingua: 'it', consenso_email: false, consenso_push: false, aggiornato: '2026-12-01T00:00:00.000Z' };

/** API con il Pro spento per tutti; `test` = account di test con il Pro forzato acceso o spento. */
function api(test: { proForzato: boolean } | null, extra: Record<string, RispostaApi> = {}) {
  const stato = { proForzato: test?.proForzato ?? false };
  const chiamate = simulaApi({
    'GET /api/dati/preferenze': PREFERENZE,
    'GET /api/dati/pro-attivo': { proAttivo: false },
    'GET /api/dati/abbonamento': null,
    'GET /api/dati/carte-seguite': [],
    'GET /api/dati/pack-seguiti': [],
    'GET /api/dati/piano': () => ({ piano: stato.proForzato ? 'pro' : 'free', accountTest: test !== null, proForzato: stato.proForzato }),
    'PUT /api/dati/account-test': (c: ChiamataApi) => {
      stato.proForzato = (c.corpo as { proForzato: boolean }).proForzato;
      return { proForzato: stato.proForzato };
    },
    ...extra,
  });
  return chiamate;
}

/** L'interruttore di Ionic emette `ionChange` con lo stato scelto dall'utente. */
async function scegli(elemento: Element, acceso: boolean): Promise<void> {
  elemento.dispatchEvent(new CustomEvent('ionChange', { detail: { checked: acceso } }));
  await flushPromises();
}

const sezione = '[data-test="account-test"]';

/** Proprietà booleana dell'interruttore: in jsdom Ionic non è caricato e Vue la scrive come attributo "true"/"false". */
function vero(elemento: Element, nome: 'checked' | 'disabled'): boolean {
  return elemento.getAttribute(nome) === 'true';
}

describe('Impostazioni: account di test', () => {
  beforeEach(() => {
    azzeraPiano();
    azzeraRegistro();
    impostaSessionePerTest({ idUtente: 'u1', email: 'persona@example.com' });
  });

  it('nascosta per un utente normale', async () => {
    api(null);
    const { wrapper } = await monta(PaginaImpostazioni);
    expect(wrapper.find('#titolo-piano').exists()).toBe(true);
    expect(wrapper.find(sezione).exists()).toBe(false);
    expect(wrapper.text()).not.toContain('Account di test');
  });

  it('visibile per un account di test: titolo, interruttore con etichetta e spiegazione', async () => {
    api({ proForzato: false });
    const { wrapper } = await monta(PaginaImpostazioni);
    const card = wrapper.find(sezione);
    expect(card.find('h2').text()).toBe('Account di test');
    const toggle = card.find('ion-toggle');
    expect(toggle.text()).toBe('Pro di prova');
    expect(toggle.element.getAttribute('aria-describedby')).toBe(card.find('p').attributes('id'));
    expect(vero(toggle.element, 'checked')).toBe(false);
    expect(vero(toggle.element, 'disabled')).toBe(false);
    expect(card.text()).toContain('Attiva le funzioni Pro solo su questo account, per provarle. Non cambia nulla per gli altri utenti.');
  });

  it('accendere chiama PUT, ricarica il piano e toglie l\'avviso Pro', async () => {
    const chiamate = api({ proForzato: false });
    const { wrapper } = await monta(PaginaImpostazioni);
    expect(usePiano().pro.value).toBe(false);
    expect((await monta(PaginaSeguiti)).wrapper.find('[data-test="avviso-pro"]').exists()).toBe(true);
    const letturePrima = chiamate.filter((c) => c.percorso === '/api/dati/piano').length;

    await scegli(wrapper.find(`${sezione} ion-toggle`).element, true);

    expect(scritture(chiamate)).toEqual(['PUT /api/dati/account-test']);
    expect(chiamate.find((c) => c.metodo === 'PUT')?.corpo).toEqual({ proForzato: true });
    expect(chiamate.filter((c) => c.percorso === '/api/dati/piano').length).toBe(letturePrima + 1);
    expect(usePiano().pro.value).toBe(true);
    expect(usePiano().proForzato.value).toBe(true);
    expect(registro.messaggi).toContain('Pro di prova attivato');
    expect(wrapper.find('.rc-chip').text()).toContain('Pro');
    // Le pagine mostrano AvvisoPro solo con `!pro`: con il Pro forzato non compare più.
    expect((await monta(PaginaSeguiti)).wrapper.find('[data-test="avviso-pro"]').exists()).toBe(false);

    await scegli(wrapper.find(`${sezione} ion-toggle`).element, false);
    expect(chiamate.filter((c) => c.metodo === 'PUT').map((c) => c.corpo)).toEqual([{ proForzato: true }, { proForzato: false }]);
    expect(usePiano().pro.value).toBe(false);
    expect(registro.messaggi).toContain('Pro di prova disattivato');
  });

  it('durante il salvataggio l\'interruttore è disattivato', async () => {
    api({ proForzato: false }, { 'PUT /api/dati/account-test': maiRisposta });
    const { wrapper } = await monta(PaginaImpostazioni);
    await scegli(wrapper.find(`${sezione} ion-toggle`).element, true);
    expect(vero(wrapper.find(`${sezione} ion-toggle`).element, 'disabled')).toBe(true);
    expect(vero(wrapper.find(`${sezione} ion-toggle`).element, 'checked')).toBe(true);
    expect(wrapper.find(sezione).attributes('aria-busy')).toBe('true');
  });

  it('errore: messaggio, interruttore riportato allo stato precedente, piano invariato', async () => {
    const chiamate = api({ proForzato: false }, { 'PUT /api/dati/account-test': rispostaErrore(500, 'errore_interno') });
    const { wrapper } = await monta(PaginaImpostazioni);
    const letturePrima = chiamate.filter((c) => c.percorso === '/api/dati/piano').length;
    await scegli(wrapper.find(`${sezione} ion-toggle`).element, true);
    expect(registro.messaggi).toContain('Errore del servizio. Riprova tra poco.');
    expect(vero(wrapper.find(`${sezione} ion-toggle`).element, 'checked')).toBe(false);
    expect(vero(wrapper.find(`${sezione} ion-toggle`).element, 'disabled')).toBe(false);
    expect(chiamate.filter((c) => c.percorso === '/api/dati/piano').length).toBe(letturePrima);
    expect(usePiano().pro.value).toBe(false);
  });

  it('con il Pro forzato acceso la card del piano non dice che il Pro non è disponibile', async () => {
    api({ proForzato: true });
    const { wrapper } = await monta(PaginaImpostazioni);
    expect(vero(wrapper.find(`${sezione} ion-toggle`).element, 'checked')).toBe(true);
    expect(wrapper.text()).not.toContain('Il Pro non è ancora disponibile');
    expect(wrapper.text()).toContain('Funzioni Pro attive su questo account di test');
  });

  it('testi in inglese', async () => {
    api({ proForzato: false });
    const { wrapper } = await monta(PaginaImpostazioni, { lingua: 'en' });
    expect(wrapper.find(`${sezione} h2`).text()).toBe('Test account');
    expect(wrapper.find(`${sezione} ion-toggle`).text()).toBe('Test Pro');
  });
});
