import { describe, expect, it } from 'vitest';
import { flushPromises } from '@vue/test-utils';
import App from '../App.vue';
import GuscioPubblico from '../componenti/GuscioPubblico.vue';
import GuscioApp from '../componenti/GuscioApp.vue';
import PiePagina from '../componenti/PiePagina.vue';
import { monta } from '../test/monta.ts';
import { impostaSessionePerTest } from '../composables/useSessione.ts';

describe('Guida', () => {
  it('si apre su /guida con indice, ricerca e sezioni', async () => {
    const { wrapper } = await monta(App, { percorso: '/guida' });
    expect(wrapper.find('h1').text()).toBe('Guida');
    expect(wrapper.find('#primi-passi').exists()).toBe(true);
    expect(wrapper.find('#indirizzi').text()).toContain('Courtyard');
    expect(wrapper.find('#indirizzi').text()).toContain('Privy');
    expect(wrapper.find('#faq').exists()).toBe(true);
    expect(wrapper.find('#contatti a[href^="mailto:"]').exists()).toBe(true);
    expect(wrapper.find('input[type="search"]').exists()).toBe(true);
  });

  it('ha una sezione per ogni funzione Pro, con i limiti dei dati sui prezzi, in italiano e in inglese', async () => {
    for (const [lingua, annunci, fisso] of [
      ['it', 'non leggiamo gli annunci in vendita', 'non è una classifica'],
      ['en', 'we do not read listings for sale', 'this is not a ranking'],
    ] as const) {
      const { wrapper } = await monta(App, { percorso: '/guida', lingua });
      for (const id of ['carte-seguite', 'differenze-prezzo', 'pack-seguiti', 'ritiro-confronto']) {
        expect(wrapper.find(`#${id}`).exists(), `${lingua} ${id}`).toBe(true);
      }
      expect(wrapper.find('#differenze-prezzo').text()).toContain(annunci);
      expect(wrapper.find('#differenze-prezzo').text()).toContain('90');
      expect(wrapper.find('#ritiro-confronto').text()).toContain(fisso);
      expect(wrapper.find('#faq').text()).toContain(lingua === 'it' ? 'Tariffa non disponibile' : 'Rate not available');
    }
  });

  it('la ricerca filtra le sezioni e dice quando non trova nulla', async () => {
    const { wrapper } = await monta(App, { percorso: '/guida' });
    await wrapper.find('input[type="search"]').setValue('koinly');
    expect(wrapper.findAll('.ht-documento__sezione').map((s) => s.attributes('id'))).toEqual(['report']);
    await wrapper.find('input[type="search"]').setValue('parolachenonesiste');
    expect(wrapper.findAll('.ht-documento__sezione')).toHaveLength(0);
    expect(wrapper.text()).toContain('Nessuna sezione contiene');
  });

  it('il link Guida della navigazione pubblica porta alla Guida', async () => {
    const { wrapper, router } = await monta(App, { percorso: '/' });
    const link = wrapper.find('header [data-test="link-guida"]');
    expect(link.attributes('href')).toBe('/guida');
    await link.trigger('click');
    await flushPromises();
    expect(router.currentRoute.value.path).toBe('/guida');
    expect(wrapper.find('h1').text()).toBe('Guida');
  });

  it('il link Guida è nella navigazione di ogni layout e nel piè di pagina', async () => {
    for (const layout of [GuscioPubblico, GuscioApp]) {
      const { wrapper } = await monta(layout, { percorso: '/' });
      expect(wrapper.find('header [data-test="link-guida"]').attributes('href'), layout.__name).toBe('/guida');
      expect(wrapper.find('header [data-test="link-guida"]').attributes('aria-label') ?? wrapper.find('header [data-test="link-guida"]').text()).toBeTruthy();
    }
    const { wrapper } = await monta(PiePagina);
    expect(wrapper.find('a[href="/guida"]').exists()).toBe(true);
  });

  it('dall\'area riservata il link Guida apre la Guida', async () => {
    impostaSessionePerTest({ idUtente: 'utente-1', email: 'anna@example.com' });
    const { wrapper, router } = await monta(App, { percorso: '/app/carte' });
    expect(router.currentRoute.value.path).toBe('/app/carte');
    await wrapper.find('header [data-test="link-guida"]').trigger('click');
    await flushPromises();
    expect(router.currentRoute.value.path).toBe('/guida');
    impostaSessionePerTest(null);
  });

  it('il piè di pagina non riporta più il Telefono Verde dell\'ISS (scelta del 16/12/2026)', async () => {
    const { wrapper } = await monta(PiePagina);
    expect(wrapper.text()).not.toContain('800 558 822');
    expect(wrapper.find('[data-test="telefono-iss"]').exists()).toBe(false);
  });
});
