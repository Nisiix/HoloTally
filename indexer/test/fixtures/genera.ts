/**
 * Genera le fixture SINTETICHE dei test dell'indicizzatore (vedi README.md in questa cartella).
 * Indirizzi, firme e importi sono finti ma deterministici; la forma delle risposte è quella reale
 * di getTransaction (jsonParsed), getSignaturesForAddress ed eth_getLogs.
 * Uso: node indexer/test/fixtures/genera.ts
 */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { sha256 } from '@noble/hashes/sha2.js';
import { keccak_256 } from '@noble/hashes/sha3.js';
import { bytesToHex, concatBytes, utf8ToBytes } from '@noble/hashes/utils.js';
import { base58, base64 } from '@scure/base';
import { argomentoIndirizzo, codificaUint256, topicEvento, topicIndirizzo } from '../../src/rpc/abi.ts';

const CARTELLA = import.meta.dirname;
const scrivi = (nome: string, dati: unknown) => writeFileSync(join(CARTELLA, nome), JSON.stringify(dati, null, 2) + '\n');

/** Indirizzo Solana finto: base58 di sha256(etichetta). */
const sol = (etichetta: string) => base58.encode(sha256(utf8ToBytes(etichetta)));
/** Indirizzo EVM finto, minuscolo: ultimi 20 byte di keccak256(etichetta). */
const evm = (etichetta: string) => `0x${bytesToHex(keccak_256(utf8ToBytes(etichetta))).slice(-40)}`;
const firma = (etichetta: string) => base58.encode(concatBytes(sha256(utf8ToBytes(etichetta)), sha256(utf8ToBytes(`${etichetta}/2`))));
const hashTx = (etichetta: string) => `0x${bytesToHex(keccak_256(utf8ToBytes(etichetta)))}`;
const ts = (iso: string) => Math.floor(new Date(iso).getTime() / 1000);

// ───────────── Indirizzi ─────────────
export const A = {
  utenteSol: sol('utente-solana'),
  ataUtenteUsdc: sol('ata-utente-usdc'),
  ataUtenteNft: sol('ata-utente-nft'),
  altroSol: sol('altro-solana'),
  ataAltroNft: sol('ata-altro-nft'),
  mintUsdc: sol('mint-usdc'),
  mintCarta: sol('mint-carta-1'),
  ccRaccolta: sol('cc-raccolta'),
  ataCcRaccolta: sol('ata-cc-raccolta'),
  ccRaccoltaVecchia: sol('cc-raccolta-vecchia'),
  ataCcRaccoltaVecchia: sol('ata-cc-raccolta-vecchia'),
  ccTeam: sol('cc-team'),
  ataCcTeamUsdc: sol('ata-cc-team-usdc'),
  ataCcTeamNft: sol('ata-cc-team-nft'),
  phRaccolta: sol('ph-raccolta'),
  ataPhRaccolta: sol('ata-ph-raccolta'),
  phInterno: sol('ph-interno'),
  ataPhInterno: sol('ata-ph-interno'),
  phCommissioni: sol('ph-commissioni'),
  ataPhCommissioni: sol('ata-ph-commissioni'),
  bzProgramma: sol('bz-programma'),
  programmaSconosciuto: sol('programma-sconosciuto'),
  utenteEvm: evm('utente-evm'),
  altroEvm: evm('altro-evm'),
  usdcPolygon: evm('usdc-polygon'),
  usdcBase: evm('usdc-base'),
  tokenSconosciuto: evm('token-sconosciuto'),
  ccGacha: evm('cc-gacha-base'),
  cyRegistro: evm('cy-registro'),
  cyMinter: evm('cy-minter'),
  cyCanaleCarta: evm('cy-canale-carta'),
  cyOperatore: evm('cy-operatore'),
  cyBuyback: evm('cy-buyback'),
  cyRaccolta: evm('cy-raccolta'),
  bzFactory: evm('bz-factory'),
  bzClaw: evm('bz-claw-1'),
  bzBidRouter: evm('bz-bidrouter'),
  bzGestione: evm('bz-gestione'),
};

const voce = (piattaforma: string, chain: string, indirizzo: string, ruolo: string, extra: Record<string, unknown> = {}) => ({
  piattaforma, chain, indirizzo, ruolo, validoDa: null, validoA: null, fonte: 'fixture sintetica', ...extra,
});

