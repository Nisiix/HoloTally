import { describe, expect, it } from 'vitest';
import { inviaATutte, type IscrizionePush } from './push.ts';

const iscr = (id: string): IscrizionePush => ({ id, endpoint: `https://push.example/${id}`, p256dh: 'p', auth: 'a' });

describe('invio a tutte le iscrizioni push', () => {
  it('conta le notifiche inviate ed elimina le iscrizioni scadute', async () => {
    const eliminate: string[] = [];
    const esiti = { a: 'inviata', b: 'scaduta', c: 'errore' } as const;
    const r = await inviaATutte(
      { invia: async (i) => esiti[i.id as keyof typeof esiti] },
      [iscr('a'), iscr('b'), iscr('c')],
      '{}',
      async (id) => { eliminate.push(id); },
    );
    expect(r).toEqual({ inviate: 1, scadute: 1, errori: 1 });
    expect(eliminate).toEqual(['b']);
  });
  it("un'eccezione dell'invio conta come errore e non ferma le altre", async () => {
    const r = await inviaATutte(
      { invia: async (i) => { if (i.id === 'a') throw new Error('x'); return 'inviata'; } },
      [iscr('a'), iscr('b')],
      '{}',
      async () => {},
    );
    expect(r).toEqual({ inviate: 1, scadute: 0, errori: 1 });
  });
});
