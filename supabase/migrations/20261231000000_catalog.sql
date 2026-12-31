-- Historia 2.2: el Catálogo compartido (AD-5, AD-6).
-- `books`, `authors` y `book_authors` solo los escriben las Edge Functions con la clave secret
-- (rol service_role): `catalog-lookup` guarda aquí los Libros que encuentra en Google Books u Open
-- Library, a través de catalog_store_external_book(). Los clientes solo leen:
--   books        aprobados o creados por el Lector, y no borrados (la regla "referenciados por sus
--                user_books" se agrega cuando exista user_books, Historia 2.4);
--   authors      si aparecen en un Libro que el Lector puede leer;
--   book_authors si su Libro es legible.
-- Ids deterministas (AD-4): Libro con ISBN = UUID v5 del ISBN-13; autor = UUID v5 del nombre
-- normalizado. Los calcula quien escribe (src/domain/ids.ts y su gemela _shared/ids.ts).

create table public.books (
  id uuid primary key,
  -- ISBN-13 normalizado (src/domain/isbn.ts): 13 dígitos, prefijo 978/979, sin guiones.
  isbn13 text check (isbn13 ~ '^97[89][0-9]{10}$'),
  title text not null check (char_length(title) between 1 and 1000),
  subtitle text check (char_length(subtitle) <= 1000),
  publisher text check (char_length(publisher) <= 500),
  published_year smallint check (published_year between 1000 and 2999),
  page_count integer check (page_count between 1 and 100000),
  cover_url text check (cover_url ~ '^https://' and char_length(cover_url) <= 2000),
  language text check (language ~ '^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$'),
  -- external: Google Books u Open Library (catalog-lookup). community: creado a mano (book-submit).
  source text not null check (source in ('external', 'community')),
  moderation_status text not null default 'pending'
    check (moderation_status in ('pending', 'approved', 'rejected')),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  server_seq bigint not null default 0,
  deleted_at timestamptz
);

comment on table public.books is
  'Catálogo compartido. Solo lo escriben las Edge Functions; el cliente lee aprobados o propios.';

-- Un solo Libro por ISBN (AD-6). Parcial: los Libros sin ISBN no compiten entre sí.
create unique index books_isbn13_key on public.books (isbn13) where isbn13 is not null;
create index books_server_seq_idx on public.books (server_seq);
create index books_created_by_idx on public.books (created_by) where created_by is not null;

create trigger books_assign_server_seq
before insert or update on public.books
for each row execute function public.assign_server_seq();

create table public.authors (
  id uuid primary key,
  name text not null check (char_length(btrim(name)) between 1 and 500)
);

comment on table public.authors is
  'Autores del Catálogo; id = UUID v5 del nombre normalizado. Solo lectura para clientes.';

create table public.book_authors (
  book_id uuid not null references public.books (id) on delete cascade,
  author_id uuid not null references public.authors (id) on delete cascade,
  -- Orden de los autores en el Libro, desde 0.
  position smallint not null check (position >= 0),
  primary key (book_id, author_id)
);

comment on table public.book_authors is
  'Autores de cada Libro, en orden. Solo lectura para clientes.';

create index book_authors_author_id_idx on public.book_authors (author_id);

-- RLS: lectura según el Libro; ninguna escritura de clientes (sin políticas de escritura y sin
-- privilegios). moderation_status solo cambia con la clave secret.
alter table public.books enable row level security;
alter table public.authors enable row level security;
alter table public.book_authors enable row level security;

revoke all on table public.books from anon, authenticated;
revoke all on table public.authors from anon, authenticated;
revoke all on table public.book_authors from anon, authenticated;
grant select on table public.books to authenticated;
grant select on table public.authors to authenticated;
grant select on table public.book_authors to authenticated;

create policy books_select_approved_or_own on public.books
for select to authenticated
using (
  deleted_at is null
  and (moderation_status = 'approved' or created_by = (select auth.uid()))
);

-- Las subconsultas pasan por la RLS de books (y de book_authors), así que heredan su regla.
create policy book_authors_select_readable_book on public.book_authors
for select to authenticated
using (exists (select 1 from public.books b where b.id = book_authors.book_id));

create policy authors_select_readable_book on public.authors
for select to authenticated
using (exists (select 1 from public.book_authors ba where ba.author_id = authors.id));

-- Guarda un Libro encontrado en una fuente externa con sus autores, en una sola transacción.
-- p_book: {id, isbn13, title, subtitle, publisher, published_year, page_count, cover_url,
-- language}; p_authors: [{id, name}] en orden. Siempre source = 'external' y
-- moderation_status = 'approved'.
-- Si ya existe un Libro con ese ISBN:
--   - pendiente y no borrado (comunitario, Historia 2.9): lo actualiza con los datos externos y lo
--     aprueba (source = 'external'), reemplazando sus autores; así el id devuelto existe, es visible
--     y las siguientes consultas lo leen del Catálogo;
--   - aprobado, rechazado o borrado: no lo toca y lo devuelve tal cual (dos consultas simultáneas
--     del mismo ISBN dejan un solo Libro: la segunda espera a la primera y lee el suyo).
-- Un Libro borrado (deleted_at, retiro del fundador) nunca se revive aquí.
create function public.catalog_store_external_book(p_book jsonb, p_authors jsonb)
returns setof public.books
language plpgsql
security definer
set search_path = ''
as $$
declare
  stored public.books;
begin
  insert into public.books as existing (
    id, isbn13, title, subtitle, publisher, published_year, page_count, cover_url, language,
    source, moderation_status
  )
  values (
    (p_book ->> 'id')::uuid,
    p_book ->> 'isbn13',
    p_book ->> 'title',
    p_book ->> 'subtitle',
    p_book ->> 'publisher',
    (p_book ->> 'published_year')::smallint,
    (p_book ->> 'page_count')::integer,
    p_book ->> 'cover_url',
    p_book ->> 'language',
    'external',
    'approved'
  )
  on conflict (isbn13) where isbn13 is not null do update set
    title = excluded.title,
    subtitle = excluded.subtitle,
    publisher = excluded.publisher,
    published_year = excluded.published_year,
    page_count = excluded.page_count,
    cover_url = excluded.cover_url,
    language = excluded.language,
    source = 'external',
    moderation_status = 'approved'
  where existing.moderation_status = 'pending' and existing.deleted_at is null
  returning * into stored;

  if not found then
    return query
      select * from public.books b
      where b.isbn13 = p_book ->> 'isbn13' or b.id = (p_book ->> 'id')::uuid
      order by (b.isbn13 = p_book ->> 'isbn13') desc nulls last
      limit 1;
    return;
  end if;

  -- Insertado o aprobado ahora: sus autores son los de la fuente externa.
  delete from public.book_authors where book_id = stored.id;

  insert into public.authors (id, name)
  select (a ->> 'id')::uuid, btrim(a ->> 'name')
  from jsonb_array_elements(coalesce(p_authors, '[]'::jsonb)) as a
  on conflict (id) do nothing;

  insert into public.book_authors (book_id, author_id, position)
  select stored.id, (a ->> 'id')::uuid, (ordinality - 1)::smallint
  from jsonb_array_elements(coalesce(p_authors, '[]'::jsonb)) with ordinality as t (a, ordinality)
  on conflict (book_id, author_id) do nothing;

  return next stored;
end;
$$;

comment on function public.catalog_store_external_book(jsonb, jsonb) is
  'Guarda un Libro externo (aprobado) con sus autores, aprueba uno pendiente con ese ISBN, o devuelve el existente. Solo catalog-lookup.';

revoke all on function public.catalog_store_external_book(jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.catalog_store_external_book(jsonb, jsonb) to service_role;