scrivi('registro.json', [
  voce('collector_crypt', 'solana', A.mintUsdc, 'token_pagamento'),
  voce('phygitals', 'solana', A.mintUsdc, 'token_pagamento'),
  voce('beezie', 'solana', A.mintUsdc, 'token_pagamento'),
  voce('collector_crypt', 'solana', A.ccRaccolta, 'raccolta'),
  voce('collector_crypt', 'solana', A.ccRaccolta, 'team'),
  voce('collector_crypt', 'solana', A.ccRaccoltaVecchia, 'raccolta', { validoA: '2025-11-30' }),
  voce('collector_crypt', 'solana', A.ccTeam, 'team'),
  voce('phygitals', 'solana', A.phRaccolta, 'raccolta'),
  voce('phygitals', 'solana', A.phRaccolta, 'buyback'),
  voce('phygitals', 'solana', A.phInterno, 'interno'),
  voce('phygitals', 'solana', A.phCommissioni, 'commissioni'),
  voce('beezie', 'solana', A.bzProgramma, 'programma'),
  voce('collector_crypt', 'base', A.ccGacha, 'raccolta'),
  voce('collector_crypt', 'base', A.usdcBase, 'token_pagamento'),
  voce('courtyard', 'polygon', A.usdcPolygon, 'token_pagamento'),
  voce('courtyard', 'polygon', A.cyRegistro, 'registro'),
  voce('courtyard', 'polygon', A.cyMinter, 'minter'),
  voce('courtyard', 'polygon', A.cyCanaleCarta, 'canale_carta', { validoDa: '2026-05-26' }),
  voce('courtyard', 'polygon', A.cyOperatore, 'operatore'),
  voce('courtyard', 'polygon', A.cyBuyback, 'buyback'),
  voce('courtyard', 'polygon', A.cyRaccolta, 'raccolta'),
  voce('beezie', 'base', A.bzFactory, 'factory'),
  voce('beezie', 'base', A.bzClaw, 'distributore'),
  voce('beezie', 'base', A.bzBidRouter, 'operatore'),
  voce('beezie', 'base', A.bzGestione, 'interno'),
  voce('beezie', 'base', A.usdcBase, 'token_pagamento'),
]);
scrivi('indirizzi.json', A);

// ───────────── Solana ─────────────
interface Conto { pubkey: string; signer?: boolean }
interface Saldo { conto: string; mint: string; owner: string; prima: bigint; dopo: bigint; decimali: number }

function transazioneSolana(p: {
  etichetta: string; data: string; firmatario: string; conti: Conto[];
  istruzioni: unknown[]; interne?: Array<{ index: number; instructions: unknown[] }>;
  saldi: Saldo[]; log?: string[]; err?: unknown;
}) {
  const chiavi = [{ pubkey: p.firmatario, signer: true }, ...p.conti.filter((c) => c.pubkey !== p.firmatario)];
  const indice = (pk: string) => chiavi.findIndex((c) => c.pubkey === pk);
  const saldo = (s: Saldo, valore: bigint) => ({
    accountIndex: indice(s.conto), mint: s.mint, owner: s.owner, programId: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
    uiTokenAmount: { amount: valore.toString(), decimals: s.decimali, uiAmount: Number(valore) / 10 ** s.decimali, uiAmountString: '' },
  });
  return {
    slot: 300_000_000,
    blockTime: ts(p.data),
    version: 0,
    transaction: {
      signatures: [firma(p.etichetta)],
      message: {
        accountKeys: chiavi.map((c) => ({ pubkey: c.pubkey, signer: c.signer ?? false, writable: true, source: 'transaction' })),
        instructions: p.istruzioni,
        recentBlockhash: sol(`blockhash-${p.etichetta}`),
      },
    },
    meta: {
      err: p.err ?? null,
      fee: 5000,
      preTokenBalances: p.saldi.filter((s) => s.prima >= 0n).map((s) => saldo(s, s.prima)),
      postTokenBalances: p.saldi.map((s) => saldo(s, s.dopo)),
      innerInstructions: p.interne ?? [],
      logMessages: p.log ?? [],
    },
  };
}

