-- BHW Thread Builder: tables in DigitalOcean Postgres (schema "bhw").
-- Safe to run more than once: it only creates what is missing and never deletes data.
-- Run with:  psql "$DATABASE_URL" -f db/digitalocean_setup.sql
-- (No row-level security or anon grants: the browser never connects to the database, only /api/db does.)

create schema if not exists bhw;

create table if not exists bhw.bhw_threads (
  id           text primary key,
  account_slot int,
  account_name text,
  title        text,
  thread_title text,
  is_template  boolean default false,
  status       text not null default 'draft',
  blocks       jsonb not null default '[]'::jsonb,
  bbcode       text,
  created_at   timestamptz default now(),
  updated_at   timestamptz default now()
);

create table if not exists bhw.bhw_accounts (
  slot       int primary key,
  data       jsonb not null,
  updated_at timestamptz default now()
);

create table if not exists bhw.competitor_threads (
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

create table if not exists bhw.bhw_images (
  id           uuid primary key default gen_random_uuid(),
  account_slot int,
  kind         text,          -- banner | services | features | packages | process | cta | upload
  instructions text,
  spec         jsonb,
  url          text not null,
  created_at   timestamptz default now()
);

-- AI usage log: the server counts requests per 24h to cap your AI bill (AI_DAILY_LIMIT)
create table if not exists bhw.ai_usage (
  id         bigint generated always as identity primary key,
  kind       text,
  created_at timestamptz default now()
);
create index if not exists ai_usage_created_at_idx on bhw.ai_usage (created_at);
