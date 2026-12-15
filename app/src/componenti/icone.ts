/**
 * Icone a tratto 2px, angoli arrotondati, griglia 24px (docs/DESIGN.md · Iconografia).
 * Disegnate per HoloTally: solo forme semplici in `currentColor`.
 */
export const ICONE = {
  guida: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.6"/><path d="M12 17h.01"/>',
  sole: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  luna: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z"/>',
  riepilogo: '<rect x="4" y="3" width="16" height="18" rx="3"/><path d="M8 8h8M8 12h5M8 16.5h8"/>',
  wallet: '<path d="M4 7.5A2.5 2.5 0 0 1 6.5 5H18a2 2 0 0 1 2 2v1"/><rect x="4" y="7" width="16" height="12" rx="2.5"/><path d="M16 13h.01"/>',
  limite: '<path d="M4 17a8 8 0 1 1 16 0"/><path d="M12 17l4-5"/><path d="M4 20h16"/>',
  carte: '<rect x="7" y="3" width="12" height="16" rx="2.5"/><path d="M5 7v11.5A2.5 2.5 0 0 0 7.5 21H15"/><path d="M10 7h6"/>',
  storia: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  prezzi: '<path d="M7 7h12l-3-3M17 17H5l3 3"/>',
  costo: '<path d="M12 4v16M5 8h14"/><path d="M5 8l-2.5 6a3 3 0 0 0 5 0L5 8ZM19 8l-2.5 6a3 3 0 0 0 5 0L19 8Z"/>',
  report: '<path d="M14 3H7.5A2.5 2.5 0 0 0 5 5.5v13A2.5 2.5 0 0 0 7.5 21h9a2.5 2.5 0 0 0 2.5-2.5V8l-5-5Z"/><path d="M14 3v5h5M9 13h6M9 17h4"/>',
  impostazioni: '<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>',
  cerca: '<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/>',
  chiudi: '<path d="M6 6l12 12M18 6L6 18"/>',
  copia: '<rect x="8" y="8" width="12" height="12" rx="2.5"/><path d="M16 8V6.5A2.5 2.5 0 0 0 13.5 4h-7A2.5 2.5 0 0 0 4 6.5v7A2.5 2.5 0 0 0 6.5 16H8"/>',
  modifica: '<path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4Z"/><path d="M13.5 6.5l4 4"/>',
  elimina: '<path d="M4 7h16M10 11v6M14 11v6"/><path d="M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4.5h6V7"/>',
  spunta: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  avviso: '<path d="M12 4l9 16H3l9-16Z"/><path d="M12 10v4M12 17h.01"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
  esci: '<path d="M15 4h2.5A2.5 2.5 0 0 1 20 6.5v11a2.5 2.5 0 0 1-2.5 2.5H15"/><path d="M10 8l-4 4 4 4M6 12h10"/>',
  scudo: '<path d="M12 3l7 3v5.5c0 4.4-3 8.1-7 9.5-4-1.4-7-5.1-7-9.5V6l7-3Z"/><path d="M9 12l2 2 4-4"/>',
  firma: '<path d="M4 18c3-6 5-10 7-10 2.5 0-2 9 1 9 1.5 0 2.5-2 4-2s2 1 4 1"/><path d="M4 21h16"/>',
  telefono: '<path d="M6 3h3l2 5-2.5 1.5a11 11 0 0 0 6 6L16 13l5 2v3a2 2 0 0 1-2 2A16 16 0 0 1 4 5a2 2 0 0 1 2-2Z"/>',
  freccia: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  aggiungi: '<path d="M12 5v14M5 12h14"/>',
  download: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
  certificato: '<rect x="4" y="3" width="16" height="18" rx="3"/><rect x="7" y="6" width="10" height="4" rx="1"/><path d="M8 14h8M8 17h5"/>',
  regole: '<path d="M6 4h9l3 3v13H6z"/><path d="M9 10h6M9 14h6M9 18h3"/>',
  seguiti: '<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15l1.5-2Z"/><path d="M10 21h4"/>',
  spedizione: '<path d="M3 7h11v9H3zM14 10h4l3 3v3h-7"/><circle cx="7" cy="17.5" r="1.5"/><circle cx="17" cy="17.5" r="1.5"/>',
} as const;

export type NomeIcona = keyof typeof ICONE;
