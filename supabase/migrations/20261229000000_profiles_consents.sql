-- Historia 1.6: perfil del Lector y consentimiento de tratamiento de datos (Ley 1581).
-- Solo la Edge Function accept-consent (clave secret, rol service_role) los escribe, a través de
-- accept_consent(), que crea el consentimiento y el perfil en una sola transacción (AD-11).
-- Clientes: `consents` sin ningún acceso; `profiles` legible solo por su dueño (AD-5).

-- Cursor de bajada del sync (AD-3): una secuencia global y un trigger genérico que la asigna en
-- cada insert o update. Lo reutilizan todas las tablas del Lector. `security definer` para que
-- funcione con cualquier rol que escriba la fila (también sync_push, que es `security invoker`)
-- sin dar a los clientes acceso a la secuencia.
create sequence public.server_seq as bigint;

create function public.assign_server_seq()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.server_seq := nextval('public.server_seq');
  return new;
end;
$$;

comment on function public.assign_server_seq() is
  'Trigger genérico: asigna server_seq (cursor de bajada del sync) en cada insert o update.';

revoke all on sequence public.server_seq from public, anon, authenticated;
revoke all on function public.assign_server_seq() from public, anon, authenticated;

-- Perfil del Lector. Columnas comunes de las tablas del Lector; id = auth.uid() (AD-4).
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  country text not null check (country ~ '^[A-Z]{2}$'),
  created_at timestamptz not null default now(),
  client_updated_at timestamptz not null default now(),
  field_clock jsonb not null default '{}'::jsonb,
  server_seq bigint not null default 0,
  deleted_at timestamptz
);

comment on table public.profiles is
  'Perfil del Lector (país). Lo crea accept_consent; el cliente solo lee el suyo.';

create index profiles_server_seq_idx on public.profiles (server_seq);

create trigger profiles_assign_server_seq
before insert or update on public.profiles
for each row execute function public.assign_server_seq();

alter table public.profiles enable row level security;
revoke all on table public.profiles from anon, authenticated;
grant select on table public.profiles to authenticated;

create policy profiles_select_own on public.profiles
for select to authenticated
using (id = (select auth.uid()));

-- Consentimiento: una fila por aceptación (fecha, versión de la política y país elegido).
create table public.consents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  policy_version text not null check (char_length(policy_version) between 1 and 64),
  country text not null check (country ~ '^[A-Z]{2}$'),
  accepted_at timestamptz not null default now()
);

comment on table public.consents is
  'Aceptaciones de la política de tratamiento de datos. Sin acceso de clientes; solo Edge Functions.';

create index consents_user_id_idx on public.consents (user_id);

-- RLS activa y sin políticas: ningún cliente ve ni escribe filas.
alter table public.consents enable row level security;
revoke all on table public.consents from anon, authenticated;

-- Registra la aceptación y crea el perfil, en la misma transacción. Idempotente para el perfil:
-- un reintento agrega otra fila de consents pero nunca un segundo perfil ni cambia el país. El
-- consentimiento guarda el país efectivo del perfil (el primero), no el de un reintento distinto,
-- para que el registro legal coincida con lo que la app aplica.
create function public.accept_consent(p_user_id uuid, p_country text, p_policy_version text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  accepted timestamptz := now();
  effective_country text;
begin
  insert into public.profiles (id, country, created_at, client_updated_at, field_clock)
  values (
    p_user_id,
    p_country,
    accepted,
    accepted,
    jsonb_build_object('country', to_char(accepted at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
  )
  on conflict (id) do nothing;

  select country into strict effective_country from public.profiles where id = p_user_id;

  insert into public.consents (user_id, policy_version, country, accepted_at)
  values (p_user_id, p_policy_version, effective_country, accepted);
end;
$$;

comment on function public.accept_consent(uuid, text, text) is
  'Crea consents y profiles en una transacción. Solo la llama la Edge Function accept-consent.';

revoke all on function public.accept_consent(uuid, text, text) from public, anon, authenticated;
grant execute on function public.accept_consent(uuid, text, text) to service_role;
