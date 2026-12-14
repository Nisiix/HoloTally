-- HoloTally · funzioni, trigger, sicurezza a livello di riga e permessi

-- ───────────────────────── Piano dell'utente ─────────────────────────
create or replace function public.pro_attivo()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce((select (valore)::text::boolean from public.impostazioni where chiave = 'pro_attivo'), false);
$$;

-- Stessa regola di pianoEffettivo() in packages/core/src/piani.ts. Solo per uso interno.
create or replace function public.piano_di(p_utente uuid)
returns text
language sql stable security definer set search_path = ''
as $$
  select case
    when not public.pro_attivo() then 'free'
    when exists (
      select 1 from public.abbonamenti a
      where a.utente = p_utente
        and (
          (a.prova_fino is not null and a.prova_fino > now())
          or (a.stato in ('active', 'trialing') and (a.scadenza is null or a.scadenza > now()))
        )
    ) then 'pro'
    else 'free'
  end;
$$;

-- Piano dell'utente collegato: l'unica versione esposta ai client.
create or replace function public.piano_utente()
returns text
language sql stable security definer set search_path = ''
as $$
  select public.piano_di(auth.uid());
$$;

-- ───────────────────────── Wallet ─────────────────────────
create or replace function public.prepara_wallet()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  massimo integer;
  presenti integer;
begin
  new.indirizzo := btrim(new.indirizzo);
  if new.famiglia = 'evm' then
    new.indirizzo := lower(new.indirizzo);
  end if;
  massimo := case public.piano_di(new.utente) when 'pro' then 20 else 2 end;
  select count(*) into presenti from public.wallet_utente
    where utente = new.utente and not (famiglia = new.famiglia and indirizzo = new.indirizzo);
  if presenti >= massimo then
    raise exception 'limite_wallet' using errcode = 'P0001', hint = massimo::text;
  end if;
  return new;
end;
$$;

create trigger wallet_utente_prepara
  before insert on public.wallet_utente
  for each row execute function public.prepara_wallet();

-- Un wallet appena collegato entra nella coda dell'indicizzatore. EVM = Polygon e Base.
create or replace function public.accoda_wallet()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.famiglia = 'solana' then
    insert into public.stato_indicizzatore (chain, indirizzo) values ('solana', new.indirizzo)
      on conflict (chain, indirizzo) do update set prossima_lettura = least(public.stato_indicizzatore.prossima_lettura, now());
  else
    insert into public.stato_indicizzatore (chain, indirizzo) values ('polygon', new.indirizzo), ('base', new.indirizzo)
      on conflict (chain, indirizzo) do update set prossima_lettura = least(public.stato_indicizzatore.prossima_lettura, now());
  end if;
  return new;
end;
$$;

create trigger wallet_utente_accoda
  after insert on public.wallet_utente
  for each row execute function public.accoda_wallet();

-- ───────────────────────── Limiti ─────────────────────────
create or replace function public.controlla_limite()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  piano text := public.piano_di(new.utente);
  massimo integer := case piano when 'pro' then 50 else 1 end;
  presenti integer;
begin
  if piano = 'free' and (new.periodo <> 'mese' or new.piattaforma is not null) then
    raise exception 'limite_solo_pro' using errcode = 'P0001';
  end if;
  if tg_op = 'INSERT' then
    select count(*) into presenti from public.limiti where utente = new.utente;
    if presenti >= massimo then
      raise exception 'numero_limiti' using errcode = 'P0001';
    end if;
  end if;
  -- Se cambia l'importo o il periodo, l'avviso può ripartire.
  if tg_op = 'UPDATE' and (new.importo_eur <> old.importo_eur or new.periodo <> old.periodo) then
    new.ultimo_avviso := null;
  end if;
  return new;
end;
$$;

create trigger limiti_controlla
  before insert or update on public.limiti
  for each row execute function public.controlla_limite();

