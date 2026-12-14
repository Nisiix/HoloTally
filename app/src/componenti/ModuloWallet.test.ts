import { describe, expect, it } from 'vitest';
import ModuloWallet from './ModuloWallet.vue';
import { monta } from '../test/monta.ts';

const EVM = '0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359';

describe('modulo wallet in sola lettura', () => {
  it('mostra l\'errore e non invia un indirizzo non valido', async () => {
    const { wrapper } = await monta(ModuloWallet);
    await wrapper.find('[data-test="campo-indirizzo"] input').setValue('0xnonvalido');
    await wrapper.find('form').trigger('submit');
    expect(wrapper.emitted('aggiungi')).toBeUndefined();
    const input = wrapper.find('[data-test="campo-indirizzo"] input');
    expect(input.attributes('aria-invalid')).toBe('true');
    expect(wrapper.text()).toContain('Indirizzo non valido');
  });

  it('invia famiglia, indirizzo normalizzato ed etichetta', async () => {
    const { wrapper } = await monta(ModuloWallet);
    await wrapper.find('[data-test="campo-indirizzo"] input').setValue(` ${EVM} `);
    await wrapper.find('[data-test="campo-etichetta"] input').setValue('Courtyard');
    await wrapper.find('form').trigger('submit');
    expect(wrapper.emitted('aggiungi')?.[0]).toEqual([{ famiglia: 'evm', indirizzo: EVM.toLowerCase(), etichetta: 'Courtyard' }]);
  });

  it('senza nome invia etichetta null', async () => {
    const { wrapper } = await monta(ModuloWallet);
    await wrapper.find('[data-test="campo-indirizzo"] input').setValue('EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v');
    await wrapper.find('form').trigger('submit');
    expect(wrapper.emitted('aggiungi')?.[0]).toEqual([
      { famiglia: 'solana', indirizzo: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', etichetta: null },
    ]);
  });
});
