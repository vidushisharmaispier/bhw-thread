-- BHW Thread Builder — run once in Supabase → SQL Editor
create table if not exists public.bhw_threads (
  id           text primary key,
  account_slot int,
  account_name text,
  title        text,
  thread_title text,
  is_template  boolean default false,
  blocks       jsonb not null default '[]'::jsonb,
  bbcode       text,
  created_at   timestamptz default now(),
  updated_at   timestamptz default now()
);

create table if not exists public.bhw_accounts (
  slot       int primary key,
  data       jsonb not null,
  updated_at timestamptz default now()
);

-- newer Supabase projects don't give the anon role access to new tables automatically
grant usage on schema public to anon;
grant select, insert, update, delete on public.bhw_threads  to anon;
grant select, insert, update, delete on public.bhw_accounts to anon;

alter table public.bhw_threads  enable row level security;
alter table public.bhw_accounts enable row level security;

drop policy if exists "bhw builder anon access" on public.bhw_threads;
create policy "bhw builder anon access" on public.bhw_threads
  for all to anon using (true) with check (true);

drop policy if exists "bhw builder anon access" on public.bhw_accounts;
create policy "bhw builder anon access" on public.bhw_accounts
  for all to anon using (true) with check (true);

-- Public image bucket (gives BHW-ready image URLs)
insert into storage.buckets (id, name, public)
values ('bhw-images', 'bhw-images', true)
on conflict (id) do nothing;

drop policy if exists "bhw images read"   on storage.objects;
drop policy if exists "bhw images upload" on storage.objects;
drop policy if exists "bhw images update" on storage.objects;
create policy "bhw images read"   on storage.objects for select to anon using (bucket_id = 'bhw-images');
create policy "bhw images upload" on storage.objects for insert to anon with check (bucket_id = 'bhw-images');
create policy "bhw images update" on storage.objects for update to anon using (bucket_id = 'bhw-images');
