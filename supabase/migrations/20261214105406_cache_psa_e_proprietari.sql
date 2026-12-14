-- HoloTally · cache delle risposte PSA, proprietario attuale delle carte, pulizia dei nonce

-- Cache della PSA Public API (piano gratuito: 100 chiamate al giorno). Solo service role.
create table public.cache_psa (
  numero text primary key check (numero ~ '^\d{5,12}$'),
  certificato jsonb, -- null = certificato non trovato
  letto_il timestamptz not null default now()
);
alter table public.cache_psa enable row level security;
revoke all on public.cache_psa from anon, authenticated;

-- Il proprietario attuale di una carta è il destinatario del passaggio più recente.
-- Gli indirizzi EVM restano in minuscolo, come in wallet_utente, così il portfolio li ritrova.
create or replace function public.aggiorna_proprietario_carta()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.a is null then
    return new;
  end if;
  update public.carte c
     set proprietario = case when new.chain = 'solana' then new.a else lower(new.a) end,
         aggiornato = now()
   where c.id = new.carta_id
     and not exists (
       select 1 from public.passaggi_carta p
        where p.carta_id = new.carta_id and p.id <> new.id
          and (p.data, p.indice_evento) > (new.data, new.indice_evento)
     );
  return new;
end;
$$;

create trigger passaggi_carta_proprietario
  after insert or update on public.passaggi_carta
  for each row execute function public.aggiorna_proprietario_carta();

create or replace function public.normalizza_proprietario_carta()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.chain <> 'solana' and new.proprietario is not null then
    new.proprietario := lower(new.proprietario);
  end if;
  return new;
end;
$$;

create trigger carte_normalizza_proprietario
  before insert or update of proprietario on public.carte
  for each row execute function public.normalizza_proprietario_carta();

-- Pulizia dei nonce scaduti da più di un giorno (chiamata dall'indicizzatore o da pg_cron).
create or replace function public.pulisci_nonce()
returns integer
language sql security definer set search_path = ''
as $$
  with eliminati as (
    delete from public.nonce_firma where scade < now() - interval '1 day' returning 1
  )
  select count(*)::integer from eliminati;
$$;
revoke execute on function public.pulisci_nonce() from public, anon, authenticated;
revoke execute on function public.aggiorna_proprietario_carta(), public.normalizza_proprietario_carta() from public, anon, authenticated;
