-- HoloTally · schema su Cloudflare D1 (SQLite)
-- Porta fedele delle migrazioni Postgres di Supabase (rimosse dal repository, restano nella storia di git), con le tabelle di Better Auth.
--
-- Convenzioni del porting:
-- - enum Postgres → TEXT con CHECK sui valori ammessi;
-- - uuid → TEXT (uuid v4 generato dal database se l'inserimento non lo indica);
-- - timestamptz → TEXT ISO-8601 UTC nella forma di Date.toISOString() (AAAA-MM-GGTHH:MM:SS.sssZ):
--   il CHECK la impone, così i confronti tra stringhe coincidono con quelli tra istanti;
-- - date → TEXT AAAA-MM-GG; jsonb → TEXT con json_valid; boolean → INTEGER 0/1;
-- - importi on-chain in micro-USDC → INTEGER; numeric in euro e quote → REAL;
-- - bigint identity → INTEGER PRIMARY KEY AUTOINCREMENT (gli id non si riusano, come in Postgres);
-- - la sicurezza a livello di riga non esiste in SQLite: la applica il livello dati (worker/src/dati),
--   in cui ogni funzione dell'utente filtra per l'id dell'utente autenticato.
-- Tabelle STRICT: SQLite rifiuta i valori del tipo sbagliato invece di convertirli in silenzio.

-- ───────────────────────── Better Auth (tabelle di base) ─────────────────────────
-- Nomi e colonne come li scrive Better Auth 1.7 (getAuthTables). Le date sono stringhe ISO
-- e i booleani 0/1, come le converte l'adattatore Kysely su SQLite. Nessuna colonna in più
-- obbligatoria: il controllo dello schema di Better Auth rifiuterebbe gli inserimenti.
create table "user" (
  "id" text not null primary key,
  "name" text not null,
  "email" text not null unique,
  "emailVerified" integer not null default 0 check ("emailVerified" in (0, 1)),
  "image" text,
  "createdAt" text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  "updatedAt" text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

create table "session" (
  "id" text not null primary key,
  "expiresAt" text not null,
  "token" text not null unique,
  "createdAt" text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  "updatedAt" text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  "ipAddress" text,
  "userAgent" text,
  "userId" text not null references "user" ("id") on delete cascade
);
create index "session_userId_idx" on "session" ("userId");

create table "account" (
  "id" text not null primary key,
  "accountId" text not null,
  "providerId" text not null,
  "userId" text not null references "user" ("id") on delete cascade,
  "accessToken" text,
  "refreshToken" text,
  "idToken" text,
  "accessTokenExpiresAt" text,
  "refreshTokenExpiresAt" text,
  "scope" text,
  "password" text,
  "createdAt" text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  "updatedAt" text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
create index "account_userId_idx" on "account" ("userId");

create table "verification" (
  "id" text not null primary key,
  "identifier" text not null,
  "value" text not null,
  "expiresAt" text not null,
  "createdAt" text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  "updatedAt" text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
create index "verification_identifier_idx" on "verification" ("identifier");

-- ───────────────────────── Configurazione ─────────────────────────
-- Impostazioni pubbliche del servizio, ad esempio pro_attivo.
create table impostazioni (
  chiave text primary key,
  valore text not null check (json_valid(valore)),
  aggiornato text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    check (aggiornato = strftime('%Y-%m-%dT%H:%M:%fZ', aggiornato))
) strict;

-- ───────────────────────── Registro degli indirizzi ─────────────────────────
-- Wallet e contratti delle piattaforme con ruolo e date di validità. Unica fonte degli indirizzi per i decodificatori.
create table indirizzi_piattaforma (
  id integer primary key autoincrement,
  piattaforma text not null check (piattaforma in ('collector_crypt', 'courtyard', 'phygitals', 'beezie')),
  chain text not null check (chain in ('solana', 'polygon', 'base')),
  indirizzo text not null,
  ruolo text not null check (ruolo in (
    'raccolta', 'buyback', 'distributore', 'registro', 'team', 'minter', 'operatore',
    'canale_carta', 'commissioni', 'factory', 'programma', 'token_pagamento', 'interno'
  )),
  valido_da text check (valido_da = date(valido_da)),
  valido_a text check (valido_a = date(valido_a)),
  fonte text not null,
  verificato integer not null default 0 check (verificato in (0, 1)),
  note text,
  unique (piattaforma, chain, indirizzo, ruolo),
  check (valido_a is null or valido_da is null or valido_a >= valido_da)
) strict;

-- ───────────────────────── Dati on-chain condivisi ─────────────────────────
create table carte (
  id integer primary key autoincrement,
  piattaforma text not null check (piattaforma in ('collector_crypt', 'courtyard', 'phygitals', 'beezie')),
  chain text not null check (chain in ('solana', 'polygon', 'base')),
  contratto text not null,
  token_id text not null,
  nome text,
  grader text,
  voto text,
  certificato text,
  valore_dichiarato_micro integer check (valore_dichiarato_micro >= 0),
  ultima_vendita_micro integer check (ultima_vendita_micro >= 0),
  ultima_vendita_il text check (ultima_vendita_il = strftime('%Y-%m-%dT%H:%M:%fZ', ultima_vendita_il)),
  proprietario text,
  metadati text not null default '{}' check (json_valid(metadati)),
  aggiornato text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    check (aggiornato = strftime('%Y-%m-%dT%H:%M:%fZ', aggiornato)),
  unique (chain, contratto, token_id)
) strict;
create index carte_certificato_idx on carte (grader, certificato) where certificato is not null;
create index carte_proprietario_idx on carte (proprietario);

create table passaggi_carta (
  id integer primary key autoincrement,
  carta_id integer not null references carte (id) on delete cascade,
  chain text not null check (chain in ('solana', 'polygon', 'base')),
  tx text not null,
  indice_evento integer not null check (indice_evento >= 0),
  data text not null check (data = strftime('%Y-%m-%dT%H:%M:%fZ', data)),
  da text,
  a text,
  tipo text not null check (tipo in (
    'acquisto_pack', 'buyback', 'vendita', 'acquisto_mercato', 'trasferimento_in', 'trasferimento_out', 'ritiro'
  )),
  piattaforma text check (piattaforma in ('collector_crypt', 'courtyard', 'phygitals', 'beezie')),
  prezzo_micro integer check (prezzo_micro >= 0),
  unique (carta_id, chain, tx, indice_evento)
) strict;
create index passaggi_carta_carta_idx on passaggi_carta (carta_id, data desc);

create table movimenti (
  id integer primary key autoincrement,
  chain text not null check (chain in ('solana', 'polygon', 'base')),
  tx text not null,
  indice_evento integer not null check (indice_evento >= 0),
  data text not null check (data = strftime('%Y-%m-%dT%H:%M:%fZ', data)),
  wallet text not null,
  piattaforma text not null check (piattaforma in ('collector_crypt', 'courtyard', 'phygitals', 'beezie')),
  tipo text not null check (tipo in (
    'acquisto_pack', 'buyback', 'vendita', 'acquisto_mercato', 'trasferimento_in', 'trasferimento_out', 'ritiro'
  )),
  importo_micro integer not null check (importo_micro >= 0),
  token text not null,
  stimato integer not null default 0 check (stimato in (0, 1)),
  carta_id integer references carte (id) on delete set null,
  controparte text,
  creato text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    check (creato = strftime('%Y-%m-%dT%H:%M:%fZ', creato)),
  -- Idempotenza: rileggere la stessa transazione non duplica il movimento.
  unique (chain, tx, indice_evento, wallet)
) strict;
create index movimenti_wallet_data_idx on movimenti (wallet, data desc);
-- In più rispetto a Postgres: SQLite non indicizza le chiavi esterne e senza indice
-- l'eliminazione di una carta scorrerebbe tutti i movimenti.
create index movimenti_carta_idx on movimenti (carta_id) where carta_id is not null;

create table cambi_eur (
  giorno text primary key check (giorno = date(giorno)),
  eur_per_usd real not null check (eur_per_usd > 0),
  fonte text not null default 'BCE'
) strict;

-- Versioni datate delle regole dei pack: nuova riga solo quando cambia l'hash della pagina.
create table regole_pack (
  id integer primary key autoincrement,
  piattaforma text not null check (piattaforma in ('collector_crypt', 'courtyard', 'phygitals', 'beezie')),
  pack_slug text not null,
  nome text not null,
  url_fonte text not null,
  letto_il text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    check (letto_il = strftime('%Y-%m-%dT%H:%M:%fZ', letto_il)),
  prezzo_micro integer check (prezzo_micro >= 0),
  distribuzione text check (json_valid(distribuzione)),
  quota_buyback real check (quota_buyback between 0 and 1),
  finestra_buyback text,
  hash text not null,
  unique (piattaforma, pack_slug, hash)
) strict;
create index regole_pack_recenti_idx on regole_pack (piattaforma, pack_slug, letto_il desc);

-- Pagine pubbliche lette dal lettore delle regole. Si attivano dopo la verifica dei termini d'uso.
create table sorgenti_regole (
  url text primary key,
  piattaforma text not null check (piattaforma in ('collector_crypt', 'courtyard', 'phygitals', 'beezie')),
  pack_slug text not null,
  attiva integer not null default 0 check (attiva in (0, 1)),
  ultima_lettura text check (ultima_lettura = strftime('%Y-%m-%dT%H:%M:%fZ', ultima_lettura)),
  note text
) strict;

create table tariffe_ritiro (
  id integer primary key autoincrement,
  piattaforma text not null check (piattaforma in ('collector_crypt', 'courtyard', 'phygitals', 'beezie')),
  paese text not null default 'IT' check (length(paese) = 2),
  spedizione_eur real not null check (spedizione_eur >= 0),
  commissioni_eur real not null default 0 check (commissioni_eur >= 0),
  sdoganamento_eur real not null default 0 check (sdoganamento_eur >= 0),
  dazio_quota real not null default 0 check (dazio_quota between 0 and 1),
  iva_quota real not null default 0.22 check (iva_quota between 0 and 1),
  origine_ue integer not null default 0 check (origine_ue in (0, 1)),
  fonte text not null,
  valido_dal text not null default (date('now')) check (valido_dal = date(valido_dal)),
  note text
) strict;

-- Cache della PSA Public API (piano gratuito: 100 chiamate al giorno). Solo lato server.
create table cache_psa (
  numero text primary key check (length(numero) between 5 and 12 and numero not glob '*[^0-9]*'),
  certificato text check (json_valid(certificato)), -- null = certificato non trovato
  letto_il text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    check (letto_il = strftime('%Y-%m-%dT%H:%M:%fZ', letto_il))
) strict;

-- ───────────────────────── Dati degli utenti ─────────────────────────
-- Ogni tabella dell'utente rimanda a "user"(id) con ON DELETE CASCADE: eliminare l'utente
-- elimina tutti i suoi dati (GDPR). L'id predefinito è un uuid v4.
create table wallet_utente (
  id text primary key default (lower(
    hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2) || '-'
    || substr('89ab', 1 + (abs(random()) % 4), 1) || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6))
  )),
  utente text not null references "user" ("id") on delete cascade,
  famiglia text not null check (famiglia in ('solana', 'evm')),
  indirizzo text not null,
  etichetta text check (length(etichetta) <= 40),
  stato text not null default 'sola_lettura' check (stato in ('verificato', 'sola_lettura')),
  creato text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    check (creato = strftime('%Y-%m-%dT%H:%M:%fZ', creato)),
  unique (utente, famiglia, indirizzo),
  -- Stessi formati delle espressioni regolari di Postgres, scritti con GLOB (SQLite non ha regexp).
  -- La forma canonica (EVM in minuscolo, senza spazi) la prepara il livello dati.
  check (
    (famiglia = 'evm' and length(indirizzo) = 42 and substr(indirizzo, 1, 2) = '0x'
      and substr(indirizzo, 3) not glob '*[^0-9a-f]*')
    or (famiglia = 'solana' and length(indirizzo) between 32 and 44
      and indirizzo not glob '*[^1-9A-HJ-NP-Za-km-z]*')
  )
) strict;
create index wallet_utente_indirizzo_idx on wallet_utente (indirizzo);

create table nonce_firma (
  id text primary key default (lower(
    hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2) || '-'
    || substr('89ab', 1 + (abs(random()) % 4), 1) || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6))
  )),
  utente text not null references "user" ("id") on delete cascade,
  famiglia text not null check (famiglia in ('solana', 'evm')),
  indirizzo text not null,
  messaggio text not null,
  scade text not null check (scade = strftime('%Y-%m-%dT%H:%M:%fZ', scade)),
  usato_il text check (usato_il = strftime('%Y-%m-%dT%H:%M:%fZ', usato_il)),
  creato text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    check (creato = strftime('%Y-%m-%dT%H:%M:%fZ', creato))
) strict;
create index nonce_firma_utente_idx on nonce_firma (utente);
create index nonce_firma_scade_idx on nonce_firma (scade);

