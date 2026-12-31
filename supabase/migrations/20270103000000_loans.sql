-- Historia 3.1: Prestado (FR-10). Aditiva.
--   user_books.loaned_to     a quién se prestó el Libro (1 a 100 caracteres, sin espacios en los
--                            extremos ni seguidos); nota privada: nunca va a analítica ni a reportes
--                            de error.
--   user_books.loaned_since  desde cuándo (fecha, no futura); las dos con valor o las dos null.
--   sync_apply_user_book     acepta las dos columnas (LWW por columna con field_clock, como status
--                            y deleted_at): siempre juntas en una entrada; las comprueba. Invariante:
--                            una fila en Quiero o Abandonado nunca guarda un Prestado (lo quita al
--                            aplicar), así una app vieja que cambia el Estado no deja uno oculto.
--   sync_entry_status        las cuenta al decidir applied / stale.
--   sync_push                server_schema_version 2 (src/data/sync/schema-version.ts): las apps
--                            nuevas bajan todo otra vez con las columnas; min_supported_version
--                            sigue en 1 (las apps viejas suben sin Prestado).
-- La base local equivalente (SQLite): src/data/db/migrations/0005-loans.ts.

alter table public.user_books
  add column loaned_to text,
  add column loaned_since date,
  add constraint user_books_loan_pair check ((loaned_to is null) = (loaned_since is null)),
  add constraint user_books_loaned_to_length check (
    loaned_to is null
    or (char_length(loaned_to) between 1 and 100 and loaned_to = regexp_replace(btrim(loaned_to), '\s+', ' ', 'g'))
  );

comment on column public.user_books.loaned_to is
  'Prestado: a quién (privado; nunca en analítica ni errores). Con loaned_since, o las dos null.';
comment on column public.user_books.loaned_since is
  'Prestado: desde cuándo (fecha del teléfono, no futura). Con loaned_to, o las dos null.';

