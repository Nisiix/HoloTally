-- HoloTally · schema iniziale
-- Tabelle degli utenti con sicurezza a livello di riga (RLS); dati on-chain condivisi in sola lettura.
-- Le scritture dei dati on-chain arrivano solo dall'indicizzatore con la chiave service role.

-- ───────────────────────── Tipi ─────────────────────────
create type public.chain as enum ('solana', 'polygon', 'base');
create type public.famiglia_indirizzo as enum ('solana', 'evm');
create type public.piattaforma as enum ('collector_crypt', 'courtyard', 'phygitals', 'beezie');
create type public.tipo_movimento as enum (
  'acquisto_pack', 'buyback', 'vendita', 'acquisto_mercato', 'trasferimento_in', 'trasferimento_out', 'ritiro'
);
create type public.ruolo_indirizzo as enum (
  'raccolta', 'buyback', 'distributore', 'registro', 'team', 'minter', 'operatore',
  'canale_carta', 'commissioni', 'factory', 'programma', 'token_pagamento', 'interno'
);
create type public.periodo_limite as enum ('giorno', 'settimana', 'mese');
create type public.canale_avviso as enum ('email', 'push');
create type public.stato_wallet as enum ('verificato', 'sola_lettura');

-- ───────────────────────── Configurazione ─────────────────────────
create table public.impostazioni (
  chiave text primary key,
  valore jsonb not null,
  aggiornato timestamptz not null default now()
);
comment on table public.impostazioni is 'Impostazioni pubbliche del servizio, ad esempio pro_attivo.';

insert into public.impostazioni (chiave, valore) values
  ('pro_attivo', 'false'::jsonb); -- il Pro si attiva alla fine della Fase 2

-- ───────────────────────── Registro degli indirizzi ─────────────────────────
create table public.indirizzi_piattaforma (
  id bigint generated always as identity primary key,
  piattaforma public.piattaforma not null,
  chain public.chain not null,
  indirizzo text not null,
  ruolo public.ruolo_indirizzo not null,
  valido_da date,
  valido_a date,
  fonte text not null,
  verificato boolean not null default false,
  note text,
  unique (piattaforma, chain, indirizzo, ruolo),
  check (valido_a is null or valido_da is null or valido_a >= valido_da)
);
comment on table public.indirizzi_piattaforma is
  'Wallet e contratti delle piattaforme con ruolo e date di validità. Unica fonte degli indirizzi per i decodificatori.';

-- ───────────────────────── Dati on-chain condivisi ─────────────────────────
create table public.carte (
  id bigint generated always as identity primary key,
  piattaforma public.piattaforma not null,
  chain public.chain not null,
  contratto text not null,
  token_id text not null,
  nome text,
  grader text,
  voto text,
  certificato text,
  valore_dichiarato_micro bigint check (valore_dichiarato_micro >= 0),
  ultima_vendita_micro bigint check (ultima_vendita_micro >= 0),
  ultima_vendita_il timestamptz,
  proprietario text,
  metadati jsonb not null default '{}'::jsonb,
  aggiornato timestamptz not null default now(),
  unique (chain, contratto, token_id)
);
create index carte_certificato_idx on public.carte (grader, certificato) where certificato is not null;
create index carte_proprietario_idx on public.carte (proprietario);

create table public.passaggi_carta (
  id bigint generated always as identity primary key,
  carta_id bigint not null references public.carte (id) on delete cascade,
  chain public.chain not null,
  tx text not null,
  indice_evento integer not null check (indice_evento >= 0),
  data timestamptz not null,
  da text,
  a text,
  tipo public.tipo_movimento not null,
  piattaforma public.piattaforma,
  prezzo_micro bigint check (prezzo_micro >= 0),
  unique (carta_id, chain, tx, indice_evento)
);
create index passaggi_carta_carta_idx on public.passaggi_carta (carta_id, data desc);

create table public.movimenti (
  id bigint generated always as identity primary key,
  chain public.chain not null,
  tx text not null,
  indice_evento integer not null check (indice_evento >= 0),
  data timestamptz not null,
  wallet text not null,
  piattaforma public.piattaforma not null,
  tipo public.tipo_movimento not null,
  importo_micro bigint not null check (importo_micro >= 0),
  token text not null,
  stimato boolean not null default false,
  carta_id bigint references public.carte (id) on delete set null,
  controparte text,
  creato timestamptz not null default now(),
  -- Idempotenza: rileggere la stessa transazione non duplica il movimento.
  unique (chain, tx, indice_evento, wallet)
);
create index movimenti_wallet_data_idx on public.movimenti (wallet, data desc);

create table public.cambi_eur (
  giorno date primary key,
  eur_per_usd numeric(12, 6) not null check (eur_per_usd > 0),
  fonte text not null default 'BCE'
);

create table public.regole_pack (
  id bigint generated always as identity primary key,
  piattaforma public.piattaforma not null,
  pack_slug text not null,
  nome text not null,
  url_fonte text not null,
  letto_il timestamptz not null default now(),
  prezzo_micro bigint check (prezzo_micro >= 0),
  distribuzione jsonb,
  quota_buyback numeric(5, 4) check (quota_buyback between 0 and 1),
  finestra_buyback text,
  hash text not null,
  unique (piattaforma, pack_slug, hash)
);
create index regole_pack_recenti_idx on public.regole_pack (piattaforma, pack_slug, letto_il desc);
comment on table public.regole_pack is 'Versioni datate delle regole dei pack: nuova riga solo quando cambia l''hash della pagina.';

