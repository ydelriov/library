-- pgTAP: `supabase test db` (proyecto local). Gemelo de tests/sql/catalog-search.test.ts (PGlite):
-- catalog_search_books (título o autor, sin mayúsculas ni acentos; aprobados o Pendientes propios,
-- nunca borrados ni Pendientes ajenos; comodines literales; solo service_role).
-- Ids fijos de prueba (la búsqueda no depende de ellos).
begin;
select plan(10);

select has_function('public', 'catalog_search_books', array['uuid', 'text', 'integer'],
  'catalog_search_books existe');
select ok(
  has_function_privilege('service_role', 'public.catalog_search_books(uuid, text, integer)', 'execute')
  and not has_function_privilege('authenticated', 'public.catalog_search_books(uuid, text, integer)', 'execute')
  and not has_function_privilege('anon', 'public.catalog_search_books(uuid, text, integer)', 'execute'),
  'solo service_role busca en el Catálogo'
);
select ok(
  (select prosecdef and proconfig @> array['search_path=""']
   from pg_proc where oid = 'public.catalog_search_books(uuid, text, integer)'::regprocedure),
  'catalog_search_books es security definer con search_path vacío'
);
select is(
  (select provolatile::text from pg_proc where oid = 'public.catalog_search_fold(text)'::regprocedure),
  'i',
  'catalog_search_fold es inmutable (se puede indexar)'
);

-- Datos de prueba como postgres.
insert into auth.users (id, aud, role) values
  ('8d3c2f1e-5b6a-4c7d-9e8f-0a1b2c3d4e5f', 'authenticated', 'authenticated'),
  ('0f9e8d7c-6b5a-4938-8271-605f4e3d2c1b', 'authenticated', 'authenticated');
insert into public.books (id, isbn13, title, source, moderation_status, created_by, deleted_at) values
  ('a0000000-0000-5000-8000-000000000001', '9780306406157', 'Cien años de soledad', 'external', 'approved', null, null),
  ('a0000000-0000-5000-8000-000000000002', '9786287641013', 'Cartas a un joven', 'community', 'pending',
   '8d3c2f1e-5b6a-4c7d-9e8f-0a1b2c3d4e5f', null),
  ('a0000000-0000-5000-8000-000000000003', '9789584200109', 'Cartas ajenas', 'community', 'pending',
   '0f9e8d7c-6b5a-4938-8271-605f4e3d2c1b', null),
  ('a0000000-0000-5000-8000-000000000004', '9789581111112', 'Cartas borradas', 'external', 'approved', null, now()),
  ('a0000000-0000-5000-8000-000000000005', null, 'Cartas 100% reales', 'community', 'approved',
   '0f9e8d7c-6b5a-4938-8271-605f4e3d2c1b', null);
insert into public.authors (id, name) values
  ('b0000000-0000-5000-8000-000000000001', 'Gabriel García Márquez');
insert into public.book_authors (book_id, author_id, position) values
  ('a0000000-0000-5000-8000-000000000001', 'b0000000-0000-5000-8000-000000000001', 0);

create temporary table found (name text, title text, authors text[]);
grant all on found to service_role;

-- Como catalog-lookup (service_role) para el Lector 1.
set local role service_role;
insert into found select 'title', title, authors
  from public.catalog_search_books('8d3c2f1e-5b6a-4c7d-9e8f-0a1b2c3d4e5f', 'CIEN años', 20);
insert into found select 'author', title, authors
  from public.catalog_search_books('8d3c2f1e-5b6a-4c7d-9e8f-0a1b2c3d4e5f', 'garcía márquez', 20);
insert into found select 'cartas', title, authors
  from public.catalog_search_books('8d3c2f1e-5b6a-4c7d-9e8f-0a1b2c3d4e5f', 'cartas', 20);
insert into found select 'wildcard', title, authors
  from public.catalog_search_books('8d3c2f1e-5b6a-4c7d-9e8f-0a1b2c3d4e5f', '100%', 20);
insert into found select 'percent', title, authors
  from public.catalog_search_books('8d3c2f1e-5b6a-4c7d-9e8f-0a1b2c3d4e5f', '%%', 20);
insert into found select 'short', title, authors
  from public.catalog_search_books('8d3c2f1e-5b6a-4c7d-9e8f-0a1b2c3d4e5f', 'c', 20);
reset role;

select results_eq(
  $$ select title, authors from found where name = 'title' $$,
  $$ values ('Cien años de soledad'::text, array['Gabriel García Márquez']::text[]) $$,
  'encuentra por título sin distinguir mayúsculas, con sus autores'
);
select results_eq(
  $$ select title from found where name = 'author' $$,
  $$ values ('Cien años de soledad'::text) $$,
  'encuentra por autor'
);
select results_eq(
  $$ select title from found where name = 'cartas' $$,
  $$ values ('Cartas 100% reales'::text), ('Cartas a un joven'::text) $$,
  'aprobados y Pendientes propios; nunca Pendientes ajenos ni borrados'
);
select results_eq(
  $$ select title from found where name = 'wildcard' $$,
  $$ values ('Cartas 100% reales'::text) $$,
  'el % del texto se busca literalmente'
);
select is((select count(*)::int from found where name = 'percent'), 0, 'solo comodines no encuentran nada');
select is((select count(*)::int from found where name = 'short'), 0, 'menos de 2 caracteres no busca');

select * from finish();
rollback;
