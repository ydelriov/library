-- pgTAP: `supabase test db` (proyecto local). Gemelo de tests/sql/catalog.test.ts (PGlite): RLS
-- por rol, unicidad de isbn13, server_seq y catalog_store_external_book.
-- Ids: UUID v5 de tests/fixtures/ids-cases.json (9789584271136, 9780306406157, Piedad Bonnett).
begin;
select plan(36);

select has_table('public', 'books', 'books existe');
select has_table('public', 'authors', 'authors existe');
select has_table('public', 'book_authors', 'book_authors existe');
select columns_are('public', 'books',
  array['id', 'isbn13', 'title', 'subtitle', 'publisher', 'published_year', 'page_count',
        'cover_url', 'language', 'source', 'moderation_status', 'created_by', 'created_at',
        'server_seq', 'deleted_at'],
  'books tiene las columnas del Catálogo');
select columns_are('public', 'authors', array['id', 'name'], 'authors: id y nombre');
select columns_are('public', 'book_authors', array['book_id', 'author_id', 'position'],
  'book_authors: Libro, autor y orden');
select has_trigger('public', 'books', 'books_assign_server_seq', 'trigger de server_seq en books');
select has_function('public', 'catalog_store_external_book', array['jsonb', 'jsonb'],
  'catalog_store_external_book existe');
select ok(
  (select bool_and(relrowsecurity) from pg_class
   where oid in ('public.books'::regclass, 'public.authors'::regclass, 'public.book_authors'::regclass)),
  'RLS activa en las tres tablas'
);
select ok(
  (select indexdef ~ 'UNIQUE INDEX .* WHERE \(isbn13 IS NOT NULL\)' from pg_indexes
   where schemaname = 'public' and indexname = 'books_isbn13_key'),
  'índice único parcial en books.isbn13'
);
select ok(
  not has_table_privilege('authenticated', 'public.books', 'insert, update, delete, truncate, references, trigger')
  and not has_table_privilege('authenticated', 'public.authors', 'insert, update, delete, truncate, references, trigger')
  and not has_table_privilege('authenticated', 'public.book_authors', 'insert, update, delete, truncate, references, trigger'),
  'authenticated no escribe el Catálogo'
);
select ok(
  not has_table_privilege('anon', 'public.books', 'select, insert, update, delete')
  and not has_table_privilege('anon', 'public.authors', 'select, insert, update, delete')
  and not has_table_privilege('anon', 'public.book_authors', 'select, insert, update, delete'),
  'anon no tiene privilegios sobre el Catálogo'
);
select ok(
  not has_function_privilege('authenticated', 'public.catalog_store_external_book(jsonb, jsonb)', 'execute')
  and not has_function_privilege('anon', 'public.catalog_store_external_book(jsonb, jsonb)', 'execute'),
  'solo service_role ejecuta catalog_store_external_book'
);

-- Datos de prueba como postgres.
insert into auth.users (id, aud, role) values
  ('11111111-1111-1111-1111-111111111111', 'authenticated', 'authenticated'),
  ('22222222-2222-2222-2222-222222222222', 'authenticated', 'authenticated');

-- catalog-lookup (service_role) guarda un Libro externo, y luego otra vez el mismo ISBN.
set local role service_role;
select results_eq(
  $$ select source, moderation_status from public.catalog_store_external_book(
       p_book => '{"id":"41149475-6937-55d4-8678-44aaea2d66b2","isbn13":"9789584271136","title":"Lo que no tiene nombre","publisher":"Alfaguara","published_year":2013,"page_count":136,"cover_url":"https://books.google.com/c.jpg","language":"es"}'::jsonb,
       p_authors => '[{"id":"cf305995-3f10-521f-a163-4f766705c5df","name":"Piedad Bonnett"}]'::jsonb) $$,
  $$ values ('external', 'approved') $$,
  'guarda el Libro externo aprobado'
);
select results_eq(
  $$ select title from public.catalog_store_external_book(
       p_book => '{"id":"41149475-6937-55d4-8678-44aaea2d66b2","isbn13":"9789584271136","title":"Otro"}'::jsonb,
       p_authors => '[]'::jsonb) $$,
  $$ values ('Lo que no tiene nombre') $$,
  'el mismo ISBN devuelve el existente sin tocarlo'
);
reset role;

select is((select count(*)::int from public.books), 1, 'un solo Libro por ISBN');
select results_eq(
  $$ select a.name, ba.position::int from public.book_authors ba join public.authors a on a.id = ba.author_id $$,
  $$ values ('Piedad Bonnett', 0) $$,
  'autores en orden'
);
select ok((select bool_and(server_seq > 0) from public.books), 'server_seq asignado por el trigger');

