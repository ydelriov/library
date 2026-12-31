-- Historia 3.2: Listas (FR-11). Aditiva.
--   lists               las Listas del Lector: columnas comunes de las tablas del Lector + name
--                       (list_name_is_clean: 1 a 60 caracteres, NFC, sin espacios en los extremos
--                       ni seguidos). id = UUID v7
--                       que elige el teléfono que la crea (src/domain/ids.ts newListId). El Lector
--                       lee solo las suyas (RLS) y nunca escribe directo: solo por sync_push. El
--                       nombre es privado: nunca va a analítica ni a reportes de error.
--   list_name_fold      el nombre como se compara: sin acentos (NFD sin las marcas U+0300–U+036F)
--                       y en minúsculas; la misma función que src/domain/list.ts foldListName.
--   lists_user_name_live_idx
--                       un nombre (plegado) una sola vez entre las Listas vivas de cada Lector.
--   sync_apply_list     aplica una entrada de `lists` con LWW por columna (name, deleted_at).
--                       Rechazos permanentes nuevos: duplicate_name (otra Lista viva del Lector con
--                       ese nombre: dos teléfonos sin red que crean el mismo) e invalid_value (nombre
--                       vacío, largo o mal limpio).
--   sync_entry_status   despacha por `table` (sync_user_book_entry_status / sync_list_entry_status).
--   sync_push           despacha cada entrada por `table` (user_books → sync_apply_user_book,
--                       lists → sync_apply_list). server_schema_version sigue en 2: el cambio es
--                       aditivo (una app vieja nunca manda ni baja lists). Orden de publicación:
--                       esta migración antes que la app que escribe Listas
--                       (docs/setup-google-supabase.md).
-- Borrar una Lista = op delete con deleted_at (pegajoso, AD-3). Sus Libros (list_books, Historia
-- 3.3) quedan ocultos por las consultas que filtran el deleted_at de la Lista.
-- La base local equivalente (SQLite): src/data/db/migrations/0006-lists.ts.

