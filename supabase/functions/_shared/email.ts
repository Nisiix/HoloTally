/** Invio delle email di avviso con l'API REST di Resend (https://resend.com/docs/api-reference/emails/send-email). */

export interface Email {
  a: string;
  oggetto: string;
  testo: string;
  html: string;
  /** Evita doppioni se la stessa email viene ritentata (Resend: intestazione Idempotency-Key). */
  idempotenza?: string;
}

export interface MittenteEmail {
  invia(email: Email): Promise<void>;
}

export function creaMittenteResend(o: { chiave: string; mittente: string; fetch: typeof fetch }): MittenteEmail {
  return {
    async invia(email) {
      const intestazioni: Record<string, string> = {
        Authorization: `Bearer ${o.chiave}`,
        'Content-Type': 'application/json',
      };
      if (email.idempotenza) intestazioni['Idempotency-Key'] = email.idempotenza;
      const r = await o.fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: intestazioni,
        body: JSON.stringify({ from: o.mittente, to: [email.a], subject: email.oggetto, text: email.testo, html: email.html }),
      });
      if (!r.ok) {
        await r.body?.cancel();
        throw new Error(`Resend ha risposto ${r.status}`);
      }
      await r.body?.cancel();
    },
  };
}
