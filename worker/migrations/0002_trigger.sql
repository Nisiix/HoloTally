-- HoloTally · trigger su D1 (porta dei trigger Postgres)
-- SQLite non permette di modificare NEW in un trigger BEFORE: i controlli restano BEFORE e
-- sollevano RAISE(ABORT, '<codice>') con gli stessi codici di oggi; le normalizzazioni
-- diventano trigger AFTER che correggono la riga appena scritta.
-- Con recursive_triggers spento (predefinito anche su D1) un trigger non riattiva sé stesso.

-- ───────────────────────── Wallet ─────────────────────────
-- Limite dei wallet del piano: 2 nel Free, 20 nel Pro (REGOLE_PIANO in packages/core).
-- Lo stesso indirizzo già presente non conta: l'inserimento fallisce poi sul vincolo unique.
-- La normalizzazione (spazi, EVM in minuscolo) la fa il livello dati prima di scrivere;
-- il CHECK della tabella rifiuta le forme non canoniche.
create trigger wallet_utente_limite
before insert on wallet_utente
begin
  select raise(abort, 'limite_wallet')
  where (
    select count(*) from wallet_utente w
    where w.utente = new.utente and not (w.famiglia = new.famiglia and w.indirizzo = new.indirizzo)
  ) >= (
    case coalesce((select p.piano from piano_utenti p where p.user_id = new.utente), 'free')
      when 'pro' then 20 else 2
    end
  );
end;

-- Un wallet appena collegato entra nella coda dell'indicizzatore. EVM = Polygon e Base.
-- Se l'indirizzo è già in coda, la prossima lettura si anticipa ad adesso (mai posticipata).
create trigger wallet_utente_accoda_solana
after insert on wallet_utente
when new.famiglia = 'solana'
begin
  insert into stato_indicizzatore (chain, indirizzo) values ('solana', new.indirizzo)
  on conflict (chain, indirizzo) do update
    set prossima_lettura = min(stato_indicizzatore.prossima_lettura, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));
end;

create trigger wallet_utente_accoda_evm
after insert on wallet_utente
when new.famiglia = 'evm'
begin
  insert into stato_indicizzatore (chain, indirizzo) values ('polygon', new.indirizzo), ('base', new.indirizzo)
  on conflict (chain, indirizzo) do update
    set prossima_lettura = min(stato_indicizzatore.prossima_lettura, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));
end;

-- ───────────────────────── Limiti ─────────────────────────
-- Free: un solo limite, mensile e complessivo. Pro: fino a 50, con periodo e piattaforma.
create trigger limiti_controlla_inserimento
before insert on limiti
begin
  select raise(abort, 'limite_solo_pro')
  where coalesce((select p.piano from piano_utenti p where p.user_id = new.utente), 'free') = 'free'
    and (new.periodo <> 'mese' or new.piattaforma is not null);
  select raise(abort, 'numero_limiti')
  where (select count(*) from limiti l where l.utente = new.utente) >= (
    case coalesce((select p.piano from piano_utenti p where p.user_id = new.utente), 'free')
      when 'pro' then 50 else 1
    end
  );
end;

-- Solo le colonne che l'utente può modificare (in Postgres: grant update per colonna).
-- La scrittura di ultimo_avviso da parte degli avvisi non passa da questo controllo.
create trigger limiti_controlla_modifica
before update of periodo, piattaforma, importo_eur, canale, attivo on limiti
begin
  select raise(abort, 'limite_solo_pro')
  where coalesce((select p.piano from piano_utenti p where p.user_id = new.utente), 'free') = 'free'
    and (new.periodo <> 'mese' or new.piattaforma is not null);
end;

-- Se cambia l'importo o il periodo, l'avviso può ripartire.
create trigger limiti_azzera_avviso
after update of importo_eur, periodo on limiti
when new.importo_eur <> old.importo_eur or new.periodo <> old.periodo
begin
  update limiti set ultimo_avviso = null where id = new.id;
end;

-- ───────────────────────── Proprietario delle carte ─────────────────────────
-- Il proprietario attuale di una carta è il destinatario del passaggio più recente
-- (per data, poi indice dell'evento). Gli EVM restano in minuscolo, come in wallet_utente.
create trigger passaggi_carta_proprietario_inserimento
after insert on passaggi_carta
when new.a is not null
begin
  update carte
     set proprietario = case when new.chain = 'solana' then new.a else lower(new.a) end,
         aggiornato = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
   where id = new.carta_id
     and not exists (
       select 1 from passaggi_carta p
        where p.carta_id = new.carta_id and p.id <> new.id
          and (p.data, p.indice_evento) > (new.data, new.indice_evento)
     );
end;

create trigger passaggi_carta_proprietario_modifica
after update on passaggi_carta
when new.a is not null
begin
  update carte
     set proprietario = case when new.chain = 'solana' then new.a else lower(new.a) end,
         aggiornato = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
   where id = new.carta_id
     and not exists (
       select 1 from passaggi_carta p
        where p.carta_id = new.carta_id and p.id <> new.id
          and (p.data, p.indice_evento) > (new.data, new.indice_evento)
     );
end;

-- Il proprietario EVM scritto direttamente sulla carta si salva in minuscolo.
create trigger carte_normalizza_proprietario_inserimento
after insert on carte
when new.chain <> 'solana' and new.proprietario is not null and new.proprietario <> lower(new.proprietario)
begin
  update carte set proprietario = lower(new.proprietario) where id = new.id;
end;

create trigger carte_normalizza_proprietario_modifica
after update of proprietario on carte
when new.chain <> 'solana' and new.proprietario is not null and new.proprietario <> lower(new.proprietario)
begin
  update carte set proprietario = lower(new.proprietario) where id = new.id;
end;
