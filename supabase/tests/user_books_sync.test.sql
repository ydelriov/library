-- pgTAP: `supabase test db` (proyecto local). Gemelo de tests/sql/user-books-sync.test.ts (PGlite):
-- user_books, RLS, app_config, sync_push (LWW por columna, idempotencia, user_id forzado, borrado
-- pegajoso, versión vieja, cuenta borrada, errores permanentes), Prestado (Historia 3.1:
-- loaned_to y loaned_since, migración 20270103000000_loans.sql) y la lectura de books por
-- user_books.
-- Ids: UUID v5 de tests/fixtures/ids-cases.json y src/domain/ids.ts (userBookId).
--   Libro 9789584271136 = 41149475-6937-55d4-8678-44aaea2d66b2
--   Libro 9780306406157 = 4d2de942-0197-58c2-86cb-32585e3e96f4
--   Libro 9788437604947 = ca47ee66-e3d3-585a-b0b8-62f642b9fa46
begin;
select plan(56);

select has_table('public', 'user_books', 'user_books existe');
select has_table('public', 'app_config', 'app_config existe');
select columns_are('public', 'user_books',
  array['id', 'user_id', 'book_id', 'status', 'created_at', 'client_updated_at', 'field_clock',
        'server_seq', 'deleted_at', 'loaned_to', 'loaned_since'],
  'user_books tiene las columnas comunes, book_id, status y Prestado');
select has_trigger('public', 'user_books', 'user_books_assign_server_seq', 'trigger de server_seq en user_books');
select has_function('public', 'sync_push', array['integer', 'jsonb'], 'sync_push existe');
select ok(
  (select bool_and(relrowsecurity) from pg_class
   where oid in ('public.user_books'::regclass, 'public.app_config'::regclass)),
  'RLS activa en user_books y app_config'
);
select ok(
  not has_table_privilege('authenticated', 'public.user_books', 'insert, update, delete, truncate, references, trigger')
  and has_table_privilege('authenticated', 'public.user_books', 'select')
  and not has_table_privilege('anon', 'public.user_books', 'select, insert, update, delete'),
  'authenticated solo lee user_books; anon nada'
);
select ok(
  not has_table_privilege('authenticated', 'public.app_config', 'insert, update, delete, truncate, references, trigger')
  and has_table_privilege('authenticated', 'public.app_config', 'select')
  and not has_table_privilege('anon', 'public.app_config', 'select'),
  'app_config es de solo lectura para authenticated'
);
select ok(
  has_function_privilege('authenticated', 'public.sync_push(integer, jsonb)', 'execute')
  and not has_function_privilege('anon', 'public.sync_push(integer, jsonb)', 'execute')
  and not has_function_privilege('authenticated', 'public.sync_apply_user_book(uuid, jsonb)', 'execute')
  and not has_function_privilege('authenticated', 'public.sync_entry_status(jsonb)', 'execute'),
  'solo authenticated ejecuta sync_push; sus funciones internas, nadie'
);
select ok(
  (select prosecdef and proconfig @> array['search_path=""']
   from pg_proc where oid = 'public.sync_push(integer, jsonb)'::regprocedure),
  'sync_push es security definer con search_path vacío'
);
select results_eq(
  $$ select min_supported_version from public.app_config $$,
  $$ values (1) $$,
  'app_config tiene una fila con min_supported_version = 1'
);
select throws_ok(
  $$ insert into public.app_config (id) values (2) $$,
  '23514', null, 'app_config admite una sola fila'
);
select is(
  extensions.uuid_generate_v5('5951e64e-367e-40eb-ac52-dedc480f62be'::uuid,
    '8d3c2f1e-5b6a-4c7d-9e8f-0a1b2c3d4e5f:41149475-6937-55d4-8678-44aaea2d66b2'),
  '623ea0ab-d171-51f2-87ee-34fb3da4c8a7'::uuid,
  'el UUID v5 coincide con tests/fixtures/ids-cases.json'
);

-- Datos de prueba como postgres.
insert into auth.users (id, aud, role) values
  ('8d3c2f1e-5b6a-4c7d-9e8f-0a1b2c3d4e5f', 'authenticated', 'authenticated'),
  ('0f9e8d7c-6b5a-4938-8271-605f4e3d2c1b', 'authenticated', 'authenticated');
