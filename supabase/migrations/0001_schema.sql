-- NEURAL OS · general schema
-- Everything in this file is the "general" side of the brain: it may be
-- embedded, indexed, searched and shown to the assistant. The Private Zone
-- lives in a different schema with a different role (see 0002).

create extension if not exists vector;

-- ───────────────────────────── users ─────────────────────────────
create table public.users (
  id uuid primary key references auth.users (id) on delete cascade,
  email text,
  display_name text,
  created_at timestamptz not null default now()
);

-- ─────────────────────── brain compartments ──────────────────────
create table public.brain_compartments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  slug text not null,
  name text not null,
  color text not null,
  icon text not null,
  description text not null default '',
  position int not null default 0,
  created_at timestamptz not null default now(),
  unique (user_id, slug)
);

-- ───────────────────────────── items ─────────────────────────────
create table public.memories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  compartment_id uuid not null references public.brain_compartments (id) on delete cascade,
  title text not null,
  content text not null default '',
  occurred_at timestamptz,
  category text,
  tags text[] not null default '{}',
  source text not null default 'manual' check (source in ('manual', 'assistant', 'upload', 'sample')),
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  compartment_id uuid not null references public.brain_compartments (id) on delete cascade,
  title text not null,
  content text not null default '',
  pinned boolean not null default false,
  category text,
  tags text[] not null default '{}',
  source text not null default 'manual' check (source in ('manual', 'assistant', 'upload', 'sample')),
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  compartment_id uuid not null references public.brain_compartments (id) on delete cascade,
  name text not null,
  description text not null default '',
  status text not null default 'active' check (status in ('planned', 'active', 'paused', 'done')),
  progress int not null default 0 check (progress between 0 and 100),
  due_date timestamptz,
  category text,
  tags text[] not null default '{}',
  source text not null default 'manual' check (source in ('manual', 'assistant', 'upload', 'sample')),
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.people (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  compartment_id uuid not null references public.brain_compartments (id) on delete cascade,
  name text not null,
  notes text not null default '',
  relationship text,
  company text,
  role text,
  email text,
  last_contact_at timestamptz,
  category text,
  tags text[] not null default '{}',
  source text not null default 'manual' check (source in ('manual', 'assistant', 'upload', 'sample')),
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  compartment_id uuid not null references public.brain_compartments (id) on delete cascade,
  title text not null,
  description text not null default '',
  horizon text not null default 'short' check (horizon in ('short', 'long')),
  status text not null default 'active' check (status in ('planned', 'active', 'paused', 'done')),
  progress int not null default 0 check (progress between 0 and 100),
  target_date timestamptz,
  category text,
  tags text[] not null default '{}',
  source text not null default 'manual' check (source in ('manual', 'assistant', 'upload', 'sample')),
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  compartment_id uuid not null references public.brain_compartments (id) on delete cascade,
  name text not null,
  description text not null default '',
  kind text not null default 'file' check (kind in ('pdf', 'image', 'text', 'file')),
  mime_type text not null default 'application/octet-stream',
  size_bytes bigint not null default 0,
  storage_path text not null,
  extracted_text text not null default '',
  extraction text not null default 'none' check (extraction in ('none', 'text', 'pdf', 'vision', 'failed')),
  category text,
  tags text[] not null default '{}',
  source text not null default 'upload' check (source in ('manual', 'assistant', 'upload', 'sample')),
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ─────────────────────────── embeddings ──────────────────────────
-- The ONLY index the search bar and the assistant read from. The CHECK
-- constraint enumerates what may be indexed; there is no value for private
-- entries, and no foreign key or grant that reaches the private schema.
create table public.embeddings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  compartment_id uuid not null references public.brain_compartments (id) on delete cascade,
  source_type text not null check (source_type in ('memory', 'note', 'project', 'person', 'goal', 'document')),
  source_id uuid not null,
  chunk_index int not null default 0,
  title text not null default '',
  content text not null,
  item_date timestamptz,
  model text not null,
  embedding vector(1536) not null,
  fts tsvector generated always as (
    setweight(to_tsvector('english', coalesce(title, '')), 'A') ||
    setweight(to_tsvector('english', coalesce(content, '')), 'B')
  ) stored,
  created_at timestamptz not null default now(),
  unique (source_type, source_id, chunk_index, model)
);