create table limiti (
  id text primary key default (lower(
    hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2) || '-'
    || substr('89ab', 1 + (abs(random()) % 4), 1) || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6))
  )),
  utente text not null references "user" ("id") on delete cascade,
  periodo text not null default 'mese' check (periodo in ('giorno', 'settimana', 'mese')),
  piattaforma text check (piattaforma in ('collector_crypt', 'courtyard', 'phygitals', 'beezie')),
  importo_eur real not null check (importo_eur >= 0 and importo_eur <= 1000000),
  canale text not null default 'email' check (canale in ('email', 'push')),
  attivo integer not null default 1 check (attivo in (0, 1)),
  ultimo_avviso text check (ultimo_avviso = strftime('%Y-%m-%dT%H:%M:%fZ', ultimo_avviso)),
  creato text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    check (creato = strftime('%Y-%m-%dT%H:%M:%fZ', creato))
) strict;
create index limiti_utente_idx on limiti (utente);

create table abbonamenti (
  utente text primary key references "user" ("id") on delete cascade,
  stato text,
  intervallo text check (intervallo in ('mese', 'anno')),
  scadenza text check (scadenza = strftime('%Y-%m-%dT%H:%M:%fZ', scadenza)),
  prova_fino text check (prova_fino = strftime('%Y-%m-%dT%H:%M:%fZ', prova_fino)),
  prova_usata integer not null default 0 check (prova_usata in (0, 1)),
  stripe_customer text unique,
  stripe_subscription text unique,
  aggiornato text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    check (aggiornato = strftime('%Y-%m-%dT%H:%M:%fZ', aggiornato))
) strict;