insert into public.books (id, isbn13, title, source, moderation_status, created_by) values
  ('41149475-6937-55d4-8678-44aaea2d66b2', '9789584271136', 'Lo que no tiene nombre', 'external', 'approved', null),
  ('4d2de942-0197-58c2-86cb-32585e3e96f4', '9780306406157', 'Otro libro', 'external', 'approved', null),
  ('ca47ee66-e3d3-585a-b0b8-62f642b9fa46', '9788437604947', 'Pendiente ajeno', 'community', 'pending',
   '0f9e8d7c-6b5a-4938-8271-605f4e3d2c1b');

-- Entradas de prueba. Lectores e ids de fila de tests/fixtures/ids-cases.json (userBooks): el
-- servidor exige que una fila nueva tenga el UUID v5 de user_id + book_id.
create temporary table entries (name text primary key, entry jsonb not null);
insert into entries values
  ('created', '{"seq":1,"table":"user_books","row_id":"623ea0ab-d171-51f2-87ee-34fb3da4c8a7","op":"upsert",
     "columns":{"user_id":"0f9e8d7c-6b5a-4938-8271-605f4e3d2c1b","book_id":"41149475-6937-55d4-8678-44aaea2d66b2","created_at":"2026-06-01T10:00:00.000Z","status":"want"},
     "field_clock":{"user_id":"2026-06-01T10:00:00.000Z","book_id":"2026-06-01T10:00:00.000Z","created_at":"2026-06-01T10:00:00.000Z","status":"2026-06-01T10:00:00.000Z"}}'),
  ('own_t2', '{"seq":2,"table":"user_books","row_id":"623ea0ab-d171-51f2-87ee-34fb3da4c8a7","op":"upsert",
     "columns":{"status":"own"},"field_clock":{"status":"2026-06-01T10:05:00.000Z"}}'),
  ('read_t3', '{"seq":3,"table":"user_books","row_id":"623ea0ab-d171-51f2-87ee-34fb3da4c8a7","op":"upsert",
     "columns":{"status":"read"},"field_clock":{"status":"2026-06-01T10:10:00.000Z"}}'),
  ('abandoned_t2', '{"seq":7,"table":"user_books","row_id":"623ea0ab-d171-51f2-87ee-34fb3da4c8a7","op":"upsert",
     "columns":{"status":"abandoned"},"field_clock":{"status":"2026-06-01T10:05:00.000Z"}}'),
  ('delete_t4', '{"seq":8,"table":"user_books","row_id":"623ea0ab-d171-51f2-87ee-34fb3da4c8a7","op":"delete",
     "columns":{"deleted_at":"2026-06-01T10:15:00.000Z"},"field_clock":{"deleted_at":"2026-06-01T10:15:00.000Z"}}'),
  ('upsert_undelete', '{"seq":9,"table":"user_books","row_id":"623ea0ab-d171-51f2-87ee-34fb3da4c8a7","op":"upsert",
     "columns":{"status":"own","deleted_at":null},"field_clock":{"status":"2026-06-01T10:20:00.000Z","deleted_at":"2026-06-01T10:20:00.000Z"}}'),
  ('restore_t5', '{"seq":10,"table":"user_books","row_id":"623ea0ab-d171-51f2-87ee-34fb3da4c8a7","op":"restore",
     "columns":{"status":"want","deleted_at":null},"field_clock":{"status":"2026-06-01T10:25:00.000Z","deleted_at":"2026-06-01T10:25:00.000Z"}}'),
  ('bad_status', '{"seq":11,"table":"user_books","row_id":"0ebbb41f-2c30-5579-9f88-7ab33314e9b9","op":"upsert",
     "columns":{"book_id":"4d2de942-0197-58c2-86cb-32585e3e96f4","status":"lost"},
     "field_clock":{"book_id":"2026-06-01T10:00:00.000Z","status":"2026-06-01T10:00:00.000Z"}}'),
  ('missing_book', '{"seq":12,"table":"user_books","row_id":"aaaaaaaa-0000-5000-8000-000000000003","op":"upsert",
     "columns":{"book_id":"99999999-9999-4999-8999-999999999999","status":"want"},
     "field_clock":{"book_id":"2026-06-01T10:00:00.000Z","status":"2026-06-01T10:00:00.000Z"}}'),
  ('pending_other', '{"seq":13,"table":"user_books","row_id":"aaaaaaaa-0000-5000-8000-000000000004","op":"upsert",
     "columns":{"book_id":"ca47ee66-e3d3-585a-b0b8-62f642b9fa46","status":"want"},
     "field_clock":{"book_id":"2026-06-01T10:00:00.000Z","status":"2026-06-01T10:00:00.000Z"}}'),
  ('unknown_column', '{"seq":14,"table":"user_books","row_id":"623ea0ab-d171-51f2-87ee-34fb3da4c8a7","op":"upsert",
     "columns":{"pages":3},"field_clock":{"pages":"2026-06-01T10:00:00.000Z"}}'),
  ('wrong_id', '{"seq":16,"table":"user_books","row_id":"b772a921-05cf-5a80-8ed6-d51a559e8241","op":"upsert",
     "columns":{"book_id":"41149475-6937-55d4-8678-44aaea2d66b2","status":"want"},
     "field_clock":{"book_id":"2026-06-01T10:00:00.000Z","status":"2026-06-01T10:00:00.000Z"}}'),
  ('tie_other_value', '{"seq":17,"table":"user_books","row_id":"623ea0ab-d171-51f2-87ee-34fb3da4c8a7","op":"upsert",
     "columns":{"status":"abandoned"},"field_clock":{"status":"2026-06-01T10:25:00.000Z"}}'),
  ('future', '{"seq":18,"table":"user_books","row_id":"623ea0ab-d171-51f2-87ee-34fb3da4c8a7","op":"upsert",
     "columns":{"status":"reading"},"field_clock":{"status":"2099-01-01T00:00:00.000Z"}}'),
  ('other_book_ok', '{"seq":15,"table":"user_books","row_id":"0ebbb41f-2c30-5579-9f88-7ab33314e9b9","op":"upsert",
     "columns":{"book_id":"4d2de942-0197-58c2-86cb-32585e3e96f4","status":"own"},
     "field_clock":{"book_id":"2026-06-01T10:00:00.000Z","status":"2026-06-01T10:00:00.000Z"}}'),
  ('loan_ana', '{"seq":20,"table":"user_books","row_id":"0ebbb41f-2c30-5579-9f88-7ab33314e9b9","op":"upsert",
     "columns":{"loaned_to":"Ana","loaned_since":"2026-05-30"},
     "field_clock":{"loaned_to":"2026-06-01T11:00:00.000Z","loaned_since":"2026-06-01T11:00:00.000Z"}}'),
  ('loan_empty', '{"seq":21,"table":"user_books","row_id":"0ebbb41f-2c30-5579-9f88-7ab33314e9b9","op":"upsert",
     "columns":{"loaned_to":"","loaned_since":"2026-05-30"},
     "field_clock":{"loaned_to":"2026-06-01T11:01:00.000Z","loaned_since":"2026-06-01T11:01:00.000Z"}}'),
  ('loan_half', '{"seq":22,"table":"user_books","row_id":"0ebbb41f-2c30-5579-9f88-7ab33314e9b9","op":"upsert",
     "columns":{"loaned_to":"Ana","loaned_since":null},
     "field_clock":{"loaned_to":"2026-06-01T11:01:00.000Z","loaned_since":"2026-06-01T11:01:00.000Z"}}'),
  ('loan_alone', '{"seq":23,"table":"user_books","row_id":"0ebbb41f-2c30-5579-9f88-7ab33314e9b9","op":"upsert",
     "columns":{"loaned_to":"Ana"},"field_clock":{"loaned_to":"2026-06-01T11:01:00.000Z"}}'),
  ('loan_future', '{"seq":24,"table":"user_books","row_id":"0ebbb41f-2c30-5579-9f88-7ab33314e9b9","op":"upsert",
     "columns":{"loaned_to":"Ana","loaned_since":"2999-01-01"},
     "field_clock":{"loaned_to":"2026-06-01T11:01:00.000Z","loaned_since":"2026-06-01T11:01:00.000Z"}}'),
  ('loan_spaces', '{"seq":26,"table":"user_books","row_id":"0ebbb41f-2c30-5579-9f88-7ab33314e9b9","op":"upsert",
     "columns":{"loaned_to":"Ana  María","loaned_since":"2026-05-30"},
     "field_clock":{"loaned_to":"2026-06-01T11:01:00.000Z","loaned_since":"2026-06-01T11:01:00.000Z"}}'),
  ('loan_luis', '{"seq":28,"table":"user_books","row_id":"0ebbb41f-2c30-5579-9f88-7ab33314e9b9","op":"upsert",
     "columns":{"loaned_to":"Luis","loaned_since":"2026-05-30"},
     "field_clock":{"loaned_to":"2026-06-01T11:10:00.000Z","loaned_since":"2026-06-01T11:10:00.000Z"}}'),
  ('own_old_app', '{"seq":27,"table":"user_books","row_id":"0ebbb41f-2c30-5579-9f88-7ab33314e9b9","op":"upsert",
     "columns":{"status":"own"},"field_clock":{"status":"2026-06-01T11:08:00.000Z"}}'),
  ('abandoned_old_app', '{"seq":29,"table":"user_books","row_id":"0ebbb41f-2c30-5579-9f88-7ab33314e9b9","op":"upsert",
     "columns":{"status":"abandoned"},"field_clock":{"status":"2026-06-01T11:25:00.000Z"}}'),
  ('want_clears_loan', '{"seq":25,"table":"user_books","row_id":"0ebbb41f-2c30-5579-9f88-7ab33314e9b9","op":"upsert",
     "columns":{"status":"want","loaned_to":null,"loaned_since":null},
     "field_clock":{"status":"2026-06-01T11:05:00.000Z","loaned_to":"2026-06-01T11:05:00.000Z","loaned_since":"2026-06-01T11:05:00.000Z"}}');
