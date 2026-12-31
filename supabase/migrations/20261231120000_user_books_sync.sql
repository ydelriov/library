-- Historia 2.4: la Biblioteca del Lector en el servidor y la subida de cambios (AD-2, AD-3, AD-5).
--   user_books  una fila por Lector y Libro (id = UUID v5 de user_id + book_id, src/domain/ids.ts),
--               con las columnas comunes de las tablas del Lector. El Lector lee solo las suyas y
--               nunca escribe directo: solo por sync_push().
--   app_config  una sola fila con min_supported_version; solo lectura para clientes.
--   sync_push   RPC idempotente que aplica las entradas del outbox del teléfono (en orden de seq)
--               con LWW por columna (field_clock) y devuelve el resultado de cada entrada.
--   books       los Lectores también leen los Libros referenciados por sus user_books (regla
--               deferida de la Historia 2.2).
-- La base local equivalente (SQLite) ya tiene user_books desde la Historia 2.3
-- (src/data/db/migrations/0002-library.ts): esta migración no la cambia.

-- UUID v5 para comprobar el id de cada fila nueva (Supabase la trae en el esquema extensions).
create extension if not exists "uuid-ossp" with schema extensions;

create table public.user_books (
  id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  book_id uuid not null references public.books (id),
  -- Estado solo como código (AD-7); las etiquetas viven en i18n.
  status text not null check (status in ('want', 'own', 'reading', 'read', 'abandoned')),
  created_at timestamptz not null default now(),
  client_updated_at timestamptz not null default now(),
  -- Columna → reloj del teléfono (ISO 8601 UTC) del último valor aplicado de esa columna (AD-3).
  field_clock jsonb not null default '{}'::jsonb,
  server_seq bigint not null default 0,
  deleted_at timestamptz,
  unique (user_id, book_id)
);

comment on table public.user_books is
  'Biblioteca del Lector (un Libro por fila, con su Estado). El cliente lee las suyas; escribe solo por sync_push.';

create index user_books_server_seq_idx on public.user_books (server_seq);
create index user_books_book_id_idx on public.user_books (book_id);

create trigger user_books_assign_server_seq
before insert or update on public.user_books
for each row execute function public.assign_server_seq();

alter table public.user_books enable row level security;
revoke all on table public.user_books from anon, authenticated;
grant select on table public.user_books to authenticated;

create policy user_books_select_own on public.user_books
for select to authenticated
using (user_id = (select auth.uid()));

-- Los Libros que el Lector tiene en su Biblioteca (aunque dejen de estar aprobados), mientras no
-- estén borrados. Se suma (OR) a books_select_approved_or_own.
create policy books_select_in_own_library on public.books
for select to authenticated
using (
  deleted_at is null
  and exists (
    select 1 from public.user_books ub
    where ub.book_id = books.id and ub.user_id = (select auth.uid())
  )
);

-- Configuración global de la app: una sola fila (id = 1). min_supported_version es la versión del
-- protocolo de sincronización (schema_version, src/data/sync/schema-version.ts) más vieja que el
-- servidor acepta; una app con una versión menor muestra la pantalla de actualización obligatoria.
create table public.app_config (
  id smallint primary key default 1 check (id = 1),
  min_supported_version integer not null default 1 check (min_supported_version >= 1),
  updated_at timestamptz not null default now()
);

comment on table public.app_config is
  'Configuración global (una fila). min_supported_version: schema_version mínima aceptada por sync_push. Solo lectura para clientes.';

insert into public.app_config (id, min_supported_version) values (1, 1);

alter table public.app_config enable row level security;
revoke all on table public.app_config from anon, authenticated;
grant select on table public.app_config to authenticated;

create policy app_config_select_all on public.app_config
for select to authenticated
using (true);

