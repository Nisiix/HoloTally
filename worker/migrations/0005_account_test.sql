-- HoloTally · account di test del manutentore con l'interruttore "Pro di prova".
-- Un account diventa di test solo con un inserimento diretto nel database da parte del manutentore
-- (docs/CONFIGURAZIONE.md, «Account di test»): nessuna API lo permette e nessun elenco sta nel codice.
-- L'utente di un account di test accende e spegne il proprio `pro_forzato` dalle Impostazioni
-- (PUT /api/dati/account-test); vale solo per quell'account, mentre `impostazioni.pro_attivo` resta
-- com'è per tutti gli altri.

create table account_test (
  utente text primary key references "user" ("id") on delete cascade,
  pro_forzato integer not null default 0 check (pro_forzato in (0, 1)),
  aggiornato text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    check (aggiornato = strftime('%Y-%m-%dT%H:%M:%fZ', aggiornato))
) strict;

-- ───────────────────────── Piano degli utenti ─────────────────────────
-- Stessa regola di pianoEffettivo() in packages/core/src/piani.ts:
-- Free finché il Pro non è attivo; poi Pro con una prova in corso o un abbonamento active/trialing
-- non scaduto. In più, Pro per un account di test con `pro_forzato = 1`, qualunque sia `pro_attivo`.
-- La usano i trigger (0002_trigger.sql) e il livello dati (worker/src/dati).
-- SQLite non lega i trigger alla vista: la leggono per nome a ogni esecuzione, quindi eliminarla e
-- ricrearla con lo stesso nome non richiede di ricreare i trigger (provato in worker/test/schema.test.ts).
drop view piano_utenti;
create view piano_utenti as
select
  u."id" as user_id,
  case
    when exists (select 1 from account_test t where t.utente = u."id" and t.pro_forzato = 1)
    then 'pro'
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
