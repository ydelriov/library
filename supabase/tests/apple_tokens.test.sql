-- pgTAP: `supabase test db` (proyecto local). Gemelo de tests/sql/apple-tokens.test.ts (PGlite):
-- mismas comprobaciones de RLS, privilegios, upsert de service_role y borrado en cascada.
begin;
select plan(19);

select has_table('public', 'apple_tokens', 'apple_tokens existe');
select col_is_pk('public', 'apple_tokens', 'user_id', 'user_id es la llave primaria');
select col_not_null('public', 'apple_tokens', 'refresh_token', 'refresh_token es obligatorio');

select ok(
  (select relrowsecurity from pg_class where oid = 'public.apple_tokens'::regclass),
  'RLS activa'
);
select is_empty(
  $$ select 1 from pg_policies where schemaname = 'public' and tablename = 'apple_tokens' $$,
  'sin políticas de cliente'
);

select ok(
  not has_table_privilege('anon', 'public.apple_tokens',
    'select, insert, update, delete, truncate, references, trigger'),
  'anon no tiene ningún privilegio'
);
select ok(
  not has_table_privilege('authenticated', 'public.apple_tokens',
    'select, insert, update, delete, truncate, references, trigger'),
  'authenticated no tiene ningún privilegio'
);

-- Datos de prueba como postgres (dueño de la tabla).
insert into auth.users (id, aud, role) values
  ('11111111-1111-1111-1111-111111111111', 'authenticated', 'authenticated'),
  ('22222222-2222-2222-2222-222222222222', 'authenticated', 'authenticated');
insert into public.apple_tokens (user_id, refresh_token) values
  ('11111111-1111-1111-1111-111111111111', 'reader-refresh-token'),
  ('22222222-2222-2222-2222-222222222222', 'other-refresh-token');

-- Un Lector con sesión no lee ni escribe, ni siquiera su propia fila.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
select throws_ok($$ select * from public.apple_tokens $$, '42501', null, 'authenticated no puede leer');
select throws_ok(
  $$ select refresh_token from public.apple_tokens
     where user_id = '11111111-1111-1111-1111-111111111111' $$,
  '42501', null, 'authenticated no puede leer su propia fila'
);
select throws_ok(
  $$ insert into public.apple_tokens (user_id, refresh_token)
     values ('11111111-1111-1111-1111-111111111111', 'x')
     on conflict (user_id) do update set refresh_token = excluded.refresh_token $$,
  '42501', null, 'authenticated no puede hacer upsert'
);
select throws_ok(
  $$ update public.apple_tokens set refresh_token = 'x' $$,
  '42501', null, 'authenticated no puede actualizar'
);
select throws_ok($$ delete from public.apple_tokens $$, '42501', null, 'authenticated no puede borrar');
reset role;

set local role anon;
select throws_ok($$ select * from public.apple_tokens $$, '42501', null, 'anon no puede leer');
select throws_ok(
  $$ insert into public.apple_tokens (user_id, refresh_token)
     values ('11111111-1111-1111-1111-111111111111', 'x') $$,
  '42501', null, 'anon no puede escribir'
);
select throws_ok($$ delete from public.apple_tokens $$, '42501', null, 'anon no puede borrar');
reset role;

select is(
  (select count(*)::int from public.apple_tokens),
  2,
  'las filas siguen intactas tras los intentos de cliente'
);

-- La Edge Function (service_role) sí puede hacer upsert.
set local role service_role;
insert into public.apple_tokens (user_id, refresh_token, updated_at)
values ('11111111-1111-1111-1111-111111111111', 'new-refresh-token', now())
on conflict (user_id) do update
  set refresh_token = excluded.refresh_token, updated_at = excluded.updated_at;
reset role;
select is(
  (select refresh_token from public.apple_tokens
   where user_id = '11111111-1111-1111-1111-111111111111'),
  'new-refresh-token',
  'service_role puede hacer upsert'
);

-- Borrar el usuario borra solo su refresh token.
delete from auth.users where id = '11111111-1111-1111-1111-111111111111';
select results_eq(
  $$ select user_id from public.apple_tokens $$,
  $$ values ('22222222-2222-2222-2222-222222222222'::uuid) $$,
  'borrar el usuario borra solo su fila'
);

-- Un token para un usuario inexistente se rechaza.
select throws_ok(
  $$ insert into public.apple_tokens (user_id, refresh_token)
     values ('33333333-3333-3333-3333-333333333333', 'x') $$,
  '23503', null, 'no hay tokens sin usuario'
);

select * from finish();
rollback;