-- Aplica una entrada del outbox a user_books para p_user_id (siempre auth.uid(): lo pasa
-- sync_push): cada columna solo si su reloj es más nuevo que el guardado. Un error permanente se
-- lanza con SQLSTATE SY000 y el código estable como mensaje:
--   unknown_table, invalid_entry, unknown_column, row_not_found, book_not_found, forbidden (fila
--   de otro Lector, o una fila nueva cuyo id no es el UUID v5 de user_id + book_id), invalid_value
--   (un Prestado que no vale: solo una de sus columnas, nombre vacío o largo, fecha futura o mal
--   escrita).
-- Forma de la entrada: {seq, table, row_id, op, columns: {col: valor}, field_clock: {col: iso}}.
create or replace function public.sync_apply_user_book(p_user_id uuid, p_entry jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  writable constant text[] := array[
    'user_id', 'book_id', 'status', 'created_at', 'deleted_at', 'loaned_to', 'loaned_since'
  ];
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
  v_loaned_to text;
  v_loaned_since date;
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

  -- Prestado: both columns in the same entry (one clock), both set or both null, checked before
  -- LWW (an invalid one is refused even when it would lose).
  if v_columns ? 'loaned_to' or v_columns ? 'loaned_since' then
    if not (v_columns ? 'loaned_to' and v_columns ? 'loaned_since')
       or (v_clocks ->> 'loaned_to') is distinct from (v_clocks ->> 'loaned_since') then
      raise exception 'invalid_entry' using errcode = 'SY000';
    end if;
    if jsonb_typeof(v_columns -> 'loaned_to') = 'null' and jsonb_typeof(v_columns -> 'loaned_since') = 'null' then
      null;
    elsif jsonb_typeof(v_columns -> 'loaned_to') is distinct from 'string'
       or jsonb_typeof(v_columns -> 'loaned_since') is distinct from 'string'
       or char_length(v_columns ->> 'loaned_to') not between 1 and 100
       or (v_columns ->> 'loaned_to') <> regexp_replace(btrim(v_columns ->> 'loaned_to'), '\s+', ' ', 'g')
       or (v_columns ->> 'loaned_since') !~ '^\d{4}-\d{2}-\d{2}$' then
      raise exception 'invalid_value' using errcode = 'SY000';
    else
      -- A date that does not exist (2026-02-30) fails the cast: invalid_value in sync_push. Not in
      -- the future: the phone's date, so up to a day ahead of UTC (time zones east of UTC).
      if (v_columns ->> 'loaned_since')::date > (now() at time zone 'UTC')::date + 1 then
        raise exception 'invalid_value' using errcode = 'SY000';
      end if;
    end if;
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
      id, user_id, book_id, status, created_at, client_updated_at, field_clock, deleted_at,
      loaned_to, loaned_since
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
      (v_columns ->> 'deleted_at')::timestamptz,
      -- Never a Prestado in Quiero or Abandonado.
      case when v_columns ->> 'status' in ('want', 'abandoned') then null else v_columns ->> 'loaned_to' end,
      case when v_columns ->> 'status' in ('want', 'abandoned') then null else (v_columns ->> 'loaned_since')::date end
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
  v_loaned_to := v_existing.loaned_to;
  v_loaned_since := v_existing.loaned_since;
  v_field_clock := v_existing.field_clock;
  v_newest := v_existing.client_updated_at;

  -- LWW per column: a newer clock wins; the same clock means the row already has this value
  -- (sending the same entry again changes nothing; a tie between two phones keeps the first).
  -- The two Prestado columns always carry the same clock, so they win or lose together.
  foreach v_name in array array['status', 'deleted_at', 'loaned_to', 'loaned_since'] loop
    continue when not (v_columns ? v_name);
    v_incoming := (v_clocks ->> v_name)::timestamptz;
    v_stored := (v_field_clock ->> v_name)::timestamptz;
    if v_stored is null or v_incoming > v_stored then
      case v_name
        when 'status' then v_status := v_columns ->> 'status';
        when 'deleted_at' then v_deleted_at := (v_columns ->> 'deleted_at')::timestamptz;
        when 'loaned_to' then v_loaned_to := v_columns ->> 'loaned_to';
        else v_loaned_since := (v_columns ->> 'loaned_since')::date;
      end case;
      v_field_clock := v_field_clock || jsonb_build_object(v_name, v_clocks ->> v_name);
      v_newest := greatest(v_newest, v_incoming);
      v_changed := true;
    end if;
  end loop;

  -- Invariant: a row in Quiero or Abandonado keeps no Prestado (an app of protocol 1 changes the
  -- Estado without clearing it). Its clock is the Estado's, so a later Prestado can still win.
  if v_status in ('want', 'abandoned') and (v_loaned_to is not null or v_loaned_since is not null) then
    v_loaned_to := null;
    v_loaned_since := null;
    v_field_clock := v_field_clock || jsonb_build_object(
      'loaned_to', greatest(coalesce(v_field_clock ->> 'loaned_to', ''), v_field_clock ->> 'status'),
      'loaned_since', greatest(coalesce(v_field_clock ->> 'loaned_since', ''), v_field_clock ->> 'status')
    );
    v_changed := true;
  end if;

  -- Nothing newer: no update at all (server_seq stays, the download sends nothing again).
  if v_changed then
    update public.user_books
    set status = v_status,
        deleted_at = v_deleted_at,
        loaned_to = v_loaned_to,
        loaned_since = v_loaned_since,
        field_clock = v_field_clock,
        client_updated_at = v_newest
    where id = v_id;
  end if;
end;
$$;

comment on function public.sync_apply_user_book(uuid, jsonb) is
  'Aplica una entrada del outbox a user_books con LWW por columna (también Prestado). Interna: solo la llama sync_push.';

revoke all on function public.sync_apply_user_book(uuid, jsonb) from public, anon, authenticated;

-- El resultado de una entrada ya aplicada, frente a la fila como quedó después de todo el lote:
-- 'applied' si la fila refleja alguna de sus columnas (mismo reloj y mismo valor) o si solo trae
-- columnas fijas (book_id, created_at, user_id); 'stale' si un valor más nuevo ya reemplazó todas
-- sus columnas (en este lote o antes), o si empató en el reloj con otro valor (gana el primero).
-- Medido al final, el mismo lote enviado dos veces da exactamente los mismos resultados.
create or replace function public.sync_entry_status(p_entry jsonb)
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

revoke all on function public.sync_entry_status(jsonb) from public, anon, authenticated;

-- La subida del teléfono (AD-2), igual que en 20261231120000_user_books_sync.sql salvo
-- server_schema_version = 2 (Prestado). Respuesta y códigos de rechazo: ver esa migración.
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
