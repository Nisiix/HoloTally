/**
 * Interpretazione minima di robots.txt (RFC 9309): gruppo più specifico per lo User-Agent,
 * altrimenti "*"; regola Allow/Disallow più lunga che corrisponde; a parità vince Allow.
 * Supporta i caratteri jolly "*" e "$".
 */

interface Regola { consenti: boolean; schema: string }

function gruppi(testo: string): Array<{ agenti: string[]; regole: Regola[] }> {
  const risultato: Array<{ agenti: string[]; regole: Regola[] }> = [];
  let corrente: { agenti: string[]; regole: Regola[] } | null = null;
  let leggendoAgenti = false;
  for (const grezza of testo.split(/\r?\n/)) {
    const riga = grezza.replace(/#.*$/, '').trim();
    const m = /^([A-Za-z-]+)\s*:\s*(.*)$/.exec(riga);
    if (!m) continue;
    const campo = m[1]!.toLowerCase();
    const valore = m[2]!.trim();
    if (campo === 'user-agent') {
      if (!leggendoAgenti || !corrente) {
        corrente = { agenti: [], regole: [] };
        risultato.push(corrente);
      }
      corrente.agenti.push(valore.toLowerCase());
      leggendoAgenti = true;
    } else if ((campo === 'allow' || campo === 'disallow') && corrente) {
      leggendoAgenti = false;
      if (valore !== '') corrente.regole.push({ consenti: campo === 'allow', schema: valore });
    } else {
      leggendoAgenti = false;
    }
  }
  return risultato;
}

function corrisponde(schema: string, percorso: string): boolean {
  const ancorato = schema.endsWith('$');
  const corpo = (ancorato ? schema.slice(0, -1) : schema)
    .split('*')
    .map((p) => p.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
    .join('.*');
  return new RegExp(`^${corpo}${ancorato ? '$' : ''}`).test(percorso);
}

export function consentitoDaRobots(testo: string, userAgent: string, percorso: string): boolean {
  const nome = userAgent.split('/')[0]!.toLowerCase();
  const tutti = gruppi(testo);
  const specifici = tutti.filter((g) => g.agenti.some((a) => a !== '*' && nome.includes(a)));
  const scelti = specifici.length > 0 ? specifici : tutti.filter((g) => g.agenti.includes('*'));
  let migliore: Regola | null = null;
  for (const r of scelti.flatMap((g) => g.regole)) {
    if (!corrisponde(r.schema, percorso)) continue;
    if (!migliore || r.schema.length > migliore.schema.length || (r.schema.length === migliore.schema.length && r.consenti)) migliore = r;
  }
  return migliore?.consenti ?? true;
}