create index embeddings_user_idx on public.embeddings (user_id, model);
create index embeddings_source_idx on public.embeddings (source_type, source_id);
create index embeddings_fts_idx on public.embeddings using gin (fts);
create index embeddings_vec_idx on public.embeddings using hnsw (embedding vector_cosine_ops);

-- ──────────────────────── user preferences ───────────────────────
create table public.user_preferences (
  user_id uuid primary key references auth.users (id) on delete cascade,
  wave_mode text not null default 'focus' check (wave_mode in ('focus', 'creative', 'relax', 'deep')),
  focus_mode boolean not null default false,
  focus_started_at timestamptz,
  active_workspace text,
  storage_quota_bytes bigint not null default 1073741824,
  sample_data_loaded boolean not null default false,
  updated_at timestamptz not null default now()
);

-- ───────────────────────── unified item view ─────────────────────
-- security_invoker: the view runs with the caller's rights, so RLS on the
-- underlying tables still applies.
create view public.brain_items with (security_invoker = true) as
  select 'memory'::text as item_type, id, user_id, compartment_id, title, content as body, category, tags,
         occurred_at as item_date, null::text as status, null::int as progress,
         '{}'::jsonb as meta, source, archived_at, created_at, updated_at
    from public.memories
  union all
  select 'note', id, user_id, compartment_id, title, content, category, tags,
         null, null, null, jsonb_build_object('pinned', pinned), source, archived_at, created_at, updated_at
    from public.notes
  union all
  select 'project', id, user_id, compartment_id, name, description, category, tags,
         due_date, status, progress, '{}'::jsonb, source, archived_at, created_at, updated_at
    from public.projects
  union all
  select 'person', id, user_id, compartment_id, name, notes, category, tags,
         last_contact_at, null, null,
         jsonb_strip_nulls(jsonb_build_object('relationship', relationship, 'company', company, 'role', role, 'email', email)),
         source, archived_at, created_at, updated_at
    from public.people
  union all
  select 'goal', id, user_id, compartment_id, title, description, category, tags,
         target_date, status, progress, jsonb_build_object('horizon', horizon), source, archived_at, created_at, updated_at
    from public.goals
  union all
  select 'document', id, user_id, compartment_id, name, description, category, tags,
         null, null, null,
         jsonb_build_object('kind', kind, 'mimeType', mime_type, 'sizeBytes', size_bytes, 'extraction', extraction,
                            'excerpt', left(extracted_text, 400)),
         source, archived_at, created_at, updated_at
    from public.documents;

-- ───────────────────────── housekeeping ──────────────────────────
create function public.touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- Removing an item removes its index rows in the same transaction.
create function public.drop_item_embeddings() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from public.embeddings where source_type = tg_argv[0] and source_id = old.id;
  return old;
end $$;

do $$
declare
  t record;
begin
  for t in select * from (values
    ('memories', 'memory'), ('notes', 'note'), ('projects', 'project'),
    ('people', 'person'), ('goals', 'goal'), ('documents', 'document')) as x(tbl, kind)
  loop
    execute format('create trigger %I before update on public.%I for each row execute function public.touch_updated_at()', t.tbl || '_touch', t.tbl);
    execute format('create trigger %I after delete on public.%I for each row execute function public.drop_item_embeddings(%L)', t.tbl || '_unindex', t.tbl, t.kind);
    execute format('create index %I on public.%I (user_id, compartment_id, created_at desc)', t.tbl || '_user_idx', t.tbl);
  end loop;
end $$;

