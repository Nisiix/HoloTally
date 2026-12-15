/**
 * Righe dell'API per le funzioni Pro, condivise dai test dei servizi e delle pagine.
 * Stessa forma delle risposte di /api/dati (docs/API.md, «Funzioni Pro»).
 */
export const RIGA_CARTA_SEGUITA = {
  carta_id: 7,
  creato: '2026-12-01T10:00:00Z',
  soglia_differenza_pct: 20,
  carta: {
    id: 7,
    piattaforma: 'courtyard',
    chain: 'polygon',
    nome: 'Charizard',
    grader: 'PSA',
    voto: '10',
    certificato: '12345678',
    proprietario: '0x3c499c542cef5e3811e1192ce70d8cc03d5c3359',
    valore_dichiarato_micro: 100_000_000,
    aggiornato: '2026-12-10T00:00:00Z',
  },
  ultima_vendita: { prezzo_micro: 120_000_000, data: '2026-12-05T00:00:00Z', piattaforma: 'courtyard', tipo: 'vendita' },
  differenza: {
    prezzi: [
      { piattaforma: 'collector_crypt', cartaId: 9, micro: 130_000_000, fonte: 'valore_dichiarato', il: '2026-12-09T00:00:00Z' },
      { piattaforma: 'courtyard', cartaId: 7, micro: 100_000_000, fonte: 'vendita', il: '2026-12-05T00:00:00Z' },
    ],
    minimoMicro: 100_000_000,
    massimoMicro: 130_000_000,
    differenzaMicro: 30_000_000,
    differenzaPct: 30,
  },
};

export const CONFRONTO_RITIRO = {
  valoreEur: 150,
  paese: 'IT',
  voci: [
    { piattaforma: 'collector_crypt', stato: 'tariffa_non_disponibile' },
    {
      piattaforma: 'courtyard',
      stato: 'disponibile',
      tariffa: { validoDal: '2026-11-01', fonte: 'https://courtyard.io/shipping' },
      costo: { spedizioneEur: 20, commissioniEur: 5, sdoganamentoEur: 3, dazioEur: 0, ivaEur: 37.4, totaleEur: 65.4 },
    },
    { piattaforma: 'phygitals', stato: 'disponibile', tariffa: { validoDal: '2026-11-01', fonte: 'x' }, costo: { totaleEur: 'nove' } },
    { piattaforma: 'beezie', stato: 'tariffa_non_disponibile' },
  ],
};
