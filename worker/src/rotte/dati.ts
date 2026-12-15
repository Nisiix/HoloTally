/**
 * API dei dati sotto /api/dati: una rotta per ogni lettura o scrittura dell'app
 * (app/src/servizi). Ogni input è validato qui; le righe sono restituite come le dà il livello dati
 * (worker/src/dati). Le rotte dell'utente richiedono la sessione e passano sempre il suo id.
 */
import {
  CANALI_AVVISO,
  famigliaIndirizzo,
  FAMIGLIE,
  PERIODI_LIMITE,
  PIATTAFORME,
  SOGLIA_DIFFERENZA_PCT,
  type FamigliaIndirizzo,
  type Piattaforma,
} from '@holotally/core';
import { ErroreApi } from '../../../supabase/functions/_shared/http.ts';
import * as dati from '../dati/index.ts';
import type { Ctx } from '../contesto.ts';
import { json, vuota, type Router } from '../http.ts';
import {
  booleano,
  dataIsoFacoltativa,
  leggiCorpoJson,
  nonValido,
  numeroDecimale,
  numeroIntero,
  scelta,
  sceltaFacoltativa,
  testoFacoltativo,
  testoObbligatorio,
  uuid,
  type Corpo,
} from '../validazione.ts';

const BASE = '/api/dati';
const MAX_CORPO = 4_000;
export const MAX_REGOLE_PAGINA = 1000;

function idCarta(valore: string | undefined): number {
  return numeroIntero(valore, 'id', 1, Number.MAX_SAFE_INTEGER);
}

function nonTrovato(): never {
  throw new ErroreApi('non_trovato');
}

const FORMATO_PACK = /^[A-Za-z0-9._-]{1,100}$/;

function slugPack(valore: unknown, campo = 'pack'): string {
  if (typeof valore !== 'string' || !FORMATO_PACK.test(valore)) nonValido(campo);
  return valore;
}

function paese(url: URL): string {
  const p = url.searchParams.get('paese') ?? 'IT';
  if (!/^[A-Z]{2}$/.test(p)) nonValido('paese');
  return p;
}

/** Soglia in punti percentuali: assente = predefinita, null = avviso spento. */
function sogliaDifferenza(corpo: Corpo, obbligatoria: boolean): number | null {
  const v = corpo.sogliaDifferenzaPct;
  if (v === undefined) {
    if (obbligatoria) nonValido('sogliaDifferenzaPct');
    return SOGLIA_DIFFERENZA_PCT.predefinita;
  }
  if (v === null) return null;
  return numeroIntero(v, 'sogliaDifferenzaPct', SOGLIA_DIFFERENZA_PCT.minima, SOGLIA_DIFFERENZA_PCT.massima);
}

/** Valore in euro nella query (es. `150` o `150.5`), tra 0 e 1.000.000. */
function valoreEurQuery(valore: string | null): number {
  if (valore === null || !/^\d{1,7}(\.\d{1,2})?$/.test(valore)) nonValido('valoreEur');
  return numeroDecimale(Number(valore), 'valoreEur', 0, 1_000_000);
}

function datiCartaRitiro(corpo: Corpo): dati.DatiCartaRitiro {
  const cartaId = corpo.cartaId === undefined || corpo.cartaId === null ? null : numeroIntero(corpo.cartaId, 'cartaId', 1, Number.MAX_SAFE_INTEGER);
  const etichetta = testoFacoltativo(corpo, 'etichetta', { max: 80 });
  if (cartaId === null && etichetta === null) nonValido('etichetta');
  return { cartaId, etichetta, valoreEur: numeroDecimale(corpo.valoreEur, 'valoreEur', 0, 1_000_000) };
}

function datiLimite(corpo: Corpo): dati.DatiLimite {
  return {
    periodo: scelta(corpo.periodo, 'periodo', PERIODI_LIMITE),
    piattaforma: sceltaFacoltativa(corpo.piattaforma, 'piattaforma', PIATTAFORME),
    importoEur: numeroDecimale(corpo.importoEur, 'importoEur', 0, 1_000_000),
    canale: scelta(corpo.canale, 'canale', CANALI_AVVISO),
    attivo: booleano(corpo, 'attivo'),
  };
}