const computeBudget = { programId: 'ComputeBudget111111111111111111111111111111', accounts: [], data: '3DTZbgwsozUF', stackHeight: null };
const transferChecked = (sorgente: string, destinazione: string, mint: string, importo: bigint, autorita: string, decimali = 6) => ({
  program: 'spl-token', programId: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA', stackHeight: null,
  parsed: { type: 'transferChecked', info: { source: sorgente, destination: destinazione, mint, authority: autorita,
    tokenAmount: { amount: importo.toString(), decimals: decimali, uiAmount: Number(importo) / 10 ** decimali, uiAmountString: '' } } },
});
const transfer = (sorgente: string, destinazione: string, importo: bigint, autorita: string) => ({
  program: 'spl-token', programId: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA', stackHeight: 2,
  parsed: { type: 'transfer', info: { source: sorgente, destination: destinazione, amount: importo.toString(), authority: autorita } },
});
const grezza = (programma: string, conti: string[], dati = '11') => ({ programId: programma, accounts: conti, data: dati, stackHeight: null });

const usdc = (conto: string, owner: string, prima: bigint, dopo: bigint): Saldo => ({ conto, mint: A.mintUsdc, owner, prima, dopo, decimali: 6 });

// Collector Crypt: acquisto di un pack da 25 USDC verso la raccolta.
scrivi('solana/cc-acquisto.json', transazioneSolana({
  etichetta: 'cc-acquisto', data: '2026-12-01T10:00:00Z', firmatario: A.utenteSol,
  conti: [{ pubkey: A.ataUtenteUsdc }, { pubkey: A.ataCcRaccolta }, { pubkey: A.mintUsdc }],
  istruzioni: [computeBudget, transferChecked(A.ataUtenteUsdc, A.ataCcRaccolta, A.mintUsdc, 25_000_000n, A.utenteSol)],
  saldi: [usdc(A.ataUtenteUsdc, A.utenteSol, 100_000_000n, 75_000_000n), usdc(A.ataCcRaccolta, A.ccRaccolta, 5_000_000_000n, 5_025_000_000n)],
}));

// Collector Crypt: la raccolta paga 20 USDC all'utente (buyback candidato), dentro un programma.
scrivi('solana/cc-buyback.json', transazioneSolana({
  etichetta: 'cc-buyback', data: '2026-12-02T09:00:00Z', firmatario: A.ccRaccolta,
  conti: [{ pubkey: A.ataCcRaccolta }, { pubkey: A.ataUtenteUsdc }, { pubkey: A.programmaSconosciuto }],
  istruzioni: [computeBudget, grezza(A.programmaSconosciuto, [A.ataCcRaccolta, A.ataUtenteUsdc])],
  interne: [{ index: 1, instructions: [transfer(A.ataCcRaccolta, A.ataUtenteUsdc, 20_000_000n, A.ccRaccolta)] }],
  saldi: [usdc(A.ataCcRaccolta, A.ccRaccolta, 5_025_000_000n, 5_005_000_000n), usdc(A.ataUtenteUsdc, A.utenteSol, 75_000_000n, 95_000_000n)],
}));

// Collector Crypt: pagamento verso la raccolta dismessa dopo la fine della validità: non è un acquisto.
scrivi('solana/cc-raccolta-scaduta.json', transazioneSolana({
  etichetta: 'cc-raccolta-scaduta', data: '2026-12-03T09:00:00Z', firmatario: A.utenteSol,
  conti: [{ pubkey: A.ataUtenteUsdc }, { pubkey: A.ataCcRaccoltaVecchia }],
  istruzioni: [transferChecked(A.ataUtenteUsdc, A.ataCcRaccoltaVecchia, A.mintUsdc, 10_000_000n, A.utenteSol)],
  saldi: [usdc(A.ataUtenteUsdc, A.utenteSol, 95_000_000n, 85_000_000n), usdc(A.ataCcRaccoltaVecchia, A.ccRaccoltaVecchia, 0n, 10_000_000n)],
}));

// Collector Crypt: un wallet del team paga la raccolta (va escluso).
scrivi('solana/cc-team.json', transazioneSolana({
  etichetta: 'cc-team', data: '2026-12-01T11:00:00Z', firmatario: A.ccTeam,
  conti: [{ pubkey: A.ataCcTeamUsdc }, { pubkey: A.ataCcRaccolta }],
  istruzioni: [transferChecked(A.ataCcTeamUsdc, A.ataCcRaccolta, A.mintUsdc, 50_000_000n, A.ccTeam)],
  saldi: [usdc(A.ataCcTeamUsdc, A.ccTeam, 50_000_000n, 0n), usdc(A.ataCcRaccolta, A.ccRaccolta, 5_005_000_000n, 5_055_000_000n)],
}));

