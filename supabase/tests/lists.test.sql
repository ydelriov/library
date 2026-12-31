-- pgTAP: `supabase test db` (proyecto local). Gemelo de tests/sql/lists-sync.test.ts (PGlite):
-- Listas (Historia 3.2, migración 20270104000000_lists.sql): lists, RLS, sync_push con
-- table = 'lists' (LWW, borrado pegajoso, nombre repetido sin mayúsculas ni acentos, idempotencia)
-- y que borrar una Lista no toca los Libros.
-- Ids de Lista: UUID v7 (src/domain/ids.ts newListId).
--   Lista 1 = 01900000-0000-7000-8000-000000000001
--   Lista 2 = 01900000-0000-7000-8000-000000000002
begin;
select plan(22);

select has_table('public', 'lists', 'lists existe');
select columns_are('public', 'lists',
  array['id', 'user_id', 'name', 'created_at', 'client_updated_at', 'field_clock', 'server_seq', 'deleted_at'],
  'lists tiene las columnas comunes y name');
select has_trigger('public', 'lists', 'lists_assign_server_seq', 'trigger de server_seq en lists');
select ok((select relrowsecurity from pg_class where oid = 'public.lists'::regclass), 'RLS activa en lists');
select ok(
  not has_table_privilege('authenticated', 'public.lists', 'insert, update, delete, truncate, references, trigger')
  and has_table_privilege('authenticated', 'public.lists', 'select')
  and not has_table_privilege('anon', 'public.lists', 'select, insert, update, delete'),
  'authenticated solo lee lists; anon nada'
);
select ok(
  not has_function_privilege('authenticated', 'public.sync_apply_list(uuid, jsonb)', 'execute')
  and not has_function_privilege('authenticated', 'public.sync_list_entry_status(jsonb)', 'execute'),
  'las funciones internas de lists no se llaman desde el cliente'
);
select is(public.list_name_fold('Pará  Regalar'), 'para  regalar', 'el plegado quita acentos y mayúsculas');

insert into auth.users (id, aud, role) values
  ('8d3c2f1e-5b6a-4c7d-9e8f-0a1b2c3d4e5f', 'authenticated', 'authenticated'),
  ('0f9e8d7c-6b5a-4938-8271-605f4e3d2c1b', 'authenticated', 'authenticated');
insert into public.books (id, isbn13, title, source, moderation_status, created_by) values
  ('41149475-6937-55d4-8678-44aaea2d66b2', '9789584271136', 'Lo que no tiene nombre', 'external', 'approved', null);

create temporary table entries (name text primary key, entry jsonb not null);
insert into entries values
  ('created', '{"seq":1,"table":"lists","row_id":"01900000-0000-7000-8000-000000000001","op":"upsert",
     "columns":{"user_id":"0f9e8d7c-6b5a-4938-8271-605f4e3d2c1b","created_at":"2026-06-01T10:00:00.000Z","name":"Para regalar"},
     "field_clock":{"user_id":"2026-06-01T10:00:00.000Z","created_at":"2026-06-01T10:00:00.000Z","name":"2026-06-01T10:00:00.000Z"}}'),
  ('renamed_t2', '{"seq":2,"table":"lists","row_id":"01900000-0000-7000-8000-000000000001","op":"upsert",
     "columns":{"name":"Regalos"},"field_clock":{"name":"2026-06-01T10:05:00.000Z"}}'),
  ('renamed_old', '{"seq":3,"table":"lists","row_id":"01900000-0000-7000-8000-000000000001","op":"upsert",
     "columns":{"name":"Viejo"},"field_clock":{"name":"2026-06-01T10:01:00.000Z"}}'),
  ('duplicate', '{"seq":4,"table":"lists","row_id":"01900000-0000-7000-8000-000000000002","op":"upsert",
     "columns":{"created_at":"2026-06-01T10:06:00.000Z","name":"REGALÓS"},
     "field_clock":{"created_at":"2026-06-01T10:06:00.000Z","name":"2026-06-01T10:06:00.000Z"}}'),
  ('empty', '{"seq":5,"table":"lists","row_id":"01900000-0000-7000-8000-000000000002","op":"upsert",
     "columns":{"name":"  "},"field_clock":{"name":"2026-06-01T10:06:00.000Z"}}'),
  ('user_book', '{"seq":6,"table":"user_books","row_id":"623ea0ab-d171-51f2-87ee-34fb3da4c8a7","op":"upsert",
     "columns":{"book_id":"41149475-6937-55d4-8678-44aaea2d66b2","created_at":"2026-06-01T10:00:00.000Z","status":"read"},
     "field_clock":{"book_id":"2026-06-01T10:00:00.000Z","created_at":"2026-06-01T10:00:00.000Z","status":"2026-06-01T10:00:00.000Z"}}'),
  ('deleted_t3', '{"seq":7,"table":"lists","row_id":"01900000-0000-7000-8000-000000000001","op":"delete",
     "columns":{"deleted_at":"2026-06-01T10:10:00.000Z"},"field_clock":{"deleted_at":"2026-06-01T10:10:00.000Z"}}'),
  ('other_rename', '{"seq":8,"table":"lists","row_id":"01900000-0000-7000-8000-000000000001","op":"upsert",
     "columns":{"name":"Robada"},"field_clock":{"name":"2026-06-01T10:20:00.000Z"}}');
