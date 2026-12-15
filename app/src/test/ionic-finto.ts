/**
 * Sostituto di servizi/ionic.ts nei test: registra i testi dei toast e risponde alle conferme
 * senza caricare i componenti di Ionic. Uso: `vi.mock('…/servizi/ionic.ts', () => import('…/test/ionic-finto.ts'))`.
 */
export const registro = { messaggi: [] as string[], conferme: [] as string[], conferma: true };

export function azzeraRegistro(): void {
  registro.messaggi.length = 0;
  registro.conferme.length = 0;
  registro.conferma = true;
}

export function preparaIonic(): void {}

export const toastController = {
  async create(o: { message: string }) {
    registro.messaggi.push(o.message);
    return { present: async () => undefined };
  },
};

export const alertController = {
  async create(o: { header: string }) {
    registro.conferme.push(o.header);
    return {
      present: async () => undefined,
      onDidDismiss: async () => ({ role: registro.conferma ? 'destructive' : 'cancel' }),
    };
  },
};
