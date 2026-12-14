import { describe, expect, it } from 'vitest';
import { conTimeout } from './rete.ts';

describe('timeout delle chiamate esterne', () => {
  it('interrompe una chiamata che non risponde', async () => {
    const lento: typeof fetch = (_u, init) =>
      new Promise((_ok, ko) => init?.signal?.addEventListener('abort', () => ko(init.signal!.reason)));
    await expect(conTimeout(lento, 20)('https://x.example')).rejects.toMatchObject({ name: 'TimeoutError' });
  });
  it('lascia passare le risposte in tempo', async () => {
    const veloce: typeof fetch = async () => new Response('ok');
    expect(await (await conTimeout(veloce, 1000)('https://x.example')).text()).toBe('ok');
  });
  it('rispetta anche il segnale del chiamante', async () => {
    const lento: typeof fetch = (_u, init) =>
      new Promise((_ok, ko) => init?.signal?.addEventListener('abort', () => ko(init.signal!.reason)));
    const c = new AbortController();
    const p = conTimeout(lento, 10_000)('https://x.example', { signal: c.signal });
    c.abort(new Error('annullata'));
    await expect(p).rejects.toThrow('annullata');
  });
});