select throws_ok(
  $$ insert into public.books (id, isbn13, title, source)
     values (gen_random_uuid(), '9789584271136', 'Duplicado', 'community') $$,
  '23505', null, 'isbn13 repetido se rechaza'
);
select lives_ok(
  $$ insert into public.books (id, title, source) values (gen_random_uuid(), 'Sin ISBN A', 'community'),
                                                         (gen_random_uuid(), 'Sin ISBN B', 'community') $$,
  'varios Libros sin ISBN'
);
select throws_ok(
  $$ insert into public.books (id, title, source, cover_url)
     values (gen_random_uuid(), 'x', 'external', 'http://example.com/c.jpg') $$,
  '23514', null, 'portada sin https se rechaza'
);

-- Libros comunitarios pendientes: uno del Lector 1 y uno del Lector 2.
insert into public.books (id, isbn13, title, source, moderation_status, created_by) values
  ('4d2de942-0197-58c2-86cb-32585e3e96f4', '9780306406157', 'Propio', 'community', 'pending',
   '11111111-1111-1111-1111-111111111111'),
  (gen_random_uuid(), null, 'Ajeno', 'community', 'pending', '22222222-2222-2222-2222-222222222222');
delete from public.books where title in ('Sin ISBN A', 'Sin ISBN B');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
select results_eq(
  $$ select title from public.books order by title $$,
  $$ values ('Lo que no tiene nombre'), ('Propio') $$,
  'authenticated lee aprobados y propios, nunca pendientes ajenos'
);
select results_eq(
  $$ select name from public.authors $$,
  $$ values ('Piedad Bonnett') $$,
  'authenticated lee autores de Libros legibles'
);
select is((select count(*)::int from public.book_authors), 1, 'authenticated lee book_authors de Libros legibles');
select throws_ok(
  $$ insert into public.books (id, title, source, moderation_status)
     values (gen_random_uuid(), 'x', 'community', 'approved') $$,
  '42501', null, 'authenticated no crea Libros'
);
select throws_ok(
  $$ update public.books set moderation_status = 'approved' $$,
  '42501', null, 'authenticated no cambia moderation_status'
);
select throws_ok($$ delete from public.books $$, '42501', null, 'authenticated no borra Libros');
select throws_ok(
  $$ insert into public.authors (id, name) values (gen_random_uuid(), 'x') $$,
  '42501', null, 'authenticated no crea autores'
);
select throws_ok($$ delete from public.book_authors $$, '42501', null, 'authenticated no borra book_authors');
select throws_ok(
  $$ select * from public.catalog_store_external_book('{}'::jsonb, '[]'::jsonb) $$,
  '42501', null, 'authenticated no llama catalog_store_external_book'
);
reset role;

set local role anon;
select throws_ok($$ select * from public.books $$, '42501', null, 'anon no lee books');
reset role;

-- Un pendiente ajeno con el ISBN que una fuente externa conoce: se aprueba con los datos externos.
insert into public.books (id, isbn13, title, source, moderation_status, created_by) values
  ('ca47ee66-e3d3-585a-b0b8-62f642b9fa46', '9788437604947', 'Pendiente ajeno', 'community',
   'pending', '22222222-2222-2222-2222-222222222222');
set local role service_role;
select results_eq(
  $$ select id, title, source, moderation_status from public.catalog_store_external_book(
       p_book => '{"id":"ca47ee66-e3d3-585a-b0b8-62f642b9fa46","isbn13":"9788437604947","title":"Cien años de soledad"}'::jsonb,
       p_authors => '[{"id":"729d6bab-e6a5-5887-b0f2-cb54fcdd091c","name":"Gabriel García Márquez"}]'::jsonb) $$,
  $$ values ('ca47ee66-e3d3-585a-b0b8-62f642b9fa46'::uuid, 'Cien años de soledad', 'external', 'approved') $$,
  'un pendiente ajeno con ese ISBN se aprueba con los datos externos'
);
reset role;

-- Un Libro borrado (retiro del fundador) no se revive y nadie lo lee.
update public.books set deleted_at = now() where isbn13 = '9789584271136';
set local role service_role;
select results_eq(
  $$ select title, deleted_at is not null from public.catalog_store_external_book(
       p_book => '{"id":"41149475-6937-55d4-8678-44aaea2d66b2","isbn13":"9789584271136","title":"Revivido"}'::jsonb,
       p_authors => '[]'::jsonb) $$,
  $$ values ('Lo que no tiene nombre', true) $$,
  'un Libro borrado no se revive'
);
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
select results_eq(
  $$ select title from public.books order by title $$,
  $$ values ('Cien años de soledad'), ('Propio') $$,
  'un Libro borrado no se lee'
);
select results_eq(
  $$ select name from public.authors $$,
  $$ values ('Gabriel García Márquez') $$,
  'los autores de un Libro borrado no se leen'
);
reset role;

-- Borrar al creador conserva su Libro comunitario sin dueño.
delete from auth.users where id = '11111111-1111-1111-1111-111111111111';
select ok(
  (select created_by is null from public.books where title = 'Propio'),
  'borrar el usuario deja created_by en null'
);

select * from finish();
rollback;