grant select on entries to authenticated;

-- Como el Lector 1.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"8d3c2f1e-5b6a-4c7d-9e8f-0a1b2c3d4e5f","role":"authenticated"}', true);

select is(
  public.sync_push(1, (select jsonb_build_array(entry) from entries where name = 'created')),
  '{"results":[{"seq":1,"status":"applied"}]}'::jsonb,
  'crea la fila'
);
select results_eq(
  $$ select user_id::text, status from public.user_books $$,
  $$ values ('8d3c2f1e-5b6a-4c7d-9e8f-0a1b2c3d4e5f', 'want') $$,
  'user_id es auth.uid(), no el que manda el cliente'
);
select is(
  (select field_clock from public.user_books),
  '{"book_id":"2026-06-01T10:00:00.000Z","created_at":"2026-06-01T10:00:00.000Z","status":"2026-06-01T10:00:00.000Z"}'::jsonb,
  'guarda el reloj de cada columna'
);

-- Idempotencia: el mismo lote dos veces.
create temporary table first_push as
  select public.sync_push(1, (select jsonb_agg(entry order by name) from entries where name in ('created', 'own_t2', 'read_t3'))) as r;
create temporary table first_row as select * from public.user_books;
select is(
  public.sync_push(1, (select jsonb_agg(entry order by name) from entries where name in ('created', 'own_t2', 'read_t3'))),
  (select r from first_push),
  'el mismo lote dos veces devuelve lo mismo'
);
select is(
  (select r from first_push),
  '{"results":[{"seq":1,"status":"stale"},{"seq":2,"status":"stale"},{"seq":3,"status":"applied"}]}'::jsonb,
  'resultados por entrada en orden de seq'
);
select results_eq(
  $$ select status, server_seq, field_clock from public.user_books $$,
  $$ select status, server_seq, field_clock from first_row $$,
  'el mismo lote dos veces deja la misma fila (sin nuevo server_seq)'
);

