/**
 * Parser delle pagine dei pack (F3). La struttura delle pagine delle piattaforme non è ancora
 * nota: per ora c'è solo un parser generico (titolo, testo della parte principale, primo prezzo
 * in dollari). I parser specifici (distribuzione dei valori, buyback) vanno scritti in Fase 3,
 * dopo la verifica dei termini d'uso, e registrati in PARSER_PER_PIATTAFORMA.
 */
import { usdcAMicro, type Piattaforma } from '@holotally/core';

export interface RegolaEstratta {
  /** Testo su cui si calcola l'hash: solo la parte che descrive il pack, senza menu e script. */
  parteSignificativa: string;
  nome: string | null;
  prezzoMicro: number | null;
}

export interface ParserRegole {
  estrai(html: string): RegolaEstratta;
}

const ENTITA: Record<string, string> = { '&amp;': '&', '&nbsp;': ' ', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'" };

function testoPulito(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&(amp|nbsp|lt|gt|quot|#39);/g, (e) => ENTITA[e] ?? ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function primo(html: string, tag: string): string | null {
  const m = new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)</${tag}>`, 'i').exec(html);
  return m ? m[1]! : null;
}

export const parserGenerico: ParserRegole = {
  estrai(html: string): RegolaEstratta {
    const senzaCodice = html
      .replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(/<(script|style|noscript|svg|template)\b[\s\S]*?<\/\1>/gi, ' ');
    const titolo = primo(senzaCodice, 'title') ?? primo(senzaCodice, 'h1');
    const parte = testoPulito(primo(senzaCodice, 'main') ?? primo(senzaCodice, 'body') ?? senzaCodice);
    const prezzo = /\$\s?(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)/.exec(parte);
    return {
      parteSignificativa: parte,
      nome: titolo ? testoPulito(titolo) || null : null,
      prezzoMicro: prezzo ? usdcAMicro(Number(prezzo[1]!.replace(/,/g, ''))) : null,
    };
  },
};

export const PARSER_PER_PIATTAFORMA: Record<Piattaforma, ParserRegole> = {
  collector_crypt: parserGenerico,
  courtyard: parserGenerico,
  phygitals: parserGenerico,
  beezie: parserGenerico,
};