// Collector Crypt: il team consegna la carta (NFT) all'utente, che poi la cede a un altro wallet.
scrivi('solana/cc-nft.json', transazioneSolana({
  etichetta: 'cc-nft', data: '2026-12-01T10:05:00Z', firmatario: A.ccTeam,
  conti: [{ pubkey: A.ataCcTeamNft }, { pubkey: A.ataUtenteNft }, { pubkey: A.mintCarta }, { pubkey: A.programmaSconosciuto }],
  istruzioni: [grezza(A.programmaSconosciuto, [A.ataCcTeamNft, A.ataUtenteNft, A.mintCarta])],
  interne: [{ index: 0, instructions: [transferChecked(A.ataCcTeamNft, A.ataUtenteNft, A.mintCarta, 1n, A.ccTeam, 0)] }],
  saldi: [
    { conto: A.ataCcTeamNft, mint: A.mintCarta, owner: A.ccTeam, prima: 1n, dopo: 0n, decimali: 0 },
    { conto: A.ataUtenteNft, mint: A.mintCarta, owner: A.utenteSol, prima: -1n, dopo: 1n, decimali: 0 },
  ],
}));
scrivi('solana/nft-uscita-senza-piattaforma.json', transazioneSolana({
  etichetta: 'nft-uscita', data: '2026-12-05T10:05:00Z', firmatario: A.utenteSol,
  conti: [{ pubkey: A.ataUtenteNft }, { pubkey: A.ataAltroNft }, { pubkey: A.mintCarta }],
  istruzioni: [transferChecked(A.ataUtenteNft, A.ataAltroNft, A.mintCarta, 1n, A.utenteSol, 0)],
  saldi: [
    { conto: A.ataUtenteNft, mint: A.mintCarta, owner: A.utenteSol, prima: 1n, dopo: 0n, decimali: 0 },
    { conto: A.ataAltroNft, mint: A.mintCarta, owner: A.altroSol, prima: -1n, dopo: 1n, decimali: 0 },
  ],
}));

// Transazione fallita: non produce movimenti.
scrivi('solana/fallita.json', transazioneSolana({
  etichetta: 'fallita', data: '2026-12-01T12:00:00Z', firmatario: A.utenteSol, err: { InstructionError: [0, 'Custom'] },
  conti: [{ pubkey: A.ataUtenteUsdc }, { pubkey: A.ataCcRaccolta }],
  istruzioni: [transferChecked(A.ataUtenteUsdc, A.ataCcRaccolta, A.mintUsdc, 25_000_000n, A.utenteSol)],
  saldi: [usdc(A.ataUtenteUsdc, A.utenteSol, 75_000_000n, 75_000_000n), usdc(A.ataCcRaccolta, A.ccRaccolta, 1n, 1n)],
}));

// Phygitals: acquisto, buyback, pagamenti a interno e commissioni (esclusi).
scrivi('solana/ph-acquisto.json', transazioneSolana({
  etichetta: 'ph-acquisto', data: '2026-12-03T10:00:00Z', firmatario: A.utenteSol,
  conti: [{ pubkey: A.ataUtenteUsdc }, { pubkey: A.ataPhRaccolta }],
  istruzioni: [transferChecked(A.ataUtenteUsdc, A.ataPhRaccolta, A.mintUsdc, 50_000_000n, A.utenteSol)],
  saldi: [usdc(A.ataUtenteUsdc, A.utenteSol, 95_000_000n, 45_000_000n), usdc(A.ataPhRaccolta, A.phRaccolta, 0n, 50_000_000n)],
}));
scrivi('solana/ph-buyback.json', transazioneSolana({
  etichetta: 'ph-buyback', data: '2026-12-04T10:00:00Z', firmatario: A.phRaccolta,
  conti: [{ pubkey: A.ataPhRaccolta }, { pubkey: A.ataUtenteUsdc }],
  istruzioni: [transferChecked(A.ataPhRaccolta, A.ataUtenteUsdc, A.mintUsdc, 40_000_000n, A.phRaccolta)],
  saldi: [usdc(A.ataPhRaccolta, A.phRaccolta, 50_000_000n, 10_000_000n), usdc(A.ataUtenteUsdc, A.utenteSol, 45_000_000n, 85_000_000n)],
}));
scrivi('solana/ph-esclusi.json', transazioneSolana({
  etichetta: 'ph-esclusi', data: '2026-12-04T11:00:00Z', firmatario: A.utenteSol,
  conti: [{ pubkey: A.ataUtenteUsdc }, { pubkey: A.ataPhInterno }, { pubkey: A.ataPhCommissioni }],
  istruzioni: [
    transferChecked(A.ataUtenteUsdc, A.ataPhInterno, A.mintUsdc, 1_000_000n, A.utenteSol),
    transferChecked(A.ataUtenteUsdc, A.ataPhCommissioni, A.mintUsdc, 2_000_000n, A.utenteSol),
  ],
  saldi: [
    usdc(A.ataUtenteUsdc, A.utenteSol, 85_000_000n, 82_000_000n),
    usdc(A.ataPhInterno, A.phInterno, 0n, 1_000_000n),
    usdc(A.ataPhCommissioni, A.phCommissioni, 0n, 2_000_000n),
  ],
}));