-- ───────────────────── default compartments ──────────────────────
create function public.provision_user(uid uuid, user_email text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into public.users (id, email, display_name)
    values (uid, user_email, split_part(coalesce(user_email, 'you'), '@', 1))
    on conflict (id) do nothing;
  insert into public.user_preferences (user_id) values (uid) on conflict (user_id) do nothing;
  insert into public.brain_compartments (user_id, slug, name, color, icon, description, position) values
    (uid, 'memories', 'Memories', '#a855f7', 'history',    'Personal memories, conversations and life events.', 0),
    (uid, 'work',     'Work',     '#2f7bff', 'briefcase',  'Companies, operations, meetings and documents.', 1),
    (uid, 'goals',    'Goals',    '#34d399', 'target',     'Short-term goals, long-term ambitions and milestones.', 2),
    (uid, 'people',   'People',   '#f5c542', 'users',      'Friends, family, investors, founders and your network.', 3),
    (uid, 'ideas',    'Ideas',    '#ff4fa3', 'lightbulb',  'Startup ideas, product concepts and random thoughts.', 4),
    (uid, 'travel',   'Travel',   '#22d3ee', 'plane',      'Countries visited, itineraries and places to go.', 5),
    (uid, 'personal', 'Personal', '#8b6cff', 'fingerprint','Journal, preferences, habits and reflections.', 6),
    (uid, 'health',   'Health',   '#ff8a3d', 'heart-pulse','Fitness, sleep, exercise and wellness.', 7),
    (uid, 'learning', 'Learning', '#6d7bff', 'book-open',  'Books, courses, research, skills and notes.', 8)
  on conflict (user_id, slug) do nothing;
end $$;

revoke all on function public.provision_user(uuid, text) from public, anon, authenticated;

create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public.provision_user(new.id, new.email);
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ─────────────────────── row level security ──────────────────────
do $$
declare
  t text;
begin
  foreach t in array array['brain_compartments', 'memories', 'notes', 'projects', 'people', 'goals', 'documents', 'embeddings', 'user_preferences']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format($p$create policy %I on public.%I for all to authenticated
                     using (user_id = (select auth.uid()))
                     with check (user_id = (select auth.uid()))$p$, t || '_owner', t);
  end loop;
end $$;

alter table public.users enable row level security;
alter table public.users force row level security;
revoke all on public.users from anon;
grant select, update on public.users to authenticated;
create policy users_self on public.users for all to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

revoke all on public.brain_items from anon;
grant select on public.brain_items to authenticated;

-- Hybrid retrieval: cosine similarity on the embedding plus full-text rank.
-- SECURITY INVOKER (the default) so RLS on embeddings applies to the caller.
create function public.match_memories(
  query_embedding vector(1536),
  query_tsquery text,
  embedding_model text,
  match_count int default 12,
  only_compartments uuid[] default null,
  date_from timestamptz default null,
  date_to timestamptz default null
) returns table (
  source_type text, source_id uuid, compartment_id uuid, title text, content text,
  item_date timestamptz, similarity real, text_rank real
)
language sql stable as $$
  with q as (
    select case when coalesce(query_tsquery, '') = '' then null
                else to_tsquery('english', query_tsquery) end as tsq
  ),
  base as (
    select e.* from public.embeddings e
     where e.model = embedding_model
       and (only_compartments is null or e.compartment_id = any (only_compartments))
       and (date_from is null or e.item_date >= date_from)
       and (date_to is null or e.item_date < date_to)
  ),
  by_vector as (
    select id from base order by embedding <=> query_embedding limit greatest(match_count, 1) * 3
  ),
  by_text as (
    select b.id from base b, q
     where q.tsq is not null and b.fts @@ q.tsq
     order by ts_rank_cd(b.fts, q.tsq, 32) desc
     limit greatest(match_count, 1) * 3
  )
  select b.source_type, b.source_id, b.compartment_id, b.title, b.content, b.item_date,
         (1 - (b.embedding <=> query_embedding))::real as similarity,
         (case when q.tsq is null then 0 else ts_rank_cd(b.fts, q.tsq, 32) end)::real as text_rank
    from base b, q
   where b.id in (select id from by_vector union select id from by_text)
$$;

revoke all on function public.match_memories(vector, text, text, int, uuid[], timestamptz, timestamptz) from public, anon;
grant execute on function public.match_memories(vector, text, text, int, uuid[], timestamptz, timestamptz) to authenticated;
