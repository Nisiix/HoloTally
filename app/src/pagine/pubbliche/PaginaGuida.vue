<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { EMAIL_CONTATTO } from '../../config.ts';
import { useTesti } from '../../composables/useTesti.ts';
import { normalizzaRicerca } from '../../componenti/testoRicerca.ts';
import Icona from '../../componenti/Icona.vue';

interface SezioneGuida {
  id: string;
  titolo: string;
  testo: string[];
  passi?: string[];
  voci?: { titolo: string; testo: string }[];
}

const { t } = useI18n();
const testi = useTesti();
const ricerca = ref('');

const sezioni = computed(() => testi<SezioneGuida[]>('guida.sezioni'));
const testoContatti = computed(() => t('guida.contatti', { email: EMAIL_CONTATTO }));

function testoCompleto(s: SezioneGuida): string {
  const parti = [s.titolo, ...s.testo, ...(s.passi ?? []), ...(s.voci ?? []).flatMap((v) => [v.titolo, v.testo])];
  if (s.id === 'contatti') parti.push(testoContatti.value);
  return normalizzaRicerca(parti.join(' '));
}

const visibili = computed(() => {
  const q = normalizzaRicerca(ricerca.value);
  return q ? sezioni.value.filter((s) => testoCompleto(s).includes(q)) : sezioni.value;
});
</script>

<template>
  <div class="ht-contenitore ht-pagina">
    <div class="ht-testa-pagina">
      <h1 class="ht-titolo-pagina">{{ t('guida.titolo') }}</h1>
      <p class="ht-intro">{{ t('guida.intro') }}</p>
    </div>

    <div class="ht-documento">
      <aside class="ht-documento__indice ht-pila">
        <div class="ht-campo" role="search">
          <label class="ht-campo__etichetta" for="ricerca-guida">{{ t('guida.cerca') }}</label>
          <input id="ricerca-guida" v-model="ricerca" class="ht-campo__input" type="search" autocomplete="off" />
        </div>
        <nav :aria-label="t('guida.indice')">
          <h2 class="ht-piede__titolo">{{ t('guida.indice') }}</h2>
          <ol>
            <li v-for="s in visibili" :key="s.id"><a :href="`#${s.id}`">{{ s.titolo }}</a></li>
          </ol>
        </nav>
      </aside>

      <div class="ht-documento__corpo" aria-live="polite">
        <p v-if="visibili.length === 0" class="ht-avviso ht-avviso--neutro">
          <Icona nome="cerca" />{{ t('guida.nessunRisultato', { testo: ricerca }) }}
        </p>
        <section v-for="s in visibili" :id="s.id" :key="s.id" class="ht-documento__sezione" :aria-labelledby="`titolo-${s.id}`">
          <h2 :id="`titolo-${s.id}`" class="ht-titolo-sezione">{{ s.titolo }}</h2>
          <p v-for="p in s.testo" :key="p" class="ht-testo">{{ p }}</p>
          <ol v-if="s.passi?.length">
            <li v-for="p in s.passi" :key="p">{{ p }}</li>
          </ol>
          <dl v-if="s.voci?.length" class="ht-documento__voci">
            <div v-for="v in s.voci" :key="v.titolo">
              <dt>{{ v.titolo }}</dt>
              <dd>{{ v.testo }}</dd>
            </div>
          </dl>
          <p v-if="s.id === 'contatti'" class="ht-testo">
            <a :href="`mailto:${EMAIL_CONTATTO}`">{{ testoContatti }}</a>
          </p>
        </section>
      </div>
    </div>
  </div>
</template>