// Beezie Solana: evento Anchor BuybackExecuted (utente, nft, lordo, netto, commissione).
const discriminatore = (nome: string) => sha256(utf8ToBytes(`event:${nome}`)).slice(0, 8);
const tagEventoCpi = sha256(utf8ToBytes('anchor:event')).slice(0, 8).reverse();
const u64 = (v: bigint) => { const b = new Uint8Array(8); new DataView(b.buffer).setBigUint64(0, v, true); return b; };
const corpoBuyback = concatBytes(base58.decode(A.utenteSol), base58.decode(A.mintCarta), u64(30_000_000n), u64(28_500_000n), u64(1_500_000n));

scrivi('solana/bz-buyback-cpi.json', transazioneSolana({
  etichetta: 'bz-buyback-cpi', data: '2026-12-06T10:00:00Z', firmatario: A.utenteSol,
  conti: [{ pubkey: A.bzProgramma }, { pubkey: A.mintCarta }],
  istruzioni: [computeBudget, grezza(A.bzProgramma, [A.utenteSol, A.mintCarta], '2')],
  interne: [{ index: 1, instructions: [
    { ...grezza(A.bzProgramma, [A.bzProgramma], base58.encode(concatBytes(tagEventoCpi, discriminatore('BuybackExecuted'), corpoBuyback))), stackHeight: 2 },
  ] }],
  saldi: [],
  log: [
    `Program ${A.bzProgramma} invoke [1]`,
    'Program log: Instruction: Buyback',
    `Program ${A.bzProgramma} invoke [2]`,
    `Program ${A.bzProgramma} success`,
    `Program ${A.bzProgramma} success`,
  ],
}));
scrivi('solana/bz-buyback-log.json', transazioneSolana({
  etichetta: 'bz-buyback-log', data: '2026-12-06T11:00:00Z', firmatario: A.utenteSol,
  conti: [{ pubkey: A.bzProgramma }, { pubkey: A.programmaSconosciuto }],
  istruzioni: [grezza(A.programmaSconosciuto, []), grezza(A.bzProgramma, [A.utenteSol], '2')],
  saldi: [],
  log: [
    `Program ${A.programmaSconosciuto} invoke [1]`,
    // Un evento con lo stesso discriminatore emesso da un altro programma va ignorato.
    `Program data: ${base64.encode(concatBytes(discriminatore('BuybackExecuted'), corpoBuyback))}`,
    `Program ${A.programmaSconosciuto} success`,
    `Program ${A.bzProgramma} invoke [1]`,
    'Program log: Instruction: Buyback',
    `Program data: ${base64.encode(concatBytes(discriminatore('BuybackExecuted'), corpoBuyback))}`,
    `Program ${A.bzProgramma} consumed 1000 of 200000 compute units`,
    `Program ${A.bzProgramma} success`,
  ],
}));