-- LWW: un reloj más viejo no se aplica.
select is(
  public.sync_push(1, (select jsonb_build_array(entry) from entries where name = 'abandoned_t2')),
  '{"results":[{"seq":7,"status":"stale"}]}'::jsonb,
  'un reloj más viejo es stale'
);
select is((select status from public.user_books), 'read', 'el Estado más nuevo se conserva');

-- Borrado pegajoso.
select is(
  public.sync_push(1, (select jsonb_build_array(entry) from entries where name = 'delete_t4')),
  '{"results":[{"seq":8,"status":"applied"}]}'::jsonb,
  'delete aplica deleted_at'
);
select is(
  public.sync_push(1, (select jsonb_build_array(entry) from entries where name = 'upsert_undelete')),
  '{"results":[{"seq":9,"status":"rejected","code":"invalid_entry"}]}'::jsonb,
  'un upsert no puede quitar deleted_at'
);
select ok((select deleted_at is not null from public.user_books), 'la fila sigue borrada');
select is(
  public.sync_push(1, (select jsonb_build_array(entry) from entries where name = 'restore_t5')),
  '{"results":[{"seq":10,"status":"applied"}]}'::jsonb,
  'restore la devuelve'
);
select results_eq(
  $$ select status, deleted_at is null from public.user_books $$,
  $$ values ('want', true) $$,
  'restaurada con su Estado'
);

