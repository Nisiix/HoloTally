<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import AvvisoPro from './AvvisoPro.vue';
import Icona from './Icona.vue';
import { useAvvisi } from '../composables/useAvvisi.ts';
import { usePiano } from '../composables/usePiano.ts';
import { useRisorsa } from '../composables/useRisorsa.ts';
import { avviaSessione, statoSessione } from '../composables/useSessione.ts';
import { elencaCarteSeguite, seguiCarta, smettiDiSeguireCarta } from '../servizi/dati.ts';

/**
 * "Segui" / "Non seguire più" sulla pagina di una carta, solo con l'accesso. Seguire è Pro: nel Free
 * compare l'avviso Pro; smettere di seguire funziona in ogni piano (chi torna al Free toglie ciò che seguiva).
 */
const props = defineProps<{ cartaId: number }>();
const { t } = useI18n();
const avvisi = useAvvisi();
const piano = usePiano();

const risorsa = useRisorsa(async () => {
  await avviaSessione();
  if (statoSessione().idUtente === null) return null;
  const [seguite] = await Promise.all([elencaCarteSeguite(), piano.carica()]);
  return seguite.some((c) => c.cartaId === props.cartaId);
});
watch(() => props.cartaId, () => void risorsa.ricarica());

const seguita = ref(false);
watch(risorsa.dati, (d) => (seguita.value = d === true));
const inCorso = ref(false);
const autenticato = computed(() => risorsa.stato.value === 'pronto' && risorsa.dati.value !== null);

/** Nel Free smettere di seguire non si può annullare (seguire è Pro): prima si chiede conferma. */
async function confermaSeNonPro(): Promise<boolean> {
  if (piano.pro.value) return true;
  return avvisi.conferma(t('seguiti.carte.rimuoviTitolo'), t('seguiti.carte.rimuoviTesto'), t('seguiti.nonSeguire'));
}

async function alterna(): Promise<void> {
  if (seguita.value && !(await confermaSeNonPro())) return;
  inCorso.value = true;
  try {
    if (seguita.value) {
      await smettiDiSeguireCarta(props.cartaId);
      seguita.value = false;
      await avvisi.successo(t('seguiti.carte.rimossa'));
    } else {
      await seguiCarta(props.cartaId);
      seguita.value = true;
      await avvisi.successo(t('seguiti.carte.seguita'));
    }
  } catch (e) {
    await avvisi.errore(e);
  } finally {
    inCorso.value = false;
  }
}
</script>

<template>
  <p v-if="risorsa.stato.value === 'errore'" class="ht-nota" data-test="segui-errore" role="alert">
    {{ t('seguiti.erroreLettura') }}
    <button type="button" class="ht-btn-testo" @click="risorsa.ricarica">{{ t('stati.riprova') }}</button>
  </p>
  <template v-else-if="autenticato">
    <div v-if="seguita || piano.pro.value" class="ht-riga-azioni">
      <button
        type="button"
        class="rc-btn rc-btn--secondary"
        data-test="segui"
        :disabled="inCorso"
        :aria-busy="inCorso"
        @click="alterna"
      >
        <Icona :nome="seguita ? 'chiudi' : 'seguiti'" />{{ seguita ? t('seguiti.nonSeguire') : t('seguiti.segui') }}
      </button>
      <RouterLink v-if="seguita" to="/app/seguiti" class="ht-btn-testo">{{ t('seguiti.vai') }}</RouterLink>
    </div>
    <AvvisoPro v-else :testo="t('seguiti.carte.pro')" />
  </template>
</template>