grant select on entries to authenticated;

-- Como el Lector 1.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"8d3c2f1e-5b6a-4c7d-9e8f-0a1b2c3d4e5f","role":"authenticated"}', true);

select is(
  public.sync_push(2, (select jsonb_build_array(entry) from entries where name = 'created')),
  '{"results":[{"seq":1,"status":"applied"}]}'::jsonb,
  'crea la Lista'
);
select results_eq(
  $$ select user_id::text, name from public.lists $$,
  $$ values ('8d3c2f1e-5b6a-4c7d-9e8f-0a1b2c3d4e5f', 'Para regalar') $$,
  'user_id es auth.uid(), no el que manda el cliente'
);
create temporary table first_push as
  select public.sync_push(2, (select jsonb_agg(entry order by name) from entries where name in ('created', 'renamed_t2'))) as r;
select is(
  public.sync_push(2, (select jsonb_agg(entry order by name) from entries where name in ('created', 'renamed_t2'))),
  (select r from first_push),
  'el mismo lote dos veces devuelve lo mismo'
);
select is(
  public.sync_push(2, (select jsonb_build_array(entry) from entries where name = 'renamed_old')),
  '{"results":[{"seq":3,"status":"stale"}]}'::jsonb,
  'un nombre más viejo es stale (LWW)'
);
select is((select name from public.lists), 'Regalos', 'el nombre más nuevo se conserva');
select is(
  public.sync_push(2, (select jsonb_agg(entry order by name) from entries where name in ('duplicate', 'empty'))),
  '{"results":[{"seq":4,"status":"rejected","code":"duplicate_name"},{"seq":5,"status":"rejected","code":"invalid_value"}]}'::jsonb,
  'un nombre repetido (sin mayúsculas ni acentos) o vacío se rechaza'
);
select is(
  public.sync_push(2, (select jsonb_agg(entry order by name) from entries where name in ('user_book', 'deleted_t3'))),
  '{"results":[{"seq":6,"status":"applied"},{"seq":7,"status":"applied"}]}'::jsonb,
  'despacha por tabla: user_books y lists en el mismo lote'
);
select isnt((select deleted_at from public.lists), null, 'borrar pone deleted_at');
select results_eq(
  $$ select status, deleted_at from public.user_books $$,
  $$ values ('read'::text, null::timestamptz) $$,
  'borrar la Lista no toca los Libros'
);
select is(
  public.sync_push(2, (select jsonb_build_array(entry) from entries where name = 'duplicate')),
  '{"results":[{"seq":4,"status":"applied"}]}'::jsonb,
  'el nombre de una Lista borrada queda libre'
);
reset role;

-- Como el Lector 2: no ve ni toca las Listas del Lector 1.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"0f9e8d7c-6b5a-4938-8271-605f4e3d2c1b","role":"authenticated"}', true);
select is((select count(*)::int from public.lists), 0, 'otro Lector no lee las Listas ajenas (RLS)');
select is(
  public.sync_push(2, (select jsonb_build_array(entry) from entries where name = 'other_rename')),
  '{"results":[{"seq":8,"status":"rejected","code":"forbidden"}]}'::jsonb,
  'otro Lector no renombra una Lista ajena'
);
select throws_ok(
  $$ update public.lists set name = 'X' $$,
  '42501', null, 'nadie escribe directo en lists'
);
reset role;

set local role anon;
select throws_ok($$ select * from public.lists $$, '42501', null, 'anon no lee lists');
reset role;

delete from auth.users where id = '8d3c2f1e-5b6a-4c7d-9e8f-0a1b2c3d4e5f';
select is((select count(*)::int from public.lists), 0, 'borrar el usuario borra sus Listas');

select * from finish();
rollback;
