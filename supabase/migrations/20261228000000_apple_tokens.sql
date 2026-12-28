-- Historia 1.3: refresh token de Sign in with Apple, guardado para revocarlo al borrar la
-- cuenta (Historia 10.1). Solo la Edge Function apple-token-exchange lo escribe, con la clave
-- secret: los clientes (anon, authenticated) no tienen ningún acceso (AD-5).
create table public.apple_tokens (
  user_id uuid primary key references auth.users (id) on delete cascade,
  refresh_token text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.apple_tokens is
  'Refresh token de Apple por Lector. Sin acceso de clientes; solo Edge Functions.';

-- RLS activa y sin políticas: aunque alguien volviera a dar privilegios, ningún cliente vería
-- filas. El revoke quita además los privilegios que Supabase da por defecto en public.
alter table public.apple_tokens enable row level security;
revoke all on table public.apple_tokens from anon, authenticated;