create table preferenze (
  utente text primary key references "user" ("id") on delete cascade,
  lingua text not null default 'it' check (lingua in ('it', 'en')),
  consenso_email integer not null default 0 check (consenso_email in (0, 1)),
  consenso_push integer not null default 0 check (consenso_push in (0, 1)),
  aggiornato text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    check (aggiornato = strftime('%Y-%m-%dT%H:%M:%fZ', aggiornato))
) strict;

create table iscrizioni_push (
  id text primary key default (lower(
    hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2) || '-'
    || substr('89ab', 1 + (abs(random()) % 4), 1) || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6))
  )),
  utente text not null references "user" ("id") on delete cascade,
  endpoint text not null unique check (substr(endpoint, 1, 8) = 'https://'),
  p256dh text not null,
  auth text not null,
  creato text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    check (creato = strftime('%Y-%m-%dT%H:%M:%fZ', creato))
) strict;
create index iscrizioni_push_utente_idx on iscrizioni_push (utente);

create table carte_seguite (
  utente text not null references "user" ("id") on delete cascade,
  carta_id integer not null references carte (id) on delete cascade,
  creato text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    check (creato = strftime('%Y-%m-%dT%H:%M:%fZ', creato)),
  primary key (utente, carta_id)
) strict;
create index carte_seguite_carta_idx on carte_seguite (carta_id);