-- Un instante como lo escribe el teléfono (ISO 8601 UTC con milisegundos).
create function public.sync_clock_text(p_value timestamptz)
returns text
language sql
immutable
set search_path = ''
as $$
  select to_char(p_value at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
$$;

revoke all on function public.sync_clock_text(timestamptz) from public, anon, authenticated;

-- El reloj de una columna que manda el teléfono, a milisegundos y nunca más de 5 minutos en el
-- futuro: un teléfono con la hora adelantada no puede ganar para siempre a los demás.
create function public.sync_clock(p_value text)
returns timestamptz
language sql
stable
set search_path = ''
as $$
  select date_trunc('milliseconds', least(p_value::timestamptz, now() + interval '5 minutes'))
$$;

revoke all on function public.sync_clock(text) from public, anon, authenticated;

-- Aplica una entrada del outbox a user_books para p_user_id (siempre auth.uid(): lo pasa
-- sync_push): cada columna solo si su reloj es más nuevo que el guardado. Un error permanente se
-- lanza con SQLSTATE SY000 y el código estable como mensaje:
--   unknown_table, invalid_entry, unknown_column, row_not_found, book_not_found, forbidden (fila
--   de otro Lector, o una fila nueva cuyo id no es el UUID v5 de user_id + book_id).
-- Forma de la entrada: {seq, table, row_id, op, columns: {col: valor}, field_clock: {col: iso}}.
create function public.sync_apply_user_book(p_user_id uuid, p_entry jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  writable constant text[] := array['user_id', 'book_id', 'status', 'created_at', 'deleted_at'];
  v_op text := p_entry ->> 'op';
  v_columns jsonb := p_entry -> 'columns';
  v_clock jsonb := p_entry -> 'field_clock';
  v_id uuid;
  v_name text;
  v_incoming timestamptz;
  v_stored timestamptz;
  v_clocks jsonb := '{}'::jsonb;
  v_newest timestamptz;
  v_existing public.user_books;
  v_status text;
  v_deleted_at timestamptz;
  v_field_clock jsonb;
  v_changed boolean := false;
begin
  if p_entry ->> 'table' is distinct from 'user_books' then
    raise exception 'unknown_table' using errcode = 'SY000';
  end if;
  if v_op is null or v_op not in ('upsert', 'delete', 'restore')
     or jsonb_typeof(v_columns) is distinct from 'object'
     or jsonb_typeof(v_clock) is distinct from 'object'
     or v_columns = '{}'::jsonb
     or (p_entry ->> 'row_id') !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then
    raise exception 'invalid_entry' using errcode = 'SY000';
  end if;
  v_id := (p_entry ->> 'row_id')::uuid;

  -- Every column must be writable and carry its clock.
  for v_name in select jsonb_object_keys(v_columns) loop
    if not (v_name = any (writable)) then
      raise exception 'unknown_column' using errcode = 'SY000';
    end if;
    if jsonb_typeof(v_clock -> v_name) is distinct from 'string' then
      raise exception 'invalid_entry' using errcode = 'SY000';
    end if;
    begin
      v_incoming := public.sync_clock(v_clock ->> v_name);
    exception when others then
      raise exception 'invalid_entry' using errcode = 'SY000';
    end;
    v_clocks := v_clocks || jsonb_build_object(v_name, public.sync_clock_text(v_incoming));
  end loop;

  -- Only a delete sets deleted_at and only a restore clears it (AD-3: the soft delete is sticky).
  if (v_op = 'upsert' and v_columns ? 'deleted_at')
     or (v_op = 'delete' and jsonb_typeof(v_columns -> 'deleted_at') is distinct from 'string')
     or (v_op = 'restore' and jsonb_typeof(v_columns -> 'deleted_at') is distinct from 'null') then
    raise exception 'invalid_entry' using errcode = 'SY000';
  end if;

  select * into v_existing from public.user_books where id = v_id for update;

  if not found then
    -- A new row needs its Libro and its Estado.
    if v_op = 'delete' or not (v_columns ? 'book_id') or not (v_columns ? 'status') then
      raise exception 'row_not_found' using errcode = 'SY000';
    end if;
    if (v_columns ->> 'book_id') !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then
      raise exception 'invalid_entry' using errcode = 'SY000';
    end if;
    -- Only a Libro the Reader may read (approved or their own, not deleted): never someone
    -- else's pending Libro, which the new books policy would otherwise reveal.
    if not exists (
      select 1 from public.books b
      where b.id = (v_columns ->> 'book_id')::uuid
        and b.deleted_at is null
        and (b.moderation_status = 'approved' or b.created_by = p_user_id)
    ) then
      raise exception 'book_not_found' using errcode = 'SY000';
    end if;
    -- The id is the one every phone computes (src/domain/ids.ts userBookId, USER_BOOK_NAMESPACE):
    -- one row per Reader and Libro, never an id chosen to collide with someone else's.
    if v_id <> extensions.uuid_generate_v5(
      '5951e64e-367e-40eb-ac52-dedc480f62be'::uuid,
      p_user_id::text || ':' || lower(v_columns ->> 'book_id')
    ) then
      raise exception 'forbidden' using errcode = 'SY000';
    end if;
    select max(value::timestamptz) into v_newest from jsonb_each_text(v_clocks);
    insert into public.user_books (
      id, user_id, book_id, status, created_at, client_updated_at, field_clock, deleted_at
    )
    values (
      v_id,
      p_user_id,
      (v_columns ->> 'book_id')::uuid,
      v_columns ->> 'status',
      coalesce((v_columns ->> 'created_at')::timestamptz, now()),
      v_newest,
      -- user_id is always the Reader's: its clock is not kept.
      v_clocks - 'user_id',
      (v_columns ->> 'deleted_at')::timestamptz
    )
    on conflict (id) do nothing;
    if found then
      return;
    end if;
    -- Another call created it meanwhile: merge into it like any existing row.
    select * into strict v_existing from public.user_books where id = v_id for update;
  end if;

  if v_existing.user_id <> p_user_id then
    raise exception 'forbidden' using errcode = 'SY000';
  end if;
  if v_columns ? 'book_id' and (v_columns ->> 'book_id') is distinct from v_existing.book_id::text then
    raise exception 'invalid_entry' using errcode = 'SY000';
  end if;

  v_status := v_existing.status;
  v_deleted_at := v_existing.deleted_at;
  v_field_clock := v_existing.field_clock;
  v_newest := v_existing.client_updated_at;

  -- LWW per column: a newer clock wins; the same clock means the row already has this value
  -- (sending the same entry again changes nothing; a tie between two phones keeps the first).
  foreach v_name in array array['status', 'deleted_at'] loop
    continue when not (v_columns ? v_name);
    v_incoming := (v_clocks ->> v_name)::timestamptz;
    v_stored := (v_field_clock ->> v_name)::timestamptz;
    if v_stored is null or v_incoming > v_stored then
      if v_name = 'status' then
        v_status := v_columns ->> 'status';
      else
        v_deleted_at := (v_columns ->> 'deleted_at')::timestamptz;
      end if;
      v_field_clock := v_field_clock || jsonb_build_object(v_name, v_clocks ->> v_name);
      v_newest := greatest(v_newest, v_incoming);
      v_changed := true;
    end if;
  end loop;

  -- Nothing newer: no update at all (server_seq stays, the download sends nothing again).
  if v_changed then
    update public.user_books
    set status = v_status,
        deleted_at = v_deleted_at,
        field_clock = v_field_clock,
        client_updated_at = v_newest
    where id = v_id;
  end if;
end;
$$;

comment on function public.sync_apply_user_book(uuid, jsonb) is
  'Aplica una entrada del outbox a user_books con LWW por columna. Interna: solo la llama sync_push.';

revoke all on function public.sync_apply_user_book(uuid, jsonb) from public, anon, authenticated;

-- El resultado de una entrada ya aplicada, frente a la fila como quedó después de todo el lote:
-- 'applied' si la fila refleja alguna de sus columnas (mismo reloj y mismo valor) o si solo trae
-- columnas fijas (book_id, created_at, user_id); 'stale' si un valor más nuevo ya reemplazó todas
-- sus columnas (en este lote o antes), o si empató en el reloj con otro valor (gana el primero).
-- Medido al final, el mismo lote enviado dos veces da exactamente los mismos resultados.
create function public.sync_entry_status(p_entry jsonb)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when not exists (
      select 1 from jsonb_object_keys(p_entry -> 'columns') as c (name)
      where c.name in ('status', 'deleted_at')
    ) then 'applied'
    when exists (
      select 1
      from public.user_books ub,
           jsonb_object_keys(p_entry -> 'columns') as c (name)
      where ub.id = (p_entry ->> 'row_id')::uuid
        and c.name in ('status', 'deleted_at')
        and (
          public.sync_clock(p_entry -> 'field_clock' ->> c.name) > (ub.field_clock ->> c.name)::timestamptz
          or (
            public.sync_clock(p_entry -> 'field_clock' ->> c.name) = (ub.field_clock ->> c.name)::timestamptz
            and case c.name
              when 'status' then (p_entry -> 'columns' ->> 'status') is not distinct from ub.status
              else (p_entry -> 'columns' ->> 'deleted_at')::timestamptz is not distinct from ub.deleted_at
            end
          )
        )
    ) then 'applied'
    else 'stale'
  end
$$;

revoke all on function public.sync_entry_status(jsonb) from public, anon, authenticated;

-- La subida del teléfono (AD-2): p_entries es un lote del outbox; se aplica en orden de seq, cada
-- entrada en su propia subtransacción, así una entrada inválida no detiene las demás. Siempre con
-- user_id = auth.uid(), ignorando el que mande el cliente. Idempotente: el mismo lote dos veces
-- deja la misma fila y devuelve lo mismo.
-- Respuesta:
--   {"results": [{"seq": n, "status": "applied" | "stale"}
--               | {"seq": n, "status": "rejected", "code": "<código estable>"}]}
--   {"code": "app_outdated"}        p_schema_version < app_config.min_supported_version
--   {"code": "account_deleted"}     la cuenta del Lector ya no existe
--   {"code": "schema_unsupported"}  p_schema_version más nueva que este servidor
-- Códigos de rechazo (permanentes): unknown_table, invalid_entry, unknown_column, row_not_found,
-- book_not_found, forbidden, invalid_value.
create function public.sync_push(p_schema_version integer, p_entries jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  -- schema_version del protocolo que entiende este servidor (src/data/sync/schema-version.ts).
  server_schema_version constant integer := 1;
  max_entries constant integer := 200;
  v_user uuid := auth.uid();
  v_min integer;
  v_entry jsonb;
  v_seq jsonb;
  v_rejected jsonb := '{}'::jsonb;
  v_results jsonb := '[]'::jsonb;
begin
  if v_user is null then
    raise exception 'sync_push needs a signed-in Reader' using errcode = '42501';
  end if;
  if p_schema_version is null or p_schema_version > server_schema_version then
    return jsonb_build_object('code', 'schema_unsupported');
  end if;
  select min_supported_version into v_min from public.app_config where id = 1;
  if p_schema_version < coalesce(v_min, 1) then
    return jsonb_build_object('code', 'app_outdated');
  end if;
  if not exists (select 1 from auth.users where id = v_user) then
    return jsonb_build_object('code', 'account_deleted');
  end if;
  if jsonb_typeof(p_entries) is distinct from 'array'
     or jsonb_array_length(p_entries) > max_entries
     or exists (
       select 1 from jsonb_array_elements(p_entries) e
       where jsonb_typeof(e) <> 'object' or jsonb_typeof(e -> 'seq') is distinct from 'number'
     ) then
    raise exception 'p_entries must be an array of at most % entries with a numeric seq', max_entries
      using errcode = '22023';
  end if;

  -- Apply, in seq order; each entry in its own subtransaction (a rejected one changes nothing).
  -- The key of v_rejected is the entry's position in p_entries.
  for v_entry, v_seq in
    select e, to_jsonb(n) from jsonb_array_elements(p_entries) with ordinality as t (e, n)
    order by (e ->> 'seq')::numeric, n
  loop
    begin
      perform public.sync_apply_user_book(v_user, v_entry);
    exception
      when sqlstate 'SY000' then
        v_rejected := v_rejected || jsonb_build_object(v_seq::text, sqlerrm);
      when check_violation or not_null_violation or invalid_text_representation
        or invalid_datetime_format or datetime_field_overflow or string_data_right_truncation
        or numeric_value_out_of_range or invalid_parameter_value then
        v_rejected := v_rejected || jsonb_build_object(v_seq::text, 'invalid_value');
      when foreign_key_violation then
        v_rejected := v_rejected || jsonb_build_object(v_seq::text, 'book_not_found');
      when unique_violation then
        v_rejected := v_rejected || jsonb_build_object(v_seq::text, 'invalid_entry');
    end;
  end loop;

  -- One result per entry, in seq order, measured against the rows as the batch left them.
  select coalesce(jsonb_agg(
           case
             when v_rejected ? n::text then
               jsonb_build_object('seq', e -> 'seq', 'status', 'rejected', 'code', v_rejected ->> n::text)
             else
               jsonb_build_object('seq', e -> 'seq', 'status', public.sync_entry_status(e))
           end
           order by (e ->> 'seq')::numeric, n), '[]'::jsonb)
    into v_results
  from jsonb_array_elements(p_entries) with ordinality as t (e, n);

  return jsonb_build_object('results', v_results);
end;
$$;

comment on function public.sync_push(integer, jsonb) is
  'Subida idempotente del outbox (LWW por columna, user_id = auth.uid()). Solo para authenticated.';

revoke all on function public.sync_push(integer, jsonb) from public, anon;
grant execute on function public.sync_push(integer, jsonb) to authenticated;