-- Empate de reloj: gana el valor guardado; la entrada con otro valor es stale.
select is(
  public.sync_push(1, (select jsonb_build_array(entry) from entries where name = 'tie_other_value')),
  '{"results":[{"seq":17,"status":"stale"}]}'::jsonb,
  'empate con otro valor: stale'
);
select is(
  public.sync_push(1, (select jsonb_build_array(entry) from entries where name = 'restore_t5')),
  '{"results":[{"seq":10,"status":"applied"}]}'::jsonb,
  'empate con el mismo valor: applied'
);
select is((select status from public.user_books where id = '623ea0ab-d171-51f2-87ee-34fb3da4c8a7'), 'want',
  'el empate conserva el valor guardado');

-- Id que no es el UUID v5 de user_id + book_id.
select is(
  public.sync_push(1, (select jsonb_build_array(entry) from entries where name = 'wrong_id')),
  '{"results":[{"seq":16,"status":"rejected","code":"forbidden"}]}'::jsonb,
  'fila nueva con un id ajeno: forbidden'
);

-- Un reloj del futuro se limita a 5 minutos desde ahora.
select is(
  public.sync_push(1, (select jsonb_build_array(entry) from entries where name = 'future')),
  '{"results":[{"seq":18,"status":"applied"}]}'::jsonb,
  'un reloj del futuro se aplica'
);
select ok(
  (select (field_clock ->> 'status')::timestamptz <= now() + interval '5 minutes'
     and client_updated_at <= now() + interval '5 minutes'
   from public.user_books where id = '623ea0ab-d171-51f2-87ee-34fb3da4c8a7'),
  'pero su reloj se guarda como máximo 5 minutos en el futuro'
);

-- Errores permanentes: cada uno con su código, sin detener el resto.
select is(
  public.sync_push(1, (select jsonb_agg(entry) from entries
    where name in ('bad_status', 'missing_book', 'pending_other', 'unknown_column', 'other_book_ok'))),
  '{"results":[
     {"seq":11,"status":"rejected","code":"invalid_value"},
     {"seq":12,"status":"rejected","code":"book_not_found"},
     {"seq":13,"status":"rejected","code":"book_not_found"},
     {"seq":14,"status":"rejected","code":"unknown_column"},
     {"seq":15,"status":"applied"}]}'::jsonb,
  'errores permanentes por entrada; el resto se aplica'
);
select is((select count(*)::int from public.user_books), 2, 'solo las entradas válidas crean filas');

-- Prestado (Historia 3.1): las dos columnas juntas, con su reloj; quitarlo al pasar a Quiero.
select is(
  public.sync_push(2, (select jsonb_build_array(entry) from entries where name = 'loan_ana')),
  '{"results":[{"seq":20,"status":"applied"}]}'::jsonb,
  'marca el Prestado'
);
select results_eq(
  $$ select loaned_to, loaned_since from public.user_books where id = '0ebbb41f-2c30-5579-9f88-7ab33314e9b9' $$,
  $$ values ('Ana'::text, '2026-05-30'::date) $$,
  'guarda a quién y desde cuándo'
);
select is(
  public.sync_push(2, (select jsonb_agg(entry) from entries
    where name in ('loan_empty', 'loan_half', 'loan_alone', 'loan_future'))),
  '{"results":[
     {"seq":21,"status":"rejected","code":"invalid_value"},
     {"seq":22,"status":"rejected","code":"invalid_value"},
     {"seq":23,"status":"rejected","code":"invalid_entry"},
     {"seq":24,"status":"rejected","code":"invalid_value"}]}'::jsonb,
  'un Prestado inválido se rechaza: nombre vacío, una columna sin la otra, fecha futura'
);
select is(
  public.sync_push(2, (select jsonb_build_array(entry) from entries where name = 'want_clears_loan')),
  '{"results":[{"seq":25,"status":"applied"}]}'::jsonb,
  'Estado y Prestado en una sola entrada'
);
select results_eq(
  $$ select status, loaned_to, loaned_since from public.user_books where id = '0ebbb41f-2c30-5579-9f88-7ab33314e9b9' $$,
  $$ values ('want'::text, null::text, null::date) $$,
  'pasar a Quiero quita el Prestado'
);
select is(
  public.sync_push(2, (select jsonb_build_array(entry) from entries where name = 'loan_spaces')),
  '{"results":[{"seq":26,"status":"rejected","code":"invalid_value"}]}'::jsonb,
  'un nombre con espacios seguidos se rechaza'
);
-- Invariante: una app vieja (protocolo 1) que pasa a Abandonado no deja el Prestado.
select is(
  public.sync_push(1, (select jsonb_agg(entry) from entries where name in ('own_old_app', 'loan_luis', 'abandoned_old_app'))),
  '{"results":[{"seq":27,"status":"stale"},{"seq":28,"status":"stale"},{"seq":29,"status":"applied"}]}'::jsonb,
  'una app vieja pasa a Abandonado un Libro Prestado'
);
select results_eq(
  $$ select status, loaned_to, loaned_since from public.user_books where id = '0ebbb41f-2c30-5579-9f88-7ab33314e9b9' $$,
  $$ values ('abandoned'::text, null::text, null::date) $$,
  'en Abandonado nunca queda un Prestado'
);
select ok(
  (select field_clock ->> 'loaned_to' = '2026-06-01T11:25:00.000Z'
   from public.user_books where id = '0ebbb41f-2c30-5579-9f88-7ab33314e9b9'),
  'el Prestado quitado toma el reloj del Estado'
);