-- ───────────────────────── Prova gratuita ─────────────────────────
create or replace function public.avvia_prova()
returns timestamptz
language plpgsql security definer set search_path = ''
as $$
declare
  fine timestamptz := now() + interval '14 days';
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'non_autenticato' using errcode = 'P0001';
  end if;
  if not public.pro_attivo() then
    raise exception 'pro_non_attivo' using errcode = 'P0001';
  end if;
  insert into public.abbonamenti (utente, prova_fino, prova_usata) values (uid, fine, true)
  on conflict (utente) do update set prova_fino = excluded.prova_fino, prova_usata = true, aggiornato = now()
    where not public.abbonamenti.prova_usata;
  if not found then
    raise exception 'prova_gia_usata' using errcode = 'P0001';
  end if;
  return fine;
end;
$$;

-- ───────────────────────── Esportazione dei dati (GDPR) ─────────────────────────
create or replace function public.esporta_dati()
returns jsonb
language sql stable security invoker set search_path = ''
as $$
  select jsonb_build_object(
    'esportato_il', now(),
    'wallet', coalesce((select jsonb_agg(to_jsonb(w) - 'utente') from public.wallet_utente w), '[]'::jsonb),
    'limiti', coalesce((select jsonb_agg(to_jsonb(l) - 'utente') from public.limiti l), '[]'::jsonb),
    'preferenze', (select to_jsonb(p) - 'utente' from public.preferenze p),
    'abbonamento', (select to_jsonb(a) - 'utente' - 'stripe_customer' - 'stripe_subscription' from public.abbonamenti a),
    'iscrizioni_push', coalesce((select jsonb_agg(jsonb_build_object('creato', i.creato)) from public.iscrizioni_push i), '[]'::jsonb),
    'carte_seguite', coalesce((select jsonb_agg(c.carta_id) from public.carte_seguite c), '[]'::jsonb),
    'pack_seguiti', coalesce((select jsonb_agg(to_jsonb(p) - 'utente') from public.pack_seguiti p), '[]'::jsonb),
    'movimenti', coalesce((select jsonb_agg(to_jsonb(m) order by m.data) from public.movimenti m), '[]'::jsonb)
  );
$$;

-- ───────────────────────── Limitazione delle richieste anonime ─────────────────────────
create or replace function public.consuma_richiesta(p_chiave text, p_massimo integer, p_finestra_secondi integer)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  inizio timestamptz := to_timestamp(floor(extract(epoch from now()) / p_finestra_secondi) * p_finestra_secondi);
  totale integer;
begin
  insert into public.limiti_richieste (chiave, finestra, conteggio) values (p_chiave, inizio, 1)
  on conflict (chiave, finestra) do update set conteggio = public.limiti_richieste.conteggio + 1
  returning conteggio into totale;
  delete from public.limiti_richieste where finestra < now() - interval '1 day';
  return totale <= p_massimo;
end;
$$;

-- ───────────────────────── Sicurezza a livello di riga ─────────────────────────
alter table public.impostazioni enable row level security;
alter table public.indirizzi_piattaforma enable row level security;
alter table public.carte enable row level security;
alter table public.passaggi_carta enable row level security;
alter table public.movimenti enable row level security;
alter table public.cambi_eur enable row level security;
alter table public.regole_pack enable row level security;
alter table public.sorgenti_regole enable row level security;
alter table public.tariffe_ritiro enable row level security;
alter table public.wallet_utente enable row level security;
alter table public.nonce_firma enable row level security;
alter table public.limiti enable row level security;
alter table public.abbonamenti enable row level security;
alter table public.preferenze enable row level security;
alter table public.iscrizioni_push enable row level security;
alter table public.carte_seguite enable row level security;
alter table public.pack_seguiti enable row level security;
alter table public.stato_indicizzatore enable row level security;
alter table public.controlli_totali enable row level security;
alter table public.limiti_richieste enable row level security;