// ───────────── EVM ─────────────
const T = {
  transfer: topicEvento('Transfer(address,address,uint256)'),
  paid: topicEvento('Paid(address,address,uint256,string)'),
  paidFirma: topicEvento('PaidWithSignature(address,address,uint256,string)'),
  soldBack: topicEvento('SoldBack(address,uint256,uint256,uint256)'),
  tpm: topicEvento('TokenPurchasedAndMinted(address,address,uint256,address,uint256)'),
  trade: topicEvento('TradeExecuted(address,address,uint256,address,uint256,bytes,uint256)'),
  played: topicEvento('Played(address,uint256)'),
  claw: topicEvento('ClawMachineCreated(address)'),
};
const stringaAbi = (testo: string) => {
  const hex = Buffer.from(testo).toString('hex');
  return codificaUint256(BigInt(testo.length)) + hex.padEnd(Math.ceil(hex.length / 64) * 64 || 64, '0');
};
const u = (v: bigint | number) => codificaUint256(BigInt(v));
const hexN = (n: number) => `0x${n.toString(16)}`;
function logEvm(p: { indirizzo: string; topics: string[]; dati?: string; blocco: number; tx: string; indice: number; data?: string }) {
  return {
    address: p.indirizzo, topics: p.topics, data: `0x${p.dati ?? ''}`, blockNumber: hexN(p.blocco),
    transactionHash: hashTx(p.tx), transactionIndex: '0x1', blockHash: hashTx(`blocco-${p.blocco}`),
    logIndex: hexN(p.indice), removed: false, ...(p.data ? { blockTimestamp: hexN(ts(p.data)) } : {}),
  };
}

scrivi('evm/cc-base.json', [
  logEvm({ indirizzo: A.ccGacha, topics: [T.paid, topicIndirizzo(A.utenteEvm), topicIndirizzo(A.usdcBase)],
    dati: u(25_000_000n) + u(64) + stringaAbi('pack-1'), blocco: 40_500_000, tx: 'cc-base-paid', indice: 3, data: '2026-12-01T10:00:00Z' }),
  logEvm({ indirizzo: A.ccGacha, topics: [T.paidFirma, topicIndirizzo(A.utenteEvm), topicIndirizzo(A.usdcBase)],
    dati: u(50_000_000n) + u(64) + stringaAbi('pack-2'), blocco: 40_500_100, tx: 'cc-base-paid-firma', indice: 0, data: '2026-12-01T11:00:00Z' }),
  logEvm({ indirizzo: A.ccGacha, topics: [T.soldBack, topicIndirizzo(A.utenteEvm), `0x${u(77)}`],
    dati: u(21_000_000n) + u(9), blocco: 40_500_200, tx: 'cc-base-soldback', indice: 5 }),
  logEvm({ indirizzo: A.ccGacha, topics: [T.paid, topicIndirizzo(A.utenteEvm), topicIndirizzo(A.tokenSconosciuto)],
    dati: u(10n ** 18n) + u(64) + stringaAbi('x'), blocco: 40_500_300, tx: 'cc-base-token-sconosciuto', indice: 1, data: '2026-12-01T12:00:00Z' }),
]);