-- Escritura directa: nunca.
select throws_ok(
  $$ update public.user_books set status = 'read' $$,
  '42501', null, 'authenticated no actualiza user_books directo'
);
select throws_ok(
  $$ insert into public.user_books (id, user_id, book_id, status)
     values (gen_random_uuid(), '8d3c2f1e-5b6a-4c7d-9e8f-0a1b2c3d4e5f', '4d2de942-0197-58c2-86cb-32585e3e96f4', 'want') $$,
  '42501', null, 'authenticated no inserta en user_books directo'
);
select throws_ok($$ delete from public.user_books $$, '42501', null, 'authenticated no borra user_books');
select throws_ok(
  $$ update public.app_config set min_supported_version = 9 $$,
  '42501', null, 'authenticated no cambia app_config'
);
reset role;

-- El Lector 2 no ve ni toca las filas del Lector 1.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"0f9e8d7c-6b5a-4938-8271-605f4e3d2c1b","role":"authenticated"}', true);
select is((select count(*)::int from public.user_books), 0, 'otro Lector no lee user_books ajenos');
select is(
  public.sync_push(1, (select jsonb_build_array(entry) from entries where name = 'read_t3')),
  '{"results":[{"seq":3,"status":"rejected","code":"forbidden"}]}'::jsonb,
  'otro Lector no escribe una fila ajena'
);
reset role;

-- books: el Lector lee los Libros de su Biblioteca aunque dejen de estar aprobados.
update public.books set moderation_status = 'rejected'
where id in ('41149475-6937-55d4-8678-44aaea2d66b2', 'ca47ee66-e3d3-585a-b0b8-62f642b9fa46');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"8d3c2f1e-5b6a-4c7d-9e8f-0a1b2c3d4e5f","role":"authenticated"}', true);
select results_eq(
  $$ select title from public.books order by title $$,
  $$ values ('Lo que no tiene nombre'), ('Otro libro') $$,
  'books referenciados por sus user_books se leen; pendientes ajenos no'
);
reset role;

-- Versión vieja y cuenta borrada.
update public.app_config set min_supported_version = 2;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"8d3c2f1e-5b6a-4c7d-9e8f-0a1b2c3d4e5f","role":"authenticated"}', true);
select is(
  public.sync_push(1, (select jsonb_build_array(entry) from entries where name = 'read_t3')),
  '{"code":"app_outdated"}'::jsonb,
  'schema_version menor que min_supported_version: app_outdated'
);
select is(
  public.sync_push(3, '[]'::jsonb),
  '{"code":"schema_unsupported"}'::jsonb,
  'schema_version más nueva que el servidor: schema_unsupported'
);
reset role;
update public.app_config set min_supported_version = 1;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"33333333-3333-3333-3333-333333333333","role":"authenticated"}', true);
select is(
  public.sync_push(1, (select jsonb_build_array(entry) from entries where name = 'created')),
  '{"code":"account_deleted"}'::jsonb,
  'cuenta inexistente: account_deleted'
);
reset role;

set local role anon;
select throws_ok($$ select public.sync_push(1, '[]'::jsonb) $$, '42501', null, 'anon no llama sync_push');
select throws_ok($$ select * from public.user_books $$, '42501', null, 'anon no lee user_books');
reset role;

-- Borrar la cuenta borra su Biblioteca.
delete from auth.users where id = '8d3c2f1e-5b6a-4c7d-9e8f-0a1b2c3d4e5f';
select is((select count(*)::int from public.user_books), 0, 'borrar el usuario borra sus user_books');

select * from finish();
rollback;
