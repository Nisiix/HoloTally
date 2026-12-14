import { mount, flushPromises, type MountingOptions } from '@vue/test-utils';
import { createMemoryHistory, type Router } from 'vue-router';
import type { Component } from 'vue';
import { creaI18n, type Lingua } from '../i18n/index.ts';
import { creaRouter } from '../router/index.ts';

/** Monta un componente con i18n e il router vero dell'app (cronologia in memoria). */
export async function monta(
  componente: Component,
  opzioni: { percorso?: string; lingua?: Lingua; props?: Record<string, unknown> } & Pick<MountingOptions<unknown>, 'attachTo'> = {},
) {
  const i18n = creaI18n(opzioni.lingua ?? 'it');
  const router: Router = creaRouter(createMemoryHistory());
  await router.push(opzioni.percorso ?? '/');
  await router.isReady();
  const wrapper = mount(componente, {
    props: opzioni.props,
    attachTo: opzioni.attachTo,
    global: { plugins: [i18n, router] },
  });
  await flushPromises();
  return { wrapper, router, i18n };
}
