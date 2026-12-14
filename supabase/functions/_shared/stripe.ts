/**
 * Stripe con l'API REST e fetch (niente SDK): codifica dei parametri, richieste e verifica della firma dei webhook.
 * Riferimento: https://docs.stripe.com/api e https://docs.stripe.com/webhooks#verify-manually
 */
import { hmacSha256Hex, ugualiTempoCostante } from './cripto.ts';

export const TOLLERANZA_WEBHOOK_SECONDI = 300;

type ValoreForm = string | number | boolean | null | undefined | ValoreForm[] | { [k: string]: ValoreForm };

function appiattisci(prefisso: string, valore: ValoreForm, coppie: [string, string][]): void {
  if (valore === null || valore === undefined) return;
  if (Array.isArray(valore)) {
    valore.forEach((v, i) => appiattisci(`${prefisso}[${i}]`, v, coppie));
  } else if (typeof valore === 'object') {
    for (const [k, v] of Object.entries(valore)) appiattisci(prefisso ? `${prefisso}[${k}]` : k, v, coppie);
  } else {
    coppie.push([prefisso, String(valore)]);
  }
}

/** `{ a: { b: 1 }, c: [{ d: 2 }] }` → `a[b]=1&c[0][d]=2` (codificato). */
export function codificaForm(parametri: Record<string, ValoreForm>): string {
  const coppie: [string, string][] = [];
  appiattisci('', parametri, coppie);
  return coppie.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');
}

export class ErroreStripe extends Error {
  readonly stato: number;
  readonly tipo: string | null;
  readonly codiceStripe: string | null;

  constructor(stato: number, tipo: string | null, codiceStripe: string | null) {
    super(`Stripe ha risposto ${stato}`);
    this.name = 'ErroreStripe';
    this.stato = stato;
    this.tipo = tipo;
    this.codiceStripe = codiceStripe;
  }
}

export interface ClientStripe {
  richiesta<T = Record<string, unknown>>(
    metodo: 'GET' | 'POST' | 'DELETE',
    percorso: string,
    parametri?: Record<string, ValoreForm>,
    opzioni?: { idempotenza?: string },
  ): Promise<T>;
}

export function creaClientStripe(o: { chiave: string; fetch: typeof fetch; base?: string }): ClientStripe {
  const base = o.base ?? 'https://api.stripe.com';
  return {
    async richiesta(metodo, percorso, parametri, opzioni) {
      const intestazioni: Record<string, string> = { Authorization: `Bearer ${o.chiave}` };
      let corpo: string | undefined;
      let url = `${base}${percorso}`;
      if (metodo === 'POST') {
        intestazioni['Content-Type'] = 'application/x-www-form-urlencoded';
        corpo = codificaForm(parametri ?? {});
      } else if (parametri) {
        const query = codificaForm(parametri);
        if (query) url += `?${query}`;
      }
      if (opzioni?.idempotenza) intestazioni['Idempotency-Key'] = opzioni.idempotenza;
      const r = await o.fetch(url, { method: metodo, headers: intestazioni, body: corpo });
      const dati = (await r.json().catch(() => ({}))) as { error?: { type?: string; code?: string } };
      if (!r.ok) throw new ErroreStripe(r.status, dati.error?.type ?? null, dati.error?.code ?? null);
      return dati as never;
    },
  };
}

/**
 * Verifica l'intestazione `Stripe-Signature` (`t=…,v1=…`): HMAC-SHA256 di `${t}.${payload}` con il segreto
 * del webhook, confronto a tempo costante e tolleranza sul timestamp contro i replay.
 */
export async function verificaFirmaWebhook(
  payload: string,
  intestazione: string | null,
  segreto: string,
  oraSecondi: number,
  tolleranza = TOLLERANZA_WEBHOOK_SECONDI,
): Promise<boolean> {
  if (!intestazione || !segreto) return false;
  let t: number | null = null;
  const firme: string[] = [];
  for (const parte of intestazione.split(',')) {
    const [chiave, valore] = parte.split('=', 2).map((s) => s.trim());
    if (chiave === 't' && valore && /^\d+$/.test(valore)) t = Number(valore);
    else if (chiave === 'v1' && valore) firme.push(valore);
  }
  if (t === null || firme.length === 0 || Math.abs(oraSecondi - t) > tolleranza) return false;
  const attesa = await hmacSha256Hex(segreto, `${t}.${payload}`);
  let valida = false;
  for (const f of firme) valida = ugualiTempoCostante(f, attesa) || valida;
  return valida;
}
