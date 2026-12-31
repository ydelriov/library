-- pgTAP: `supabase test db` (proyecto local). Gemelo de tests/sql/community-books.test.ts (PGlite):
-- catalog_submit_community_book (Pendiente del creador, idempotencia, ISBN existente devuelto sin
-- tocar, Pendiente ajeno oculto), la RLS de un Libro comunitario Pendiente para otro Lector y el
-- bucket covers.
-- Ids: UUID v5 de src/domain/ids.ts.
--   Libro 9786287641013 = 21e40ed4-41f9-5204-bf8f-3df128377764
--   Libro 9789584271136 = 41149475-6937-55d4-8678-44aaea2d66b2
--   Autor «Ana Pérez»   = f31e0b0d-cecc-5852-ba69-c1eea9f5391b
begin;
select plan(27);

select has_function('public', 'catalog_submit_community_book', array['uuid', 'jsonb', 'jsonb'],
  'catalog_submit_community_book existe');
select ok(
  has_function_privilege('service_role', 'public.catalog_submit_community_book(uuid, jsonb, jsonb)', 'execute')
  and not has_function_privilege('authenticated', 'public.catalog_submit_community_book(uuid, jsonb, jsonb)', 'execute')
  and not has_function_privilege('anon', 'public.catalog_submit_community_book(uuid, jsonb, jsonb)', 'execute'),
  'solo service_role guarda Libros comunitarios'
);
select ok(
  (select prosecdef and proconfig @> array['search_path=""']
   from pg_proc where oid = 'public.catalog_submit_community_book(uuid, jsonb, jsonb)'::regprocedure),
  'catalog_submit_community_book es security definer con search_path vacío'
);
select results_eq(
  $$ select public, allowed_mime_types from storage.buckets where id = 'covers' $$,
  $$ values (false, array['image/jpeg']) $$,
  'el bucket covers es privado y solo JPEG'
);

-- Datos de prueba como postgres.
insert into auth.users (id, aud, role) values
  ('8d3c2f1e-5b6a-4c7d-9e8f-0a1b2c3d4e5f', 'authenticated', 'authenticated'),
  ('0f9e8d7c-6b5a-4938-8271-605f4e3d2c1b', 'authenticated', 'authenticated');
insert into public.books (id, isbn13, title, source, moderation_status) values
  ('41149475-6937-55d4-8678-44aaea2d66b2', '9789584271136', 'Lo que no tiene nombre', 'external', 'approved');

create temporary table submitted (name text primary key, answer jsonb);
grant all on submitted to authenticated, service_role;
create temporary table book_json as select
  '{"id":"21e40ed4-41f9-5204-bf8f-3df128377764","isbn13":"9786287641013","title":"Cartas a un joven",
    "publisher":"Editorial Local","published_year":null,"page_count":210,"cover_url":null}'::jsonb as book,
  '[{"id":"f31e0b0d-cecc-5852-ba69-c1eea9f5391b","name":"Ana Pérez"}]'::jsonb as authors;
grant select on book_json to service_role;

-- Como book-submit (service_role) para el Lector 1.
set local role service_role;
insert into submitted select 'first', public.catalog_submit_community_book(
  '8d3c2f1e-5b6a-4c7d-9e8f-0a1b2c3d4e5f', book, authors) from book_json;
insert into submitted select 'again', public.catalog_submit_community_book(
  '8d3c2f1e-5b6a-4c7d-9e8f-0a1b2c3d4e5f', book, authors) from book_json;
insert into submitted select 'other', public.catalog_submit_community_book(
  '0f9e8d7c-6b5a-4938-8271-605f4e3d2c1b', book || '{"title":"Otra versión"}', authors) from book_json;
insert into submitted select 'approved', public.catalog_submit_community_book(
  '8d3c2f1e-5b6a-4c7d-9e8f-0a1b2c3d4e5f',
  '{"id":"41149475-6937-55d4-8678-44aaea2d66b2","isbn13":"9789584271136","title":"Cambiado"}', authors)
  from book_json;