create table public.sorgenti_regole (
  url text primary key,
  piattaforma public.piattaforma not null,
  pack_slug text not null,
  attiva boolean not null default false,
  ultima_lettura timestamptz,
  note text
);
comment on table public.sorgenti_regole is 'Pagine pubbliche lette dal lettore delle regole. Si attivano dopo la verifica dei termini d''uso.';

create table public.tariffe_ritiro (
  id bigint generated always as identity primary key,
  piattaforma public.piattaforma not null,
  paese char(2) not null default 'IT',
  spedizione_eur numeric(10, 2) not null check (spedizione_eur >= 0),
  commissioni_eur numeric(10, 2) not null default 0 check (commissioni_eur >= 0),
  sdoganamento_eur numeric(10, 2) not null default 0 check (sdoganamento_eur >= 0),
  dazio_quota numeric(5, 4) not null default 0 check (dazio_quota between 0 and 1),
  iva_quota numeric(5, 4) not null default 0.22 check (iva_quota between 0 and 1),
  origine_ue boolean not null default false,
  fonte text not null,
  valido_dal date not null default current_date,
  note text
);

-- ───────────────────────── Dati degli utenti ─────────────────────────
create table public.wallet_utente (
  id uuid primary key default gen_random_uuid(),
  utente uuid not null default auth.uid() references auth.users (id) on delete cascade,
  famiglia public.famiglia_indirizzo not null,
  indirizzo text not null,
  etichetta text check (char_length(etichetta) <= 40),
  stato public.stato_wallet not null default 'sola_lettura',
  creato timestamptz not null default now(),
  unique (utente, famiglia, indirizzo),
  check (
    (famiglia = 'evm' and indirizzo ~ '^0x[0-9a-f]{40}$')
    or (famiglia = 'solana' and indirizzo ~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$')
  )
);
create index wallet_utente_indirizzo_idx on public.wallet_utente (indirizzo);

create table public.nonce_firma (
  id uuid primary key default gen_random_uuid(),
  utente uuid not null references auth.users (id) on delete cascade,
  famiglia public.famiglia_indirizzo not null,
  indirizzo text not null,
  messaggio text not null,
  scade timestamptz not null,
  usato_il timestamptz,
  creato timestamptz not null default now()
);

create table public.limiti (
  id uuid primary key default gen_random_uuid(),
  utente uuid not null default auth.uid() references auth.users (id) on delete cascade,
  periodo public.periodo_limite not null default 'mese',
  piattaforma public.piattaforma,
  importo_eur numeric(12, 2) not null check (importo_eur >= 0 and importo_eur <= 1000000),
  canale public.canale_avviso not null default 'email',
  attivo boolean not null default true,
  ultimo_avviso timestamptz,
  creato timestamptz not null default now()
);
create index limiti_utente_idx on public.limiti (utente);

create table public.abbonamenti (
  utente uuid primary key references auth.users (id) on delete cascade,
  stato text,
  intervallo text check (intervallo in ('mese', 'anno')),
  scadenza timestamptz,
  prova_fino timestamptz,
  prova_usata boolean not null default false,
  stripe_customer text unique,
  stripe_subscription text unique,
  aggiornato timestamptz not null default now()
);

create table public.preferenze (
  utente uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  lingua text not null default 'it' check (lingua in ('it', 'en')),
  consenso_email boolean not null default false,
  consenso_push boolean not null default false,
  aggiornato timestamptz not null default now()
);

create table public.iscrizioni_push (
  id uuid primary key default gen_random_uuid(),
  utente uuid not null default auth.uid() references auth.users (id) on delete cascade,
  endpoint text not null unique check (endpoint ~ '^https://'),
  p256dh text not null,
  auth text not null,
  creato timestamptz not null default now()
);

create table public.carte_seguite (
  utente uuid not null default auth.uid() references auth.users (id) on delete cascade,
  carta_id bigint not null references public.carte (id) on delete cascade,
  creato timestamptz not null default now(),
  primary key (utente, carta_id)
);

create table public.pack_seguiti (
  utente uuid not null default auth.uid() references auth.users (id) on delete cascade,
  piattaforma public.piattaforma not null,
  pack_slug text not null,
  creato timestamptz not null default now(),
  primary key (utente, piattaforma, pack_slug)
);

-- ───────────────────────── Funzionamento interno ─────────────────────────
create table public.stato_indicizzatore (
  chain public.chain not null,
  indirizzo text not null,
  ultimo_cursore text,
  storico_completo boolean not null default false,
  ultima_lettura timestamptz,
  prossima_lettura timestamptz not null default now(),
  errori_consecutivi integer not null default 0,
  ultimo_errore text,
  primary key (chain, indirizzo)
);

create table public.controlli_totali (
  giorno date not null,
  piattaforma public.piattaforma not null,
  totale_indice_micro bigint not null,
  totale_defillama_usd numeric(16, 2),
  scarto_quota numeric(8, 4),
  allarme boolean not null default false,
  primary key (giorno, piattaforma)
);

create table public.limiti_richieste (
  chiave text not null,
  finestra timestamptz not null,
  conteggio integer not null default 0,
  primary key (chiave, finestra)
);
comment on table public.limiti_richieste is 'Contatori per limitare le richieste anonime (anteprima). La chiave è un hash, mai un IP in chiaro.';