-- Dati pubblici in sola lettura per tutti.
create policy lettura_pubblica on public.impostazioni for select to anon, authenticated using (true);
create policy lettura_pubblica on public.indirizzi_piattaforma for select to anon, authenticated using (true);
create policy lettura_pubblica on public.carte for select to anon, authenticated using (true);
create policy lettura_pubblica on public.passaggi_carta for select to anon, authenticated using (true);
create policy lettura_pubblica on public.cambi_eur for select to anon, authenticated using (true);
create policy lettura_pubblica on public.regole_pack for select to anon, authenticated using (true);
create policy lettura_pubblica on public.tariffe_ritiro for select to anon, authenticated using (true);

-- Movimenti: solo quelli dei propri wallet; nel Free gli ultimi 12 mesi.
create policy movimenti_propri on public.movimenti for select to authenticated using (
  exists (select 1 from public.wallet_utente w where w.utente = (select auth.uid()) and w.indirizzo = movimenti.wallet)
  and (data >= now() - interval '12 months' or (select public.piano_utente()) = 'pro')
);

-- Wallet: l'utente vede e cancella i propri; aggiunge solo in sola lettura (i verificati passano dalla firma).
create policy wallet_lettura on public.wallet_utente for select to authenticated using (utente = (select auth.uid()));
create policy wallet_inserimento on public.wallet_utente for insert to authenticated
  with check (utente = (select auth.uid()) and stato = 'sola_lettura');
create policy wallet_modifica on public.wallet_utente for update to authenticated
  using (utente = (select auth.uid())) with check (utente = (select auth.uid()));
create policy wallet_cancellazione on public.wallet_utente for delete to authenticated using (utente = (select auth.uid()));

create policy limiti_propri on public.limiti for all to authenticated
  using (utente = (select auth.uid())) with check (utente = (select auth.uid()));
create policy abbonamento_proprio on public.abbonamenti for select to authenticated using (utente = (select auth.uid()));
create policy preferenze_proprie on public.preferenze for all to authenticated
  using (utente = (select auth.uid())) with check (utente = (select auth.uid()));
create policy push_proprie on public.iscrizioni_push for all to authenticated
  using (utente = (select auth.uid())) with check (utente = (select auth.uid()));
create policy carte_seguite_proprie on public.carte_seguite for all to authenticated
  using (utente = (select auth.uid()))
  with check (utente = (select auth.uid()) and (select public.piano_utente()) = 'pro');
create policy pack_seguiti_propri on public.pack_seguiti for all to authenticated
  using (utente = (select auth.uid()))
  with check (utente = (select auth.uid()) and (select public.piano_utente()) = 'pro');
-- nonce_firma, stato_indicizzatore, controlli_totali, sorgenti_regole, limiti_richieste: nessuna policy,
-- quindi accessibili solo con la chiave service role (Edge Functions e indicizzatore).

-- ───────────────────────── Permessi (difesa in profondità oltre alla RLS) ─────────────────────────
revoke all on all tables in schema public from anon, authenticated;
grant select on public.impostazioni, public.indirizzi_piattaforma, public.carte, public.passaggi_carta,
  public.cambi_eur, public.regole_pack, public.tariffe_ritiro to anon, authenticated;
grant select on public.movimenti, public.abbonamenti to authenticated;
grant select, insert, delete on public.wallet_utente to authenticated;
grant update (etichetta) on public.wallet_utente to authenticated;
grant select, insert, update, delete on public.limiti, public.preferenze, public.iscrizioni_push,
  public.carte_seguite, public.pack_seguiti to authenticated;
-- I limiti: l'utente non può falsare la data dell'ultimo avviso.
revoke update on public.limiti from authenticated;
grant update (periodo, piattaforma, importo_eur, canale, attivo) on public.limiti to authenticated;

revoke execute on all functions in schema public from public, anon;
grant execute on function public.piano_utente(), public.pro_attivo() to authenticated;
grant execute on function public.avvia_prova(), public.esporta_dati() to authenticated;
revoke execute on function public.consuma_richiesta(text, integer, integer) from authenticated;