scrivi('evm/courtyard-polygon.json', [
  // Acquisto dal minter con USDC, e trasferimento USDC nella stessa transazione (non va contato due volte).
  logEvm({ indirizzo: A.usdcPolygon, topics: [T.transfer, topicIndirizzo(A.utenteEvm), topicIndirizzo(A.cyRaccolta)],
    dati: u(30_000_000n), blocco: 65_000_000, tx: 'cy-acquisto', indice: 10, data: '2026-12-01T10:00:00Z' }),
  logEvm({ indirizzo: A.cyMinter, topics: [T.tpm, topicIndirizzo(A.utenteEvm)],
    dati: argomentoIndirizzo(A.cyRegistro) + u(1001) + argomentoIndirizzo(A.usdcPolygon) + u(30_000_000n),
    blocco: 65_000_000, tx: 'cy-acquisto', indice: 12, data: '2026-12-01T10:00:00Z' }),
  // Solo trasferimento USDC verso un indirizzo di incasso (percorso alternativo).
  logEvm({ indirizzo: A.usdcPolygon, topics: [T.transfer, topicIndirizzo(A.utenteEvm), topicIndirizzo(A.cyRaccolta)],
    dati: u(15_000_000n), blocco: 65_000_100, tx: 'cy-incasso', indice: 2, data: '2026-12-02T10:00:00Z' }),
  // Canale carta: la carta arriva, il pagamento non è on-chain → stima.
  logEvm({ indirizzo: A.cyCanaleCarta, topics: [T.tpm, topicIndirizzo(A.utenteEvm)],
    dati: argomentoIndirizzo(A.cyRegistro) + u(1002) + argomentoIndirizzo('0x0000000000000000000000000000000000000000') + u(0),
    blocco: 65_000_200, tx: 'cy-carta', indice: 4, data: '2026-12-03T10:00:00Z' }),
  // Buyback: chi compra è il wallet operativo della piattaforma.
  logEvm({ indirizzo: A.cyOperatore, topics: [T.trade, topicIndirizzo(A.cyBuyback), topicIndirizzo(A.utenteEvm), `0x${u(1001)}`],
    dati: argomentoIndirizzo(A.usdcPolygon) + u(27_000_000n) + u(128) + u(0) + u(2) + 'abcd'.padEnd(64, '0'),
    blocco: 65_000_300, tx: 'cy-buyback', indice: 7, data: '2026-12-04T10:00:00Z' }),
  // Vendita sul mercato a un altro wallet.
  logEvm({ indirizzo: A.cyOperatore, topics: [T.trade, topicIndirizzo(A.altroEvm), topicIndirizzo(A.utenteEvm), `0x${u(1003)}`],
    dati: argomentoIndirizzo(A.usdcPolygon) + u(40_000_000n) + u(128) + u(400_000n) + u(0),
    blocco: 65_000_400, tx: 'cy-vendita', indice: 1, data: '2026-12-05T10:00:00Z' }),
  // Acquisto sul mercato da un altro wallet.
  logEvm({ indirizzo: A.cyOperatore, topics: [T.trade, topicIndirizzo(A.utenteEvm), topicIndirizzo(A.altroEvm), `0x${u(1004)}`],
    dati: argomentoIndirizzo(A.usdcPolygon) + u(12_000_000n) + u(128) + u(120_000n) + u(0),
    blocco: 65_000_500, tx: 'cy-acquisto-mercato', indice: 3, data: '2026-12-06T10:00:00Z' }),
]);

scrivi('evm/beezie-base.json', [
  logEvm({ indirizzo: A.bzClaw, topics: [T.played, topicIndirizzo(A.utenteEvm), `0x${u(25_000_000n)}`],
    blocco: 41_000_000, tx: 'bz-played', indice: 2, data: '2026-12-01T10:00:00Z' }),
  logEvm({ indirizzo: A.usdcBase, topics: [T.transfer, topicIndirizzo(A.bzGestione), topicIndirizzo(A.utenteEvm)],
    dati: u(18_000_000n), blocco: 41_000_100, tx: 'bz-swapback', indice: 6, data: '2026-12-02T10:00:00Z' }),
]);
scrivi('evm/beezie-factory.json', [
  logEvm({ indirizzo: A.bzFactory, topics: [T.claw, topicIndirizzo(evm('bz-claw-2'))], blocco: 40_451_600, tx: 'bz-claw-2', indice: 0 }),
]);

// Firme per la lettura incrementale (dalla più recente alla più vecchia).
scrivi('solana/firme-utente.json', [
  { signature: firma('ph-esclusi'), slot: 6, err: null, blockTime: ts('2026-12-04T11:00:00Z') },
  { signature: firma('ph-buyback'), slot: 5, err: null, blockTime: ts('2026-12-04T10:00:00Z') },
  { signature: firma('ph-acquisto'), slot: 4, err: null, blockTime: ts('2026-12-03T10:00:00Z') },
  { signature: firma('fallita'), slot: 3, err: { InstructionError: [0, 'Custom'] }, blockTime: ts('2026-12-01T12:00:00Z') },
  { signature: firma('cc-nft'), slot: 2, err: null, blockTime: ts('2026-12-01T10:05:00Z') },
  { signature: firma('cc-acquisto'), slot: 1, err: null, blockTime: ts('2026-12-01T10:00:00Z') },
]);
scrivi('solana/firme-conto-usdc.json', [
  { signature: firma('ph-buyback'), slot: 5, err: null, blockTime: ts('2026-12-04T10:00:00Z') },
  { signature: firma('cc-buyback'), slot: 2, err: null, blockTime: ts('2026-12-02T09:00:00Z') },
  { signature: firma('cc-acquisto'), slot: 1, err: null, blockTime: ts('2026-12-01T10:00:00Z') },
]);