reset role;

select is((select answer ->> 'status' from submitted where name = 'first'), 'stored', 'guarda el Libro');
select results_eq(
  $$ select source, moderation_status, created_by::text, title from public.books
     where id = '21e40ed4-41f9-5204-bf8f-3df128377764' $$,
  $$ values ('community', 'pending', '8d3c2f1e-5b6a-4c7d-9e8f-0a1b2c3d4e5f', 'Cartas a un joven') $$,
  'comunitario, Pendiente y creado por el Lector'
);
select is(
  (select answer -> 'book' -> 'authors' from submitted where name = 'first'),
  '["Ana Pérez"]'::jsonb,
  'con sus autores'
);
select is(
  (select answer from submitted where name = 'again'),
  (select answer from submitted where name = 'first'),
  'reenviar el mismo submit devuelve lo mismo'
);
select is((select answer from submitted where name = 'other'), '{"status":"in_review"}'::jsonb,
  'el Pendiente ajeno con ese ISBN no se revela: espera su revisión');
select is(
  (select title from public.books where id = '21e40ed4-41f9-5204-bf8f-3df128377764'),
  'Cartas a un joven',
  'ni se modifica'
);
select is((select answer -> 'book' ->> 'title' from submitted where name = 'approved'), 'Lo que no tiene nombre',
  'un ISBN ya aprobado devuelve el existente');
select is(
  (select title from public.books where id = '41149475-6937-55d4-8678-44aaea2d66b2'),
  'Lo que no tiene nombre',
  'sin modificarlo'
);
select throws_ok(
  $$ select public.catalog_submit_community_book('8d3c2f1e-5b6a-4c7d-9e8f-0a1b2c3d4e5f',
       '{"id":"0190f5b4-0000-7000-8000-000000000001","isbn13":"9786287641013","title":"x"}',
       '[{"id":"f31e0b0d-cecc-5852-ba69-c1eea9f5391b","name":"Ana Pérez"}]') $$,
  '22023', 'invalid_id', 'con ISBN, el id debe ser su UUID v5'
);
select throws_ok(
  $$ select public.catalog_submit_community_book('8d3c2f1e-5b6a-4c7d-9e8f-0a1b2c3d4e5f',
       '{"id":"21e40ed4-41f9-5204-bf8f-3df128377764","isbn13":null,"title":"x"}',
       '[{"id":"f31e0b0d-cecc-5852-ba69-c1eea9f5391b","name":"Ana Pérez"}]') $$,
  '22023', 'invalid_id', 'sin ISBN, solo un UUID v7'
);
select throws_ok(
  $$ select public.catalog_submit_community_book('8d3c2f1e-5b6a-4c7d-9e8f-0a1b2c3d4e5f',
       '{"id":"0190f5b4-0000-7000-8000-000000000001","isbn13":null,"title":"x"}', '[]') $$,
  '22023', 'invalid_authors', 'al menos un autor'
);

