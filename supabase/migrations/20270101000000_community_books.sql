-- Historia 2.9: Libros creados a mano (comunitarios) y sus portadas (AD-4, AD-5, AD-6).
--   catalog_submit_community_book  guarda un Libro comunitario Pendiente con sus autores, o devuelve
--                                  el que ya existe con ese ISBN sin tocarlo. Solo la Edge Function
--                                  book-submit (clave secret, rol service_role).
--   bucket covers                  portadas subidas (`<book_id>.jpg`, JPEG ≤ 1024 px de lado mayor),
--                                  privado: se leen con la misma regla que su fila de books.
-- La regla de lectura de books (aprobados, propios o en la Biblioteca del Lector; nunca borrados) ya
-- oculta los Pendientes ajenos (Historias 2.2 y 2.4): esta migración no la cambia.
-- La base local (SQLite) equivalente cambia en src/data/db/migrations/0004-community-books.ts.

-- Guarda un Libro creado a mano por p_user_id (siempre auth.uid() del JWT que validó book-submit).
-- p_book: {id, isbn13, title, publisher, published_year, page_count, cover_url}; p_authors:
-- [{id, name}] en orden (1 a 20). Siempre source = 'community', moderation_status = 'pending',
-- created_by = p_user_id. cover_url solo llega cuando la foto ya está en el bucket covers: un Libro
-- nuevo la guarda; uno Pendiente del Lector sin portada la toma si el objeto existe (es la única
-- forma en que esta función cambia un Libro existente).
-- El id lo calcula quien escribe (src/domain/ids.ts y su gemela _shared/ids.ts): con ISBN, UUID v5
-- del ISBN-13 (se comprueba aquí); sin ISBN, el UUID v7 que generó el teléfono.
-- Respuesta:
--   {"status": "stored", "book": {...fila de books..., "authors": ["…"]}}
--       creado ahora, o ya existía y el Lector puede leerlo (aprobado, o suyo: reenviar el mismo
--       submit devuelve exactamente lo mismo). Un Libro existente no se modifica (salvo la portada
--       de arriba).
--   {"status": "in_review"}     ya hay un Libro Pendiente de otro Lector con ese ISBN: no se revela
--                               nada de él; la app espera a que se revise y vuelve a intentarlo.
--   {"status": "hidden"}        ya hay un Libro con ese ISBN que el Lector no puede leer (rechazado o
--                               retirado), o con otro id: no se revela nada de él.
--   {"status": "id_taken"}      sin ISBN, el id ya es de un Libro de otro Lector.
--   {"status": "rate_limited"}  el Lector ya creó 30 Libros Pendientes en las últimas 24 horas.
-- Datos inválidos: SQLSTATE 22023 (invalid_parameter_value) o una violación de check.
create function public.catalog_submit_community_book(p_user_id uuid, p_book jsonb, p_authors jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  -- BOOK_NAMESPACE de src/domain/ids.ts: el id de un Libro con ISBN.
  book_namespace constant uuid := '357b2334-a904-4d04-bd3e-5ed82ba0aa83';
  v_id uuid;
  v_isbn text := nullif(p_book ->> 'isbn13', '');
  v_existing public.books;
  v_author jsonb;
begin
  if p_user_id is null or jsonb_typeof(p_book) is distinct from 'object' then
    raise exception 'catalog_submit_community_book needs a Reader and a book' using errcode = '22023';
  end if;
  if (p_book ->> 'id') !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then
    raise exception 'invalid_id' using errcode = '22023';
  end if;
  v_id := (p_book ->> 'id')::uuid;
  if v_isbn is not null then
    if v_id <> extensions.uuid_generate_v5(book_namespace, v_isbn) then
      raise exception 'invalid_id' using errcode = '22023';
    end if;
  elsif substr(v_id::text, 15, 1) <> '7' then
    -- Without ISBN only a UUID v7: never one that could be the v5 of some ISBN.
    raise exception 'invalid_id' using errcode = '22023';
  end if;
  if jsonb_typeof(p_authors) is distinct from 'array'
     or jsonb_array_length(p_authors) not between 1 and 20 then
    raise exception 'invalid_authors' using errcode = '22023';
  end if;
  for v_author in select a from jsonb_array_elements(p_authors) as a loop
    if jsonb_typeof(v_author -> 'name') is distinct from 'string'
       or char_length(btrim(v_author ->> 'name')) not between 1 and 500
       or (v_author ->> 'id') !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then
      raise exception 'invalid_authors' using errcode = '22023';
    end if;
  end loop;
  if char_length(btrim(coalesce(p_book ->> 'title', ''))) = 0 then
    raise exception 'invalid_title' using errcode = '22023';
  end if;

  select * into v_existing from public.books b
  where (v_isbn is not null and b.isbn13 = v_isbn) or b.id = v_id
  order by (b.isbn13 is not distinct from v_isbn) desc
  limit 1;

  if not found then
    -- Abuse limit: at most 30 new pending Libros per Reader in 24 hours (resends are not new).
    if (
      select count(*) from public.books b
      where b.created_by = p_user_id and b.source = 'community' and b.moderation_status = 'pending'
        and b.created_at > now() - interval '24 hours'
    ) >= 30 then
      return jsonb_build_object('status', 'rate_limited');
    end if;

    -- One Libro per ISBN and per id: a conflict on either leaves the existing row as it is (two
    -- submits at once: the second waits for the first and reads its row).
    insert into public.books (
      id, isbn13, title, publisher, published_year, page_count, cover_url, source, moderation_status,
      created_by
    )
    values (
      v_id,
      v_isbn,
      btrim(p_book ->> 'title'),
      nullif(btrim(p_book ->> 'publisher'), ''),
      (p_book ->> 'published_year')::smallint,
      (p_book ->> 'page_count')::integer,
      p_book ->> 'cover_url',
      'community',
      'pending',
      p_user_id
    )
    on conflict do nothing;

    if found then
      insert into public.authors (id, name)
      select (a ->> 'id')::uuid, btrim(a ->> 'name')
      from jsonb_array_elements(p_authors) as a
      on conflict (id) do nothing;

      insert into public.book_authors (book_id, author_id, position)
      select v_id, (a ->> 'id')::uuid, (ordinality - 1)::smallint
      from jsonb_array_elements(p_authors) with ordinality as t (a, ordinality)
      on conflict (book_id, author_id) do nothing;
    else
      select * into v_existing from public.books b
      where (v_isbn is not null and b.isbn13 = v_isbn) or b.id = v_id
      order by (b.isbn13 is not distinct from v_isbn) desc
      limit 1;
      if not found then
        raise exception 'conflict_unresolved' using errcode = '22023';
      end if;
    end if;
  end if;

  if v_existing.id is not null then
    if v_isbn is null and v_existing.created_by is distinct from p_user_id then
      return jsonb_build_object('status', 'id_taken');
    end if;
    -- Another row holds this ISBN with another id, or the Libro was removed: never revealed.
    if v_existing.id <> v_id or v_existing.deleted_at is not null then
      return jsonb_build_object('status', 'hidden');
    end if;
    if v_existing.moderation_status <> 'approved' and v_existing.created_by is distinct from p_user_id then
      -- Another Reader's: pending waits for its review; rejected is final.
      return jsonb_build_object(
        'status', case when v_existing.moderation_status = 'pending' then 'in_review' else 'hidden' end
      );
    end if;
    -- The Reader's own pending Libro takes its cover once the photo is in the bucket.
    if v_existing.created_by = p_user_id
       and v_existing.moderation_status = 'pending'
       and v_existing.cover_url is null
       and (p_book ->> 'cover_url') is not null
       and exists (
         select 1 from storage.objects o
         where o.bucket_id = 'covers' and o.name = v_existing.id::text || '.jpg'
       ) then
      update public.books set cover_url = p_book ->> 'cover_url' where id = v_existing.id;
    end if;
  end if;

  return (
    select jsonb_build_object(
      'status', 'stored',
      'book', to_jsonb(b) || jsonb_build_object(
        'authors', coalesce((
          select jsonb_agg(a.name order by ba.position)
          from public.book_authors ba join public.authors a on a.id = ba.author_id
          where ba.book_id = b.id
        ), '[]'::jsonb)
      )
    )
    from public.books b where b.id = v_id
  );
end;
$$;

comment on function public.catalog_submit_community_book(uuid, jsonb, jsonb) is
  'Guarda un Libro comunitario Pendiente del Lector (o su portada ya subida), o devuelve sin tocarlo el existente con ese ISBN si el Lector puede leerlo. Solo book-submit.';

revoke all on function public.catalog_submit_community_book(uuid, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.catalog_submit_community_book(uuid, jsonb, jsonb) to service_role;

-- Portadas subidas: privadas, solo JPEG, hasta 2 MB (la app las comprime a ≤ 1024 px).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('covers', 'covers', false, 2097152, array['image/jpeg'])
on conflict (id) do nothing;

-- El Libro de un objeto del bucket covers: `<book_id>.jpg` (null para cualquier otro nombre).
create function public.cover_book_id(p_name text)
returns uuid
language sql
immutable
set search_path = ''
as $$
  select case
    when p_name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$'
    then left(p_name, 36)::uuid
  end
$$;

comment on function public.cover_book_id(text) is
  'El id del Libro de una portada del bucket covers (`<book_id>.jpg`), o null.';

revoke all on function public.cover_book_id(text) from public, anon;
grant execute on function public.cover_book_id(text) to authenticated, service_role;

-- Leer una portada: la misma regla que su fila de books (la subconsulta pasa por la RLS de books).
create policy covers_select_readable_book on storage.objects
for select to authenticated
using (
  bucket_id = 'covers'
  and exists (select 1 from public.books b where b.id = public.cover_book_id(storage.objects.name))
);

-- Subir (o reemplazar) la portada: solo el creador de un Libro Pendiente, sobre su propio objeto.
-- La clave secret (service role) no pasa por la RLS. Nadie la borra desde el cliente.
create policy covers_insert_own_pending on storage.objects
for insert to authenticated
with check (
  bucket_id = 'covers'
  and exists (
    select 1 from public.books b
    where b.id = public.cover_book_id(storage.objects.name)
      and b.created_by = (select auth.uid())
      and b.moderation_status = 'pending'
      and b.deleted_at is null
  )
);

create policy covers_update_own_pending on storage.objects
for update to authenticated
using (
  bucket_id = 'covers'
  and exists (
    select 1 from public.books b
    where b.id = public.cover_book_id(storage.objects.name)
      and b.created_by = (select auth.uid())
      and b.moderation_status = 'pending'
      and b.deleted_at is null
  )
)
with check (
  bucket_id = 'covers'
  and exists (
    select 1 from public.books b
    where b.id = public.cover_book_id(storage.objects.name)
      and b.created_by = (select auth.uid())
      and b.moderation_status = 'pending'
      and b.deleted_at is null
  )
);