function datiIscrizione(corpo: Corpo): dati.DatiIscrizionePush {
  const endpoint = testoObbligatorio(corpo, 'endpoint', { max: 1000, formato: /^https:\/\/[^\s]+$/ });
  try {
    new URL(endpoint);
  } catch {
    nonValido('endpoint');
  }
  return {
    endpoint,
    p256dh: testoObbligatorio(corpo, 'p256dh', { max: 200, formato: /^[A-Za-z0-9_-]+=*$/ }),
    auth: testoObbligatorio(corpo, 'auth', { max: 100, formato: /^[A-Za-z0-9_-]+=*$/ }),
  };
}

export function rotteDati(r: Router<Ctx>): Router<Ctx> {
  return (
    r
      // ── Dati pubblici (nessuna sessione) ──
      .get(`${BASE}/pro-attivo`, async ({ c }) => json({ proAttivo: await dati.leggiProAttivo(c.env.DB) }))
      .get(`${BASE}/cambi`, async ({ c, url }) => json(await dati.leggiCambi(c.env.DB, dataIsoFacoltativa(url.searchParams.get('dal'), 'dal'))))
      .get(`${BASE}/carte/:id`, async ({ c, parametri }) => json(await dati.leggiCarta(c.env.DB, idCarta(parametri.id))))
      .get(`${BASE}/carte/:id/passaggi`, async ({ c, parametri }) => json(await dati.passaggiCarta(c.env.DB, idCarta(parametri.id))))
      .get(`${BASE}/certificati/:numero/carte`, async ({ c, parametri }) => {
        const numero = parametri.numero ?? '';
        if (!/^[A-Za-z0-9-]{1,40}$/.test(numero)) nonValido('numero');
        return json(await dati.carteConCertificato(c.env.DB, numero));
      })
      .get(`${BASE}/regole`, async ({ c, url }) => {
        const limite = numeroIntero(url.searchParams.get('limite') ?? MAX_REGOLE_PAGINA, 'limite', 1, MAX_REGOLE_PAGINA);
        const offset = numeroIntero(url.searchParams.get('offset') ?? 0, 'offset', 0, 1_000_000);
        return json(await dati.leggiRegole(c.env.DB, { limite, offset }));
      })
      .get(`${BASE}/regole/:piattaforma/:pack`, async ({ c, parametri }) => {
        const piattaforma = scelta(parametri.piattaforma, 'piattaforma', PIATTAFORME);
        return json(await dati.regolaAttuale(c.env.DB, piattaforma, slugPack(parametri.pack)));
      })
      .get(`${BASE}/tariffe-ritiro`, async ({ c, url }) => json(await dati.leggiTariffe(c.env.DB, paese(url))))

      // ── Piano e abbonamento ──
      // Con il piano anche lo stato dell'account di test: l'app non fa una richiesta in più per sapere se mostrarlo.
      .get(`${BASE}/piano`, async ({ c }) => {
        const { id } = await c.utente();
        const [piano, test] = await Promise.all([dati.leggiPiano(c.env.DB, id), dati.leggiAccountTest(c.env.DB, id)]);
        return json({ piano, accountTest: test !== null, proForzato: test?.proForzato ?? false });
      })
      .get(`${BASE}/abbonamento`, async ({ c }) => json(await dati.leggiAbbonamento(c.env.DB, (await c.utente()).id)))
      .post(`${BASE}/prova`, async ({ c }) => json({ provaFino: await dati.avviaProva(c.env.DB, (await c.utente()).id, c.d.ora()) }))
      // Account di test del manutentore: 404 per tutti gli altri; nessuna rotta rende un account di test.
      .get(`${BASE}/account-test`, async ({ c }) => json((await dati.leggiAccountTest(c.env.DB, (await c.utente()).id)) ?? nonTrovato()))
      .put(`${BASE}/account-test`, async ({ c, req }) => {
        const { id } = await c.utente();
        const corpo = await leggiCorpoJson(req, MAX_CORPO);
        if (Object.keys(corpo).some((chiave) => chiave !== 'proForzato')) nonValido('corpo');
        return json(await dati.impostaProForzato(c.env.DB, id, booleano(corpo, 'proForzato'), c.d.ora()));
      })
      .get(`${BASE}/esportazione`, async ({ c }) => {
        const esportati = await dati.esportaDati(c.env.DB, (await c.utente()).id, c.d.ora());
        return json(esportati, 200, { 'Content-Disposition': 'attachment; filename="holotally-dati.json"' });
      })

      // ── Wallet ──
      .get(`${BASE}/wallet`, async ({ c }) => json(await dati.elencaWallet(c.env.DB, (await c.utente()).id)))
      .post(`${BASE}/wallet`, async ({ c, req }) => {
        const { id } = await c.utente();
        const corpo = await leggiCorpoJson(req, MAX_CORPO);
        const indirizzo = testoObbligatorio(corpo, 'indirizzo', { max: 64 });
        const famiglia = famigliaIndirizzo(indirizzo);
        if (!famiglia) nonValido('indirizzo');
        const dichiarata = sceltaFacoltativa<FamigliaIndirizzo>(corpo.famiglia, 'famiglia', FAMIGLIE);
        if (dichiarata && dichiarata !== famiglia) nonValido('famiglia');
        const etichetta = testoFacoltativo(corpo, 'etichetta', { max: 40 });
        return json(await dati.aggiungiWalletSolaLettura(c.env.DB, id, famiglia, indirizzo, etichetta), 201);
      })
      .patch(`${BASE}/wallet/:id`, async ({ c, req, parametri }) => {
        const utente = await c.utente();
        const id = uuid(parametri.id);
        const etichetta = testoFacoltativo(await leggiCorpoJson(req, MAX_CORPO), 'etichetta', { max: 40 });
        if (!(await dati.rinominaWallet(c.env.DB, utente.id, id, etichetta))) nonTrovato();
        return vuota();
      })
      .delete(`${BASE}/wallet/:id`, async ({ c, parametri }) => {
        const utente = await c.utente();
        await dati.rimuoviWallet(c.env.DB, utente.id, uuid(parametri.id));
        return vuota();
      })

      // ── Movimenti e carte dell'utente ──
      .get(`${BASE}/movimenti`, async ({ c, url }) => {
        const { id } = await c.utente();
        const dal = dataIsoFacoltativa(url.searchParams.get('dal'), 'dal');
        const al = dataIsoFacoltativa(url.searchParams.get('al'), 'al');
        return json(await dati.leggiMovimenti(c.env.DB, id, { dal, al }));
      })
      .get(`${BASE}/carte`, async ({ c }) => json(await dati.carteDellUtente(c.env.DB, (await c.utente()).id)))

      // ── Limiti di spesa ──
      .get(`${BASE}/limiti`, async ({ c }) => json(await dati.elencaLimiti(c.env.DB, (await c.utente()).id)))
      .post(`${BASE}/limiti`, async ({ c, req }) => {
        const { id } = await c.utente();
        return json(await dati.creaLimite(c.env.DB, id, datiLimite(await leggiCorpoJson(req, MAX_CORPO))), 201);
      })
      .put(`${BASE}/limiti/:id`, async ({ c, req, parametri }) => {
        const utente = await c.utente();
        const id = uuid(parametri.id);
        if (!(await dati.aggiornaLimite(c.env.DB, utente.id, id, datiLimite(await leggiCorpoJson(req, MAX_CORPO))))) nonTrovato();
        return vuota();
      })
      .delete(`${BASE}/limiti/:id`, async ({ c, parametri }) => {
        const utente = await c.utente();
        await dati.eliminaLimite(c.env.DB, utente.id, uuid(parametri.id));
        return vuota();
      })

      // ── Preferenze e notifiche push ──
      .get(`${BASE}/preferenze`, async ({ c }) => json(await dati.leggiPreferenze(c.env.DB, (await c.utente()).id)))
      .put(`${BASE}/preferenze`, async ({ c, req }) => {
        const { id } = await c.utente();
        const corpo = await leggiCorpoJson(req, MAX_CORPO);
        const p = { lingua: scelta(corpo.lingua, 'lingua', ['it', 'en'] as const), consensoEmail: booleano(corpo, 'consensoEmail'), consensoPush: booleano(corpo, 'consensoPush') };
        await dati.salvaPreferenze(c.env.DB, id, p, c.d.ora());
        return json(await dati.leggiPreferenze(c.env.DB, id));
      })
      .put(`${BASE}/iscrizioni-push`, async ({ c, req }) => {
        const { id } = await c.utente();
        await dati.salvaIscrizionePush(c.env.DB, id, datiIscrizione(await leggiCorpoJson(req, MAX_CORPO)));
        return vuota();
      })
      .delete(`${BASE}/iscrizioni-push`, async ({ c, req }) => {
        const { id } = await c.utente();
        const endpoint = testoObbligatorio(await leggiCorpoJson(req, MAX_CORPO), 'endpoint', { max: 1000 });
        await dati.rimuoviIscrizionePush(c.env.DB, id, endpoint);
        return vuota();
      })

      // ── Carte seguite (aggiungere e cambiare la soglia: Pro; vedere e togliere: ogni piano) ──
      .get(`${BASE}/carte-seguite`, async ({ c }) => json(await dati.elencaCarteSeguiteDettaglio(c.env.DB, (await c.utente()).id, c.d.ora())))
      .post(`${BASE}/carte-seguite`, async ({ c, req }) => {
        const { id } = await c.utente();
        const corpo = await leggiCorpoJson(req, MAX_CORPO);
        const cartaId = numeroIntero(corpo.cartaId, 'cartaId', 1, Number.MAX_SAFE_INTEGER);
        await dati.seguiCarta(c.env.DB, id, cartaId, sogliaDifferenza(corpo, false));
        const [riga] = await dati.elencaCarteSeguiteDettaglio(c.env.DB, id, c.d.ora(), cartaId);
        return json(riga ?? null, 201);
      })
      .put(`${BASE}/carte-seguite/:id`, async ({ c, req, parametri }) => {
        const utente = await c.utente();
        const cartaId = idCarta(parametri.id);
        const soglia = sogliaDifferenza(await leggiCorpoJson(req, MAX_CORPO), true);
        if (!(await dati.impostaSogliaCarta(c.env.DB, utente.id, cartaId, soglia))) nonTrovato();
        return vuota();
      })
      .delete(`${BASE}/carte-seguite/:id`, async ({ c, parametri }) => {
        const utente = await c.utente();
        await dati.smettiDiSeguireCarta(c.env.DB, utente.id, idCarta(parametri.id));
        return vuota();
      })

      // ── Pack seguiti (aggiungere: Pro; vedere e togliere: ogni piano) ──
      .get(`${BASE}/pack-seguiti`, async ({ c }) => json(await dati.elencaPackSeguiti(c.env.DB, (await c.utente()).id)))
      .post(`${BASE}/pack-seguiti`, async ({ c, req }) => {
        const { id } = await c.utente();
        const corpo = await leggiCorpoJson(req, MAX_CORPO);
        const piattaforma: Piattaforma = scelta(corpo.piattaforma, 'piattaforma', PIATTAFORME);
        const packSlug = slugPack(corpo.packSlug, 'packSlug');
        await dati.seguiPack(c.env.DB, id, piattaforma, packSlug);
        const [riga] = await dati.elencaPackSeguiti(c.env.DB, id, { piattaforma, packSlug });
        return json(riga ?? null, 201);
      })
      .delete(`${BASE}/pack-seguiti/:piattaforma/:pack`, async ({ c, parametri }) => {
        const utente = await c.utente();
        const piattaforma = scelta(parametri.piattaforma, 'piattaforma', PIATTAFORME);
        await dati.smettiDiSeguirePack(c.env.DB, utente.id, piattaforma, slugPack(parametri.pack));
        return vuota();
      })

      // ── Costo di ritiro: confronto tra piattaforme e carte salvate (Pro; elenco ed eliminazione in ogni piano) ──
      .get(`${BASE}/ritiro/confronto`, async ({ c, url }) => {
        const { id } = await c.utente();
        return json(await dati.confrontoRitiro(c.env.DB, id, valoreEurQuery(url.searchParams.get('valoreEur')), paese(url)));
      })
      .get(`${BASE}/carte-ritiro`, async ({ c }) => json(await dati.elencaCarteRitiro(c.env.DB, (await c.utente()).id)))
      .post(`${BASE}/carte-ritiro`, async ({ c, req }) => {
        const { id } = await c.utente();
        return json(await dati.salvaCartaRitiro(c.env.DB, id, datiCartaRitiro(await leggiCorpoJson(req, MAX_CORPO)), c.d.ora()), 201);
      })
      .put(`${BASE}/carte-ritiro/:id`, async ({ c, req, parametri }) => {
        const utente = await c.utente();
        const id = uuid(parametri.id);
        const d = datiCartaRitiro(await leggiCorpoJson(req, MAX_CORPO));
        if (!(await dati.aggiornaCartaRitiro(c.env.DB, utente.id, id, d, c.d.ora()))) nonTrovato();
        return vuota();
      })
      .delete(`${BASE}/carte-ritiro/:id`, async ({ c, parametri }) => {
        const utente = await c.utente();
        await dati.eliminaCartaRitiro(c.env.DB, utente.id, uuid(parametri.id));
        return vuota();
      })
      .get(`${BASE}/carte-ritiro/:id/confronto`, async ({ c, url, parametri }) => {
        const utente = await c.utente();
        const confronto = await dati.confrontoCartaRitiro(c.env.DB, utente.id, uuid(parametri.id), paese(url));
        if (!confronto) nonTrovato();
        return json(confronto);
      })
  );
}