-- Un nombre de Lista como lo guarda la app (src/domain/list.ts cleanListName): en NFC, sin los
-- espacios de LIST_WHITESPACE salvo el espacio común, y sin espacios en los extremos ni seguidos.
-- El conjunto es explícito (no `\s`, que depende del locale): tab, saltos de línea, \v, \f, \r,
-- U+0085, U+2028 y U+2029; el espacio duro (U+00A0) no cuenta como espacio, igual que en la app.
create function public.list_name_is_clean(p_name text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_name is not null
    and char_length(p_name) between 1 and 60
    and p_name = normalize(p_name, NFC)
    and p_name !~ '[\t\n\v\f\r\u0085\u2028\u2029]'
    and p_name !~ '^ | $|  '
$$;

revoke all on function public.list_name_is_clean(text) from public, anon, authenticated;

create table public.lists (
  id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (public.list_name_is_clean(name)),
  created_at timestamptz not null default now(),
  client_updated_at timestamptz not null default now(),
  field_clock jsonb not null default '{}'::jsonb,
  server_seq bigint not null default 0,
  deleted_at timestamptz
);

comment on table public.lists is
  'Listas del Lector (nombre privado). El cliente lee las suyas; escribe solo por sync_push.';

create index lists_server_seq_idx on public.lists (server_seq);
create index lists_user_id_server_seq_idx on public.lists (user_id, server_seq);

create trigger lists_assign_server_seq
before insert or update on public.lists
for each row execute function public.assign_server_seq();

-- El nombre como se compara entre las Listas del Lector («Para Regalar» = «pará regalar»).
create function public.list_name_fold(p_name text)
returns text
language sql
immutable
set search_path = ''
as $$
  select lower(regexp_replace(normalize(coalesce(p_name, ''), NFD), '[\u0300-\u036f]', '', 'g'))
$$;

comment on function public.list_name_fold(text) is
  'Nombre de Lista para comparar: sin acentos y en minúsculas (igual que src/domain/list.ts foldListName).';

revoke all on function public.list_name_fold(text) from public, anon, authenticated;

create unique index lists_user_name_live_idx on public.lists (user_id, public.list_name_fold(name))
where deleted_at is null;

alter table public.lists enable row level security;
revoke all on table public.lists from anon, authenticated;
grant select on table public.lists to authenticated;

create policy lists_select_own on public.lists
for select to authenticated
using (user_id = (select auth.uid()));

-- Aplica una entrada del outbox a lists para p_user_id (siempre auth.uid(): lo pasa sync_push):
-- cada columna solo si su reloj es más nuevo que el guardado. Un error permanente se lanza con
-- SQLSTATE SY000 y el código estable como mensaje:
--   invalid_entry, unknown_column, row_not_found (restore de una Lista que no está), forbidden
--   (Lista de otro Lector), invalid_value (nombre vacío, de más de 60 caracteres o sin limpiar),
--   duplicate_name (otra Lista viva del Lector con el mismo nombre plegado).
-- Una fila nueva llega con un upsert que trae name (también el de un renombre cuya creación fue
-- rechazada: así el Lector la arregla renombrándola). Un delete de una Lista que el servidor nunca
-- tuvo no hace nada. Forma de la entrada: {seq, table, row_id, op, columns, field_clock}.
create function public.sync_apply_list(p_user_id uuid, p_entry jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  writable constant text[] := array['user_id', 'name', 'created_at', 'deleted_at'];
  v_op text := p_entry ->> 'op';
  v_columns jsonb := p_entry -> 'columns';
  v_clock jsonb := p_entry -> 'field_clock';
  v_id uuid;
  v_name text;
  v_incoming timestamptz;
  v_stored timestamptz;
  v_clocks jsonb := '{}'::jsonb;
  v_newest timestamptz;
  v_existing public.lists;
  v_list_name text;
  v_deleted_at timestamptz;
  v_field_clock jsonb;
  v_changed boolean := false;
begin
  if p_entry ->> 'table' is distinct from 'lists' then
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

  -- The name, checked before LWW (an invalid one is refused even when it would lose).
  if v_columns ? 'name' then
    if jsonb_typeof(v_columns -> 'name') is distinct from 'string'
       or not public.list_name_is_clean(v_columns ->> 'name') then
      raise exception 'invalid_value' using errcode = 'SY000';
    end if;
  end if;

  select * into v_existing from public.lists where id = v_id for update;

  if not found then
    -- Deleting a Lista the server never had (its creation was refused): nothing to do.
    if v_op = 'delete' then
      return;
    end if;
    -- A new Lista needs its name, and its id is a UUID v7 (newListId).
    if v_op = 'restore' or not (v_columns ? 'name') then
      raise exception 'row_not_found' using errcode = 'SY000';
    end if;
    if (p_entry ->> 'row_id') !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-7[0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}$' then
      raise exception 'invalid_entry' using errcode = 'SY000';
    end if;
    if exists (
      select 1 from public.lists l
      where l.user_id = p_user_id and l.deleted_at is null
        and public.list_name_fold(l.name) = public.list_name_fold(v_columns ->> 'name')
    ) then
      raise exception 'duplicate_name' using errcode = 'SY000';
    end if;
    select max(value::timestamptz) into v_newest from jsonb_each_text(v_clocks);
    begin
      insert into public.lists (id, user_id, name, created_at, client_updated_at, field_clock)
      values (
        v_id,
        p_user_id,
        v_columns ->> 'name',
        coalesce((v_columns ->> 'created_at')::timestamptz, now()),
        v_newest,
        -- user_id is always the Reader's: its clock is not kept.
        v_clocks - 'user_id'
      )
      on conflict (id) do nothing;
    exception when unique_violation then
      -- Another call created a Lista with this name meanwhile.
      raise exception 'duplicate_name' using errcode = 'SY000';
    end;
    if found then
      return;
    end if;
    -- Another call created it meanwhile: merge into it like any existing row.
    select * into strict v_existing from public.lists where id = v_id for update;
  end if;

  if v_existing.user_id <> p_user_id then
    raise exception 'forbidden' using errcode = 'SY000';
  end if;

  v_list_name := v_existing.name;
  v_deleted_at := v_existing.deleted_at;
  v_field_clock := v_existing.field_clock;
  v_newest := v_existing.client_updated_at;

  -- LWW per column: a newer clock wins; the same clock means the row already has this value.
  foreach v_name in array array['name', 'deleted_at'] loop
    continue when not (v_columns ? v_name);
    v_incoming := (v_clocks ->> v_name)::timestamptz;
    v_stored := (v_field_clock ->> v_name)::timestamptz;
    if v_stored is null or v_incoming > v_stored then
      if v_name = 'name' then
        v_list_name := v_columns ->> 'name';
      else
        v_deleted_at := (v_columns ->> 'deleted_at')::timestamptz;
      end if;
      v_field_clock := v_field_clock || jsonb_build_object(v_name, v_clocks ->> v_name);
      v_newest := greatest(v_newest, v_incoming);
      v_changed := true;
    end if;
  end loop;

  -- Nothing newer: no update at all (server_seq stays, the download sends nothing again).
  if not v_changed then
    return;
  end if;
  -- A live Lista never shares its name with another live one of the Reader.
  if v_deleted_at is null and exists (
    select 1 from public.lists l
    where l.user_id = p_user_id and l.deleted_at is null and l.id <> v_id
      and public.list_name_fold(l.name) = public.list_name_fold(v_list_name)
  ) then
    raise exception 'duplicate_name' using errcode = 'SY000';
  end if;
  begin
    update public.lists
    set name = v_list_name,
        deleted_at = v_deleted_at,
        field_clock = v_field_clock,
        client_updated_at = v_newest
    where id = v_id;
  exception when unique_violation then
    raise exception 'duplicate_name' using errcode = 'SY000';
  end;
end;
$$;

comment on function public.sync_apply_list(uuid, jsonb) is
  'Aplica una entrada del outbox a lists con LWW por columna. Interna: solo la llama sync_push.';

revoke all on function public.sync_apply_list(uuid, jsonb) from public, anon, authenticated;

-- El resultado de una entrada de user_books ya aplicada: el cuerpo de sync_entry_status de
-- 20270103000000_loans.sql, con su nombre por tabla.
create function public.sync_user_book_entry_status(p_entry jsonb)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when not exists (
      select 1 from jsonb_object_keys(p_entry -> 'columns') as c (name)
      where c.name in ('status', 'deleted_at', 'loaned_to', 'loaned_since')
    ) then 'applied'
    when exists (
      select 1
      from public.user_books ub,
           jsonb_object_keys(p_entry -> 'columns') as c (name)
      where ub.id = (p_entry ->> 'row_id')::uuid
        and c.name in ('status', 'deleted_at', 'loaned_to', 'loaned_since')
        and (
          public.sync_clock(p_entry -> 'field_clock' ->> c.name) > (ub.field_clock ->> c.name)::timestamptz
          or (
            public.sync_clock(p_entry -> 'field_clock' ->> c.name) = (ub.field_clock ->> c.name)::timestamptz
            and case c.name
              when 'status' then (p_entry -> 'columns' ->> 'status') is not distinct from ub.status
              when 'deleted_at' then (p_entry -> 'columns' ->> 'deleted_at')::timestamptz is not distinct from ub.deleted_at
              when 'loaned_to' then (p_entry -> 'columns' ->> 'loaned_to') is not distinct from ub.loaned_to
              else (p_entry -> 'columns' ->> 'loaned_since')::date is not distinct from ub.loaned_since
            end
          )
        )
    ) then 'applied'
    else 'stale'
  end
$$;

revoke all on function public.sync_user_book_entry_status(jsonb) from public, anon, authenticated;

-- El resultado de una entrada de lists ya aplicada, frente a la fila como quedó después del lote:
-- 'applied' si la fila refleja alguna de sus columnas (mismo reloj y mismo valor), si solo trae
-- columnas fijas, o si es el delete de una Lista que el servidor nunca tuvo; 'stale' si un valor
-- más nuevo ya reemplazó todas sus columnas, o si empató en el reloj con otro valor.
create function public.sync_list_entry_status(p_entry jsonb)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when not exists (
      select 1 from jsonb_object_keys(p_entry -> 'columns') as c (name)
      where c.name in ('name', 'deleted_at')
    ) then 'applied'
    when p_entry ->> 'op' = 'delete'
      and not exists (select 1 from public.lists l where l.id = (p_entry ->> 'row_id')::uuid) then 'applied'
    when exists (
      select 1
      from public.lists l,
           jsonb_object_keys(p_entry -> 'columns') as c (name)
      where l.id = (p_entry ->> 'row_id')::uuid
        and c.name in ('name', 'deleted_at')
        and (
          public.sync_clock(p_entry -> 'field_clock' ->> c.name) > (l.field_clock ->> c.name)::timestamptz
          or (
            public.sync_clock(p_entry -> 'field_clock' ->> c.name) = (l.field_clock ->> c.name)::timestamptz
            and case c.name
              when 'name' then (p_entry -> 'columns' ->> 'name') is not distinct from l.name
              else (p_entry -> 'columns' ->> 'deleted_at')::timestamptz is not distinct from l.deleted_at
            end
          )
        )
    ) then 'applied'
    else 'stale'
  end
$$;

revoke all on function public.sync_list_entry_status(jsonb) from public, anon, authenticated;

-- El resultado de una entrada ya aplicada, por tabla (ver 20261231120000_user_books_sync.sql).
create or replace function public.sync_entry_status(p_entry jsonb)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case p_entry ->> 'table'
    when 'lists' then public.sync_list_entry_status(p_entry)
    else public.sync_user_book_entry_status(p_entry)
  end
$$;

revoke all on function public.sync_entry_status(jsonb) from public, anon, authenticated;

-- La subida del teléfono (AD-2), igual que en 20261231120000_user_books_sync.sql salvo el
-- despacho por `table` (Listas); server_schema_version sigue en 2. Respuesta: ver esa migración.
-- Códigos de rechazo (permanentes): unknown_table, invalid_entry, unknown_column, row_not_found,
-- book_not_found, forbidden, invalid_value, duplicate_name.
create or replace function public.sync_push(p_schema_version integer, p_entries jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  -- schema_version del protocolo que entiende este servidor (src/data/sync/schema-version.ts).
  server_schema_version constant integer := 2;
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

  -- Apply, in seq order; each entry in its own subtransaction (a rejected one changes nothing),
  -- with the function of its table. The key of v_rejected is the entry's position in p_entries.
  for v_entry, v_seq in
    select e, to_jsonb(n) from jsonb_array_elements(p_entries) with ordinality as t (e, n)
    order by (e ->> 'seq')::numeric, n
  loop
    begin
      case v_entry ->> 'table'
        when 'user_books' then perform public.sync_apply_user_book(v_user, v_entry);
        when 'lists' then perform public.sync_apply_list(v_user, v_entry);
        else raise exception 'unknown_table' using errcode = 'SY000';
      end case;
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
  'Subida idempotente del outbox (LWW por columna, user_id = auth.uid(), despacho por tabla). Solo para authenticated.';

revoke all on function public.sync_push(integer, jsonb) from public, anon;
grant execute on function public.sync_push(integer, jsonb) to authenticated;
