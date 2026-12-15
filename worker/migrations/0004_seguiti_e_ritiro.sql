-- HoloTally · funzioni Pro: carte e pack seguiti con avvisi, differenza di prezzo tra piattaforme,
-- carte salvate per il calcolatore del costo di ritiro.
-- I numeri massimi sono quelli di REGOLE_PIANO.pro in packages/core/src/piani.ts (test in worker/test/schema.test.ts).
-- Il controllo del piano (solo Pro aggiunge) lo fa il livello dati con l'errore `limite_solo_pro`, come per i
-- seguiti già esistenti; i trigger contano le righe, così due richieste simultanee non superano il massimo.

-- ───────────────────────── Carte seguite ─────────────────────────
-- Ultimo passaggio di mano già notificato (id di passaggi_carta; 0 = nessuno). Alla scelta di seguire una
-- carta vale l'ultimo passaggio esistente: si avvisano solo i passaggi successivi.
alter table carte_seguite add column ultimo_passaggio_visto integer not null default 0 check (ultimo_passaggio_visto >= 0);
-- Soglia dell'avviso sulla differenza di prezzo tra piattaforme, in punti percentuali; null = avviso spento.
alter table carte_seguite add column soglia_differenza_pct integer check (soglia_differenza_pct between 5 and 200);
-- 1 = differenza sopra la soglia già notificata: un nuovo avviso parte solo dopo che è tornata sotto.
alter table carte_seguite add column differenza_avvisata integer not null default 0 check (differenza_avvisata in (0, 1));

create trigger carte_seguite_limite
before insert on carte_seguite
begin
  select raise(abort, 'numero_massimo')
  where (select count(*) from carte_seguite s where s.utente = new.utente and s.carta_id <> new.carta_id) >= 100;
end;

-- Se cambia la soglia l'avviso può ripartire (come ultimo_avviso dei limiti).
create trigger carte_seguite_azzera_differenza
after update of soglia_differenza_pct on carte_seguite
when new.soglia_differenza_pct is not old.soglia_differenza_pct
begin
  update carte_seguite set differenza_avvisata = 0 where utente = new.utente and carta_id = new.carta_id;
end;

-- ───────────────────────── Pack seguiti ─────────────────────────
-- Versione delle regole (id di regole_pack) già vista dall'utente: alla scelta di seguire il pack, quella attuale.
-- Nessuna chiave esterna: le versioni non si eliminano e un id sparito vale come "versione diversa".
alter table pack_seguiti add column ultima_versione_vista integer;

create trigger pack_seguiti_limite
before insert on pack_seguiti
begin
  select raise(abort, 'numero_massimo')
  where (
    select count(*) from pack_seguiti s
    where s.utente = new.utente and not (s.piattaforma = new.piattaforma and s.pack_slug = new.pack_slug)
  ) >= 50;
end;

-- ───────────────────────── Carte salvate per il ritiro ─────────────────────────
-- Carte che l'utente tiene nel calcolatore del costo di ritiro in Italia (F4, Pro): una carta indicizzata
-- (carta_id) o una voce scritta a mano (etichetta), con il valore in euro su cui calcolare dazi e IVA.
create table carte_ritiro (
  id text primary key default (lower(
    hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2) || '-'
    || substr('89ab', 1 + (abs(random()) % 4), 1) || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6))
  )),
  utente text not null references "user" ("id") on delete cascade,
  carta_id integer references carte (id) on delete set null,
  etichetta text check (length(etichetta) between 1 and 80),
  valore_eur real not null check (valore_eur >= 0 and valore_eur <= 1000000),
  creato text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    check (creato = strftime('%Y-%m-%dT%H:%M:%fZ', creato)),
  aggiornato text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    check (aggiornato = strftime('%Y-%m-%dT%H:%M:%fZ', aggiornato))
) strict;
create index carte_ritiro_utente_idx on carte_ritiro (utente);
create index carte_ritiro_carta_idx on carte_ritiro (carta_id) where carta_id is not null;

create trigger carte_ritiro_limite
before insert on carte_ritiro
begin
  select raise(abort, 'numero_massimo')
  where (select count(*) from carte_ritiro r where r.utente = new.utente) >= 50;
end;
