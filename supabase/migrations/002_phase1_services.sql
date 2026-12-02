-- Phase 1 update for an EXISTING BHW Thread Builder database (no login).
-- Run once in Supabase -> SQL Editor. Safe to run again.
-- Adds: thread status (draft / generated) + tables for the next phases.

grant usage on schema public to anon;

-- keep the app's existing access to threads, accounts and images
-- (also undoes the earlier login-only version, if you ran that)
grant select, insert, update, delete on public.bhw_threads  to anon;
grant select, insert, update, delete on public.bhw_accounts to anon;
drop policy if exists "bhw signed-in access" on public.bhw_threads;
drop policy if exists "bhw signed-in access" on public.bhw_accounts;
drop policy if exists "bhw builder anon access" on public.bhw_threads;
create policy "bhw builder anon access" on public.bhw_threads  for all to anon using (true) with check (true);
drop policy if exists "bhw builder anon access" on public.bhw_accounts;
create policy "bhw builder anon access" on public.bhw_accounts for all to anon using (true) with check (true);
drop policy if exists "bhw images read"   on storage.objects;
drop policy if exists "bhw images upload" on storage.objects;
drop policy if exists "bhw images update" on storage.objects;
create policy "bhw images read"   on storage.objects for select to anon using (bucket_id = 'bhw-images');
create policy "bhw images upload" on storage.objects for insert to anon with check (bucket_id = 'bhw-images');
create policy "bhw images update" on storage.objects for update to anon using (bucket_id = 'bhw-images');

-- thread status
alter table public.bhw_threads add column if not exists status text not null default 'draft';

-- competitor research (Phase 2)
create table if not exists public.competitor_threads (
  id             uuid primary key default gen_random_uuid(),
  url            text not null,
  url_normalized text not null unique,
  site           text not null default 'blackhatworld',
  title          text,
  status         text not null default 'pending',   -- pending | analyzing | analyzed | failed | needs_capture
  error          text,
  raw_content    jsonb,
  analysis       jsonb,
  created_at     timestamptz default now(),
  updated_at     timestamptz default now()
);
alter table public.competitor_threads enable row level security;
grant select, insert, update, delete on public.competitor_threads to anon;
drop policy if exists "bhw builder anon access" on public.competitor_threads;
create policy "bhw builder anon access" on public.competitor_threads for all to anon using (true) with check (true);

-- generated graphics (Phase 4)
create table if not exists public.bhw_images (
  id           uuid primary key default gen_random_uuid(),
  account_slot int,
  kind         text,          -- banner | services | features | packages | process | cta | upload
  instructions text,
  spec         jsonb,
  url          text not null,
  created_at   timestamptz default now()
);
alter table public.bhw_images enable row level security;
grant select, insert, update, delete on public.bhw_images to anon;
drop policy if exists "bhw builder anon access" on public.bhw_images;
create policy "bhw builder anon access" on public.bhw_images for all to anon using (true) with check (true);

-- AI usage log (the server counts requests per 24h to cap your AI bill; AI_DAILY_LIMIT in Vercel)
create table if not exists public.ai_usage (
  id         bigint generated always as identity primary key,
  kind       text,
  created_at timestamptz default now()
);
alter table public.ai_usage enable row level security;
grant select, insert on public.ai_usage to anon;
drop policy if exists "bhw builder anon access" on public.ai_usage;
create policy "bhw builder anon access" on public.ai_usage for all to anon using (true) with check (true);
