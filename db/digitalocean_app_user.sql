-- Gives the app's own database user (bhw_app) access to the bhw schema ONLY.
-- 1. Create the user first: DigitalOcean → your database → Users & Databases → Add new user → bhw_app
-- 2. Run this once as doadmin, connected to telegram-channel-db:
--      psql "host=HOST port=25060 user=doadmin dbname=telegram-channel-db sslmode=require" -f db/digitalocean_app_user.sql
-- Safe to run again. bhw_app gets no access to the telegram schema or to other databases' tables.

grant usage on schema bhw to bhw_app;
grant select, insert, update, delete on all tables in schema bhw to bhw_app;
grant usage, select on all sequences in schema bhw to bhw_app;

-- tables doadmin creates in bhw later get the same access automatically
alter default privileges in schema bhw grant select, insert, update, delete on tables to bhw_app;
alter default privileges in schema bhw grant usage, select on sequences to bhw_app;

-- Row-level security rules came over from Supabase (for its anon/authenticated roles). The browser no longer
-- talks to the database (only /api/db does), so they're switched off; otherwise bhw_app would see no rows.
alter table bhw.bhw_threads        disable row level security;
alter table bhw.bhw_accounts       disable row level security;
alter table bhw.competitor_threads disable row level security;
alter table bhw.bhw_images         disable row level security;

-- check: should list the 5 bhw tables with SELECT/INSERT/UPDATE/DELETE for bhw_app
select table_name, string_agg(privilege_type, ', ' order by privilege_type) as bhw_app_can
from information_schema.role_table_grants
where grantee = 'bhw_app' and table_schema = 'bhw'
group by table_name order by table_name;
