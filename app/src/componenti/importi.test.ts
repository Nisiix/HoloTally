import { describe, expect, it } from 'vitest';
import { defineComponent, h } from 'vue';
import StatTile from './StatTile.vue';
import Importo from './Importo.vue';
import LimitBar from './LimitBar.vue';
import { useFormato } from '../composables/useFormato.ts';
import { monta } from '../test/monta.ts';

describe('formattazione degli importi', () => {
  it('usa il formato del design system in italiano', async () => {
    const Sonda = defineComponent({
      setup() {
        const f = useFormato();
        return () => h('p', [f.value.euro(420), '|', f.value.euroConSegno(-43.5), '|', f.value.euroConSegno(12), '|', f.value.usdc(1_234_500_000)]);
      },
    });
    const { wrapper } = await monta(Sonda);
    expect(wrapper.text()).toBe('420,00 €|−43,50 €|+12,00 €|1.234,50 USDC');
  });

  it('segue la lingua scelta', async () => {
    const { wrapper } = await monta(Importo, { lingua: 'en', props: { valore: 420 } });
    expect(wrapper.text()).toBe('€420.00');
  });

  it('il risultato netto scrive sempre il segno, non solo il colore', async () => {
    const { wrapper } = await monta(StatTile, { props: { etichetta: 'Risultato netto', valore: -43.5, segno: true } });
    expect(wrapper.classes()).toContain('rc-stat--negative');
    expect(wrapper.find('.rc-stat__value').text()).toBe('−43,50 €');

    const positivo = await monta(StatTile, { props: { etichetta: 'Risultato netto', valore: 10, segno: true } });
    expect(positivo.wrapper.classes()).toContain('rc-stat--positive');
    expect(positivo.wrapper.find('.rc-stat__value').text()).toBe('+10,00 €');
  });

  it('la barra del limite dice quanto resta e lo espone agli screen reader', async () => {
    const { wrapper } = await monta(LimitBar, { props: { nome: 'Limite mensile', spesoEur: 220, importoEur: 300 } });
    expect(wrapper.text()).toContain('Ti restano 80,00 €');
    const barra = wrapper.find('[role="progressbar"]');
    expect(barra.attributes('aria-valuenow')).toBe('73');
    expect(barra.attributes('aria-valuetext')).toContain('220,00 € su 300,00 €');
  });

  it('la barra segnala il superamento a parole', async () => {
    const { wrapper } = await monta(LimitBar, { props: { nome: 'Limite mensile', spesoEur: 350, importoEur: 300 } });
    expect(wrapper.text()).toContain('Superato di 50,00 €');
    expect(wrapper.find('[role="progressbar"]').attributes('aria-valuenow')).toBe('100');
  });
});
