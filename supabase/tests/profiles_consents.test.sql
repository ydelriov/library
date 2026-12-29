-- pgTAP: `supabase test db` (proyecto local). Gemelo de tests/sql/profiles-consents.test.ts
-- (PGlite): RLS, privilegios, idempotencia de accept_consent, server_seq y borrado en cascada.
begin;
select plan(34);

select has_table('public', 'profiles', 'profiles existe');
select has_table('public', 'consents', 'consents existe');
select col_is_pk('public', 'profiles', 'id', 'profiles.id es la llave primaria');
select columns_are('public', 'profiles',
  array['id', 'country', 'created_at', 'client_updated_at', 'field_clock', 'server_seq', 'deleted_at'],
  'profiles tiene las columnas comunes de las tablas del Lector');
select columns_are('public', 'consents',
  array['id', 'user_id', 'policy_version', 'country', 'accepted_at'],
  'consents guarda fecha, versión y país');
select has_function('public', 'accept_consent', array['uuid', 'text', 'text'], 'accept_consent existe');
select has_trigger('public', 'profiles', 'profiles_assign_server_seq', 'trigger de server_seq');

select ok(
  (select relrowsecurity from pg_class where oid = 'public.profiles'::regclass),
  'RLS activa en profiles'
);
select ok(
  (select relrowsecurity from pg_class where oid = 'public.consents'::regclass),
  'RLS activa en consents'
);
select is_empty(
  $$ select 1 from pg_policies where schemaname = 'public' and tablename = 'consents' $$,
  'consents sin políticas de cliente'
);
select ok(
  not has_table_privilege('anon', 'public.consents',
    'select, insert, update, delete, truncate, references, trigger'),
  'anon no tiene privilegios sobre consents'
);
select ok(
  not has_table_privilege('authenticated', 'public.consents',
    'select, insert, update, delete, truncate, references, trigger'),
  'authenticated no tiene privilegios sobre consents'
);
select ok(
  not has_table_privilege('authenticated', 'public.profiles',
    'insert, update, delete, truncate, references, trigger'),
  'authenticated no escribe profiles'
);
select ok(
  not has_table_privilege('anon', 'public.profiles',
    'select, insert, update, delete, truncate, references, trigger'),
  'anon no tiene privilegios sobre profiles'
);
select ok(
  not has_function_privilege('authenticated', 'public.accept_consent(uuid, text, text)', 'execute'),
  'authenticated no ejecuta accept_consent'
);
select ok(
  not has_function_privilege('anon', 'public.accept_consent(uuid, text, text)', 'execute'),
  'anon no ejecuta accept_consent'
);

-- Datos de prueba como postgres.
insert into auth.users (id, aud, role) values
  ('11111111-1111-1111-1111-111111111111', 'authenticated', 'authenticated'),
  ('22222222-2222-2222-2222-222222222222', 'authenticated', 'authenticated');

-- La Edge Function (service_role) registra el consentimiento de los dos Lectores, con argumentos
-- por nombre como los envía PostgREST (supabase/functions/_shared/accept-consent-rpc.ts).
set local role service_role;
select public.accept_consent(
  p_user_id => '11111111-1111-1111-1111-111111111111',
  p_country => 'CO',
  p_policy_version => '2026-12-borrador'
);
select public.accept_consent(
  p_user_id => '22222222-2222-2222-2222-222222222222',
  p_country => 'MX',
  p_policy_version => '2026-12-borrador'
);
-- Reintento con otro país: otra fila de consents, el mismo perfil.
select public.accept_consent(
  p_user_id => '11111111-1111-1111-1111-111111111111',
  p_country => 'AR',
  p_policy_version => '2026-12-borrador'
);
reset role;

select is((select count(*)::int from public.consents), 3, 'cada aceptación queda registrada');
select is((select count(*)::int from public.profiles), 2, 'un solo perfil por Lector');
select is(
  (select country from public.profiles where id = '11111111-1111-1111-1111-111111111111'),
  'CO',
  'el reintento no cambia el país'
);
select results_eq(
  $$ select country from public.consents
     where user_id = '11111111-1111-1111-1111-111111111111' $$,
  $$ values ('CO'), ('CO') $$,
  'el consentimiento guarda el país efectivo del perfil, no el del reintento'
);
select is(
  (select count(*)::int from public.consents where country = 'AR'),
  0,
  'ningún consentimiento nombra un país que la app no aplicó'
);
select ok(
  (select bool_and(server_seq > 0) from public.profiles),
  'server_seq asignado por el trigger'
);

select throws_ok(
  $$ select public.accept_consent('11111111-1111-1111-1111-111111111111', 'co', '2026-12-borrador') $$,
  '23514', null, 'país inválido se rechaza'
);

-- Un Lector con sesión solo lee su propio perfil y no escribe nada.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
select results_eq(
  $$ select id from public.profiles $$,
  $$ values ('11111111-1111-1111-1111-111111111111'::uuid) $$,
  'authenticated solo ve su perfil'
);
select throws_ok(
  $$ insert into public.profiles (id, country) values ('11111111-1111-1111-1111-111111111111', 'CO') $$,
  '42501', null, 'authenticated no puede crear perfiles'
);
select throws_ok(
  $$ update public.profiles set country = 'MX' $$,
  '42501', null, 'authenticated no puede actualizar perfiles'
);
select throws_ok($$ delete from public.profiles $$, '42501', null, 'authenticated no puede borrar perfiles');
select throws_ok($$ select * from public.consents $$, '42501', null, 'authenticated no lee consents');
select throws_ok(
  $$ insert into public.consents (user_id, policy_version, country)
     values ('11111111-1111-1111-1111-111111111111', '2026-12-borrador', 'CO') $$,
  '42501', null, 'authenticated no escribe consents'
);
select throws_ok(
  $$ select public.accept_consent('11111111-1111-1111-1111-111111111111', 'CO', '2026-12-borrador') $$,
  '42501', null, 'authenticated no llama accept_consent'
);
reset role;

set local role anon;
select throws_ok($$ select * from public.profiles $$, '42501', null, 'anon no lee perfiles');
select throws_ok($$ select * from public.consents $$, '42501', null, 'anon no lee consents');
reset role;

-- Borrar el usuario borra su perfil y sus consentimientos.
delete from auth.users where id = '11111111-1111-1111-1111-111111111111';
select results_eq(
  $$ select id from public.profiles $$,
  $$ values ('22222222-2222-2222-2222-222222222222'::uuid) $$,
  'borrar el usuario borra su perfil'
);
select results_eq(
  $$ select user_id from public.consents $$,
  $$ values ('22222222-2222-2222-2222-222222222222'::uuid) $$,
  'borrar el usuario borra sus consentimientos'
);

select * from finish();
rollback;
