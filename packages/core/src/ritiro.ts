/** F4 · Costo finale per farsi spedire una carta in Italia (spedizione, commissioni, dazi, IVA). */
import { arrotondaCentesimi } from './importi.ts';

export interface TariffaRitiro {
  spedizioneEur: number;
  commissioniEur: number;
  /** Diritti di sdoganamento del corriere, se previsti. */
  sdoganamentoEur: number;
  /** Dazio sul valore della merce, 0-1. */
  dazioQuota: number;
  /** IVA all'importazione, 0-1 (22% in Italia). */
  ivaQuota: number;
  /** Spedizione da un paese UE: niente dazi né IVA all'importazione. */
  origineUe: boolean;
}

export interface CostoRitiro {
  spedizioneEur: number;
  commissioniEur: number;
  sdoganamentoEur: number;
  dazioEur: number;
  ivaEur: number;
  totaleEur: number;
}

export function costoRitiro(valoreCartaEur: number, t: TariffaRitiro): CostoRitiro {
  if (valoreCartaEur < 0) throw new RangeError('Il valore della carta non può essere negativo');
  const dazio = t.origineUe ? 0 : valoreCartaEur * t.dazioQuota;
  // Base imponibile IVA all'importazione: valore + trasporto + dazio.
  const iva = t.origineUe ? 0 : (valoreCartaEur + t.spedizioneEur + dazio) * t.ivaQuota;
  const sdoganamento = t.origineUe ? 0 : t.sdoganamentoEur;
  const parti = {
    spedizioneEur: arrotondaCentesimi(t.spedizioneEur),
    commissioniEur: arrotondaCentesimi(t.commissioniEur),
    sdoganamentoEur: arrotondaCentesimi(sdoganamento),
    dazioEur: arrotondaCentesimi(dazio),
    ivaEur: arrotondaCentesimi(iva),
  };
  const totale = Object.values(parti).reduce((s, v) => s + v, 0);
  return { ...parti, totaleEur: arrotondaCentesimi(totale) };
}