create table pack_seguiti (
  utente text not null references "user" ("id") on delete cascade,
  piattaforma text not null check (piattaforma in ('collector_crypt', 'courtyard', 'phygitals', 'beezie')),
  pack_slug text not null,
  creato text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    check (creato = strftime('%Y-%m-%dT%H:%M:%fZ', creato)),
  primary key (utente, piattaforma, pack_slug)
) strict;

-- ───────────────────────── Funzionamento interno ─────────────────────────
create table stato_indicizzatore (
  chain text not null check (chain in ('solana', 'polygon', 'base')),
  indirizzo text not null,
  ultimo_cursore text,
  storico_completo integer not null default 0 check (storico_completo in (0, 1)),
  ultima_lettura text check (ultima_lettura = strftime('%Y-%m-%dT%H:%M:%fZ', ultima_lettura)),
  prossima_lettura text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    check (prossima_lettura = strftime('%Y-%m-%dT%H:%M:%fZ', prossima_lettura)),
  errori_consecutivi integer not null default 0,
  ultimo_errore text,
  primary key (chain, indirizzo)
) strict;
create index stato_indicizzatore_prossima_idx on stato_indicizzatore (prossima_lettura);

create table controlli_totali (
  giorno text not null check (giorno = date(giorno)),
  piattaforma text not null check (piattaforma in ('collector_crypt', 'courtyard', 'phygitals', 'beezie')),
  totale_indice_micro integer not null,
  totale_defillama_usd real,
  scarto_quota real,
  allarme integer not null default 0 check (allarme in (0, 1)),
  primary key (giorno, piattaforma)
) strict;

-- Contatori per limitare le richieste anonime. La chiave è un hash, mai un IP in chiaro.
create table limiti_richieste (
  chiave text not null,
  finestra text not null check (finestra = strftime('%Y-%m-%dT%H:%M:%fZ', finestra)),
  conteggio integer not null default 0,
  primary key (chiave, finestra)
) strict;
create index limiti_richieste_finestra_idx on limiti_richieste (finestra);

-- ───────────────────────── Piano degli utenti ─────────────────────────
-- Stessa regola di piano_di() in Postgres e di pianoEffettivo() in packages/core/src/piani.ts:
-- Free finché il Pro non è attivo; poi Pro con una prova in corso o un abbonamento active/trialing
-- non scaduto. La usano i trigger e il livello dati.
create view piano_utenti as
select
  u."id" as user_id,
  case
    when coalesce((select json_extract(i.valore, '$') from impostazioni i where i.chiave = 'pro_attivo'), 0) = 1
      and exists (
        select 1 from abbonamenti a
        where a.utente = u."id"
          and (
            (a.prova_fino is not null and a.prova_fino > strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
            or (a.stato in ('active', 'trialing')
              and (a.scadenza is null or a.scadenza > strftime('%Y-%m-%dT%H:%M:%fZ', 'now')))
          )
      )
    then 'pro'
    else 'free'
  end as piano
from "user" u;