-- Sin ISBN, el id de otro Lector; un Libro retirado.
set local role service_role;
select is(
  public.catalog_submit_community_book('8d3c2f1e-5b6a-4c7d-9e8f-0a1b2c3d4e5f',
    '{"id":"0190f5b4-0000-7000-8000-0000000000aa","isbn13":null,"title":"Mío"}',
    '[{"id":"f31e0b0d-cecc-5852-ba69-c1eea9f5391b","name":"Ana Pérez"}]') ->> 'status',
  'stored', 'sin ISBN guarda el UUID v7'
);
select is(
  public.catalog_submit_community_book('0f9e8d7c-6b5a-4938-8271-605f4e3d2c1b',
    '{"id":"0190f5b4-0000-7000-8000-0000000000aa","isbn13":null,"title":"Robado"}',
    '[{"id":"f31e0b0d-cecc-5852-ba69-c1eea9f5391b","name":"Ana Pérez"}]'),
  '{"status":"id_taken"}'::jsonb, 'sin ISBN, el id de otro Lector es id_taken'
);
reset role;
update public.books set deleted_at = now() where id = '41149475-6937-55d4-8678-44aaea2d66b2';
set local role service_role;
select is(
  public.catalog_submit_community_book('8d3c2f1e-5b6a-4c7d-9e8f-0a1b2c3d4e5f',
    '{"id":"41149475-6937-55d4-8678-44aaea2d66b2","isbn13":"9789584271136","title":"x"}',
    '[{"id":"f31e0b0d-cecc-5852-ba69-c1eea9f5391b","name":"Ana Pérez"}]'),
  '{"status":"hidden"}'::jsonb, 'un Libro retirado con ese ISBN no se revela (hidden)'
);
reset role;
update public.books set deleted_at = null where id = '41149475-6937-55d4-8678-44aaea2d66b2';

-- Como el Lector 2: no ve el Pendiente ajeno, ni por consulta directa ni sus autores.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"0f9e8d7c-6b5a-4938-8271-605f4e3d2c1b","role":"authenticated"}', true);
select is_empty(
  $$ select id from public.books where isbn13 = '9786287641013' $$,
  'otro Lector no ve el Libro comunitario Pendiente'
);
select is_empty(
  $$ select * from public.book_authors where book_id = '21e40ed4-41f9-5204-bf8f-3df128377764' $$,
  'ni sus autores'
);
select throws_ok(
  $$ insert into storage.objects (bucket_id, name) values ('covers', '21e40ed4-41f9-5204-bf8f-3df128377764.jpg') $$,
  '42501', null, 'ni sube su portada'
);

-- Como el Lector 1 (creador): lo ve y sube su portada.
select set_config('request.jwt.claims', '{"sub":"8d3c2f1e-5b6a-4c7d-9e8f-0a1b2c3d4e5f","role":"authenticated"}', true);
select results_eq(
  $$ select id::text from public.books where isbn13 = '9786287641013' $$,
  $$ values ('21e40ed4-41f9-5204-bf8f-3df128377764') $$,
  'el creador ve su Libro Pendiente'
);
select lives_ok(
  $$ insert into storage.objects (bucket_id, name) values ('covers', '21e40ed4-41f9-5204-bf8f-3df128377764.jpg') $$,
  'el creador sube la portada de su Libro Pendiente'
);
select throws_ok(
  $$ insert into storage.objects (bucket_id, name) values ('covers', '41149475-6937-55d4-8678-44aaea2d66b2.jpg') $$,
  '42501', null, 'nadie sube la portada de un Libro aprobado'
);
select results_eq(
  $$ with changed as (
       update storage.objects set name = name
       where bucket_id = 'covers' and name = '21e40ed4-41f9-5204-bf8f-3df128377764.jpg' returning 1)
     select count(*)::int from changed $$,
  $$ values (1) $$,
  'el creador reemplaza la portada de su Libro Pendiente (covers_update_own_pending)'
);

-- El Lector 2 no ve la portada del Pendiente ajeno.
select set_config('request.jwt.claims', '{"sub":"0f9e8d7c-6b5a-4938-8271-605f4e3d2c1b","role":"authenticated"}', true);
select is_empty(
  $$ select name from storage.objects where bucket_id = 'covers' $$,
  'la portada del Pendiente ajeno se lee con la regla de su fila de books'
);
select results_eq(
  $$ with changed as (
       update storage.objects set name = name
       where bucket_id = 'covers' and name = '21e40ed4-41f9-5204-bf8f-3df128377764.jpg' returning 1)
     select count(*)::int from changed $$,
  $$ values (0) $$,
  'otro Lector no reemplaza esa portada'
);

select * from finish();
rollback;
