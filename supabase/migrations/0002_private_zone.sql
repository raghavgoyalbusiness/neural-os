-- NEURAL OS · Private Zone
--
-- Privacy model, enforced here rather than in the UI:
--
--  1. Separate schema. `private_zone` is not `public`, so it is not exposed by
--     the Supabase Data API and is not reachable with the anon or user keys.
--  2. Separate role. The `authenticated` role, which every general API route,
--     the search index and the assistant run as, has NO privileges on this
--     schema. A bug in the general pipeline cannot read these tables: Postgres
--     answers "permission denied". Only `neural_vault` can, and the server
--     assumes that role only inside the /api/private routes, after a fresh
--     passphrase check.
--  3. Ciphertext only. Entries are encrypted in the browser (AES-256-GCM, key
--     derived from the passphrase). The columns below hold an IV and
--     ciphertext; there is no plaintext title, body or tag column to index.
--  4. No path into retrieval. `public.embeddings.source_type` has a CHECK that
--     does not include private entries, and nothing here references it.

create schema if not exists private_zone;
revoke all on schema private_zone from public;
revoke all on schema private_zone from anon, authenticated;

do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'neural_vault') then
    create role neural_vault nologin noinherit;
  end if;
end $$;

-- Let the server's connection role switch into neural_vault.
do $$ begin
  execute format('grant neural_vault to %I', current_user);
exception when others then
  raise notice 'could not grant neural_vault to %: %', current_user, sqlerrm;
end $$;

grant usage on schema private_zone to neural_vault;

create function private_zone.current_user_id() returns uuid
language sql stable as $$
  select nullif(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub', '')::uuid
$$;
revoke all on function private_zone.current_user_id() from public;
grant execute on function private_zone.current_user_id() to neural_vault;

-- One row per user: KDF parameters, the data key wrapped by the passphrase
-- key, and a hash of the passphrase-derived auth token. Deleting this row
-- destroys the only copy of the data key (crypto-shredding).
create table private_zone.vault_keys (
  user_id uuid primary key references auth.users (id) on delete cascade,
  kdf text not null default 'PBKDF2-SHA256',
  kdf_iterations int not null,
  kdf_salt bytea not null,
  wrapped_key bytea not null,
  wrapped_key_iv bytea not null,
  auth_hash bytea not null,
  auth_salt bytea not null,
  failed_attempts int not null default 0,
  locked_until timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table private_zone.private_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  iv bytea not null check (octet_length(iv) = 12),
  ciphertext bytea not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index private_entries_user_idx on private_zone.private_entries (user_id, created_at desc);

create table private_zone.access_log (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  event text not null check (event in ('setup', 'unlock', 'unlock_failed', 'lock', 'wipe')),
  at timestamptz not null default now()
);
create index access_log_user_idx on private_zone.access_log (user_id, at desc);

do $$
declare
  t text;
begin
  foreach t in array array['vault_keys', 'private_entries', 'access_log']
  loop
    execute format('alter table private_zone.%I enable row level security', t);
    execute format('alter table private_zone.%I force row level security', t);
    execute format('revoke all on private_zone.%I from public', t);
    execute format('revoke all on private_zone.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on private_zone.%I to neural_vault', t);
    execute format($p$create policy %I on private_zone.%I for all to neural_vault
                     using (user_id = private_zone.current_user_id())
                     with check (user_id = private_zone.current_user_id())$p$, t || '_owner', t);
  end loop;
end $$;

-- Keep future objects in this schema closed by default as well.
alter default privileges in schema private_zone revoke all on tables from public;
