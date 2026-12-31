-- Historia 2.11: buscar Libros del Catálogo por título o autor (catalog-lookup en modo texto).
--   catalog_search_fold    el texto como se compara: minúsculas y, si la extensión unaccent está
--                          disponible, sin acentos («García» = «garcia»). Inmutable (diccionario
--                          explícito) para poder indexarla.
--   índices pg_trgm        GIN sobre el título y el nombre del autor plegados, si pg_trgm está
--                          disponible (aceleran el `like '%…%'`).
--   catalog_search_books   los Libros que el Lector puede ver (aprobados, o sus propios Pendientes;
--                          nunca borrados) cuyo título o algún autor contiene el texto buscado. Solo
--                          catalog-lookup (clave secret, rol service_role); no escribe nada.
-- Sin cambios de tablas: la base local (SQLite) no cambia.

-- unaccent si está disponible (Supabase la ofrece); si no, la búsqueda solo ignora mayúsculas.
do $$
begin
  begin
    create extension if not exists unaccent with schema extensions;
  exception when others then
    raise notice 'unaccent no disponible: la búsqueda del Catálogo solo ignora mayúsculas';
  end;
end
$$;

-- Creada aquí con el esquema real de unaccent (puede estar en extensions o, si ya existía, en otro).
-- Se usa la forma de dos argumentos: la de uno busca el diccionario por search_path, que aquí está
-- vacío.
do $$
declare
  v_schema text;
  v_body text;
begin
  select n.nspname into v_schema
  from pg_extension e join pg_namespace n on n.oid = e.extnamespace
  where e.extname = 'unaccent';
  if v_schema is not null then
    v_body := format(
      'select lower(%1$I.unaccent(%2$L::regdictionary, coalesce(p_text, %3$L)))',
      v_schema, quote_ident(v_schema) || '.unaccent', ''
    );
  else
    v_body := 'select lower(coalesce(p_text, ''''))';
  end if;
  execute format(
    'create function public.catalog_search_fold(p_text text) returns text language sql immutable '
    'set search_path = %L as $fold$ %s $fold$',
    '', v_body
  );
end
$$;

comment on function public.catalog_search_fold(text) is
  'Texto para comparar en la búsqueda del Catálogo: minúsculas y sin acentos si unaccent está disponible.';

revoke all on function public.catalog_search_fold(text) from public, anon, authenticated;
grant execute on function public.catalog_search_fold(text) to service_role;

-- Índices de trigramas sobre el texto plegado, si pg_trgm está disponible (Supabase la ofrece). Sin
-- ella la búsqueda funciona igual, recorriendo la tabla.
do $$
declare
  v_schema text;
begin
  begin
    create extension if not exists pg_trgm with schema extensions;
  exception when others then
    raise notice 'pg_trgm no disponible: la búsqueda del Catálogo no tendrá índices';
  end;
  select n.nspname into v_schema
  from pg_extension e join pg_namespace n on n.oid = e.extnamespace
  where e.extname = 'pg_trgm';
  if v_schema is not null then
    execute format(
      'create index books_title_fold_trgm_idx on public.books using gin '
      '(public.catalog_search_fold(title) %I.gin_trgm_ops) where deleted_at is null',
      v_schema
    );
    execute format(
      'create index authors_name_fold_trgm_idx on public.authors using gin '
      '(public.catalog_search_fold(name) %I.gin_trgm_ops)',
      v_schema
    );
  end if;
end
$$;

-- Los Libros de p_user_id (siempre auth.uid() del JWT que validó catalog-lookup) que coinciden con
-- p_query (2 a 200 caracteres tras limpiar espacios; si no, ninguno) en el título o en algún autor,
-- sin distinguir mayúsculas ni acentos. Los comodines de LIKE del texto se buscan literalmente.
-- Orden: título que empieza por el texto, título que lo contiene, solo el autor; luego por título.
-- Como mucho p_limit (1 a 50; por defecto 20). Autores en orden.
create function public.catalog_search_books(p_user_id uuid, p_query text, p_limit integer default 20)
returns table (
  id uuid,
  isbn13 text,
  title text,
  subtitle text,
  publisher text,
  published_year smallint,
  page_count integer,
  cover_url text,
  language text,
  authors text[]
)
language sql
stable
security definer
set search_path = ''
as $$
  with cleaned as (
    select regexp_replace(btrim(coalesce(p_query, '')), '\s+', ' ', 'g') as text
  ),
  q as (
    select
      replace(replace(replace(public.catalog_search_fold(c.text), '\', '\\'), '%', '\%'), '_', '\_') as needle
    from cleaned c
    where p_user_id is not null and char_length(c.text) between 2 and 200
  ),
  matched as (
    select
      b.*,
      public.catalog_search_fold(b.title) like q.needle || '%' escape '\' as title_prefix,
      public.catalog_search_fold(b.title) like '%' || q.needle || '%' escape '\' as title_match
    from public.books b, q
    where b.deleted_at is null
      and (
        b.moderation_status = 'approved'
        or (b.moderation_status = 'pending' and b.created_by = p_user_id)
      )
      and (
        public.catalog_search_fold(b.title) like '%' || q.needle || '%' escape '\'
        or exists (
          select 1
          from public.book_authors ba
          join public.authors a on a.id = ba.author_id
          where ba.book_id = b.id
            and public.catalog_search_fold(a.name) like '%' || q.needle || '%' escape '\'
        )
      )
  )
  select
    m.id, m.isbn13, m.title, m.subtitle, m.publisher, m.published_year, m.page_count, m.cover_url,
    m.language,
    coalesce(
      (
        select array_agg(a.name order by ba.position)
        from public.book_authors ba join public.authors a on a.id = ba.author_id
        where ba.book_id = m.id
      ),
      '{}'::text[]
    ) as authors
  from matched m
  order by m.title_prefix desc, m.title_match desc, m.title, m.id
  limit least(greatest(coalesce(p_limit, 20), 1), 50)
$$;

comment on function public.catalog_search_books(uuid, text, integer) is
  'Libros visibles para el Lector cuyo título o autor contiene el texto (sin mayúsculas ni acentos). Solo catalog-lookup.';

revoke all on function public.catalog_search_books(uuid, text, integer) from public, anon, authenticated;
grant execute on function public.catalog_search_books(uuid, text, integer) to service_role;
