-- TG Ad Assistant: database functions in DigitalOcean (database telegram-channel-db, schema telegram).
-- Same behaviour as the Supabase versions in database.sql, but the browser's user id is passed in
-- (p_user) instead of Supabase's auth.uid(). Called only by the droplet service, never by browsers.
-- Safe to run again.

create or replace function telegram.upsert_channel(
    p_username    text,
    p_title       text    default null,
    p_subscribers integer default null
)
returns bigint
language plpgsql
set search_path = telegram
as $$
declare
    v_username text := trim(leading '@' from trim(coalesce(p_username, '')));
    v_id       bigint;
begin
    if v_username !~ '^[A-Za-z0-9_]{5,32}$' then
        return null;
    end if;

    insert into telegram.telegram_channels (username, channel_name, telegram_url, subscribers)
    values (v_username, nullif(left(trim(p_title), 250), ''), 'https://t.me/' || v_username, p_subscribers)
    on conflict ((lower(username))) do update
        set channel_name = coalesce(telegram_channels.channel_name, excluded.channel_name),
            subscribers  = coalesce(excluded.subscribers, telegram_channels.subscribers)
    returning id into v_id;

    return v_id;
end;
$$;

-- Save one channel's similar list (only used if ONLY_TELEGRAM_CHANNELS is switched off in the extension)
create or replace function telegram.save_similar(
    p_username text,
    p_similar  jsonb,
    p_level    integer default null,
    p_seed     text    default null
)
returns json
language plpgsql
set search_path = telegram
as $$
declare
    v_source  bigint;
    v_target  bigint;
    v_item    jsonb;
    v_pos     int := 0;
    v_new     int := 0;
    v_again   int := 0;
    v_ins     boolean;
begin
    v_source := telegram.upsert_channel(p_username);
    if v_source is null then
        raise exception 'Invalid channel username: %', p_username;
    end if;

    for v_item in select * from jsonb_array_elements(coalesce(p_similar, '[]'::jsonb))
    loop
        v_pos := v_pos + 1;
        v_target := telegram.upsert_channel(
            v_item->>'username',
            v_item->>'title',
            case when (v_item->>'subscribers') ~ '^[0-9]+$' then (v_item->>'subscribers')::integer end
        );
        continue when v_target is null or v_target = v_source;

        insert into telegram.similar_links (channel_id, similar_id, position)
        values (v_source, v_target, v_pos)
        on conflict (channel_id, similar_id) do update
            set seen_count   = similar_links.seen_count + 1,
                position     = excluded.position,
                last_seen_at = now()
        returning (xmax = 0) into v_ins;

        if v_ins then v_new := v_new + 1; else v_again := v_again + 1; end if;
    end loop;

    update telegram.telegram_channels
       set similar_checked_at = now(),
           searched_at = case when p_level = 1 then coalesce(searched_at, now()) else searched_at end
     where id = v_source;

    return json_build_object('new_links', v_new, 'seen_again', v_again);
end;
$$;

-- A channel's saved similar list, and whether it's fresh
create or replace function telegram.get_similar(
    p_username     text,
    p_max_age_days integer default 30
)
returns json
language sql
stable
set search_path = telegram
as $$
    select json_build_object(
        'fresh', coalesce(c.similar_checked_at > now() - make_interval(days => p_max_age_days), false),
        'checked_at', c.similar_checked_at,
        'channels', coalesce((
            select json_agg(json_build_object(
                       'username', s.username,
                       'title', s.channel_name,
                       'subscribers', s.subscribers,
                       'position', l.position,
                       'seen_count', l.seen_count)
                   order by l.position nulls last)
            from telegram.similar_links l
            join telegram.telegram_channels s on s.id = l.similar_id
            where l.channel_id = c.id
        ), '[]'::json)
    )
    from (select null) dummy
    left join telegram.telegram_channels c on lower(c.username) = lower(trim(leading '@' from p_username));
$$;

-- Save channels from an ad; a channel already anywhere in the table is never inserted again
create or replace function telegram.save_channels_if_new(
    p_user     uuid,
    p_account  text,
    p_ad_title text,
    p_channels jsonb
)
returns json
language plpgsql
set search_path = telegram
as $$
declare
    v_total int := 0;
    v_saved int := 0;
begin
    if p_user is null then
        raise exception 'Not authenticated';
    end if;

    -- one save at a time, so two tabs can't insert the same channel together
    perform pg_advisory_xact_lock(hashtext('telegram_channels_save'));

    with incoming as (
        select distinct on (lower(trim(leading '@' from c->>'username')))
               trim(leading '@' from c->>'username')                              as username,
               coalesce(nullif(trim(c->>'channel_name'), ''), c->>'username')    as channel_name
        from jsonb_array_elements(coalesce(p_channels, '[]'::jsonb)) as c
        where (c->>'username') ~ '^@?[A-Za-z0-9_]{5,32}$'
    ),
    inserted as (
        insert into telegram.telegram_channels
            (user_id, account, ad_title, channel_name, telegram_url, username, fetched_at)
        select p_user, p_account, p_ad_title, left(i.channel_name, 250), 'https://t.me/' || i.username, i.username, now()
        from incoming i
        where not exists (
            select 1 from telegram.telegram_channels t
            where lower(t.username) = lower(i.username)
        )
        on conflict ((lower(username))) do nothing
        returning 1
    )
    select (select count(*) from incoming), (select count(*) from inserted)
      into v_total, v_saved;

    return json_build_object('saved', v_saved, 'duplicates', v_total - v_saved);
end;
$$;

-- Suggestions: channels that appear in saved ads together with the seed channels, then by topic words
create or replace function telegram.suggest_similar_channels(
    seeds        text[],
    topic_words  text[] default '{}',
    excluded     text[] default '{}',
    max_results  int    default 100
)
returns table (
    username     text,
    channel_name text,
    reason       text,
    score        numeric,
    shared_ads   int
)
language sql
stable
set search_path = telegram
as $$
    with ch as (
        select distinct on (c.user_id, lower(c.account), lower(c.ad_title), lower(c.username))
               c.user_id,
               lower(c.account)  as acc,
               lower(c.ad_title) as ttl,
               lower(c.username) as u,
               c.username,
               c.channel_name
        from telegram.telegram_channels c
        where c.username is not null and c.username <> ''
    ),
    seed as (
        select distinct lower(trim(leading '@' from s)) as u
        from unnest(coalesce(seeds, '{}')) s
        where trim(s) <> ''
    ),
    ex as (
        select lower(trim(leading '@' from e)) as u from unnest(coalesce(excluded, '{}')) e
        union
        select u from seed
    ),
    ads as (
        select ch.user_id, ch.acc, ch.ttl, count(*) as overlap
        from ch join seed on ch.u = seed.u
        group by ch.user_id, ch.acc, ch.ttl
    ),
    together as (
        select ch.u,
               max(ch.username)     as username,
               max(ch.channel_name) as channel_name,
               sum(ads.overlap)::numeric as score,
               count(*)::int        as shared_ads
        from ch
        join ads on ch.user_id = ads.user_id and ch.acc = ads.acc and ch.ttl = ads.ttl
        where ch.u not in (select u from ex)
        group by ch.u
    ),
    words as (
        select distinct lower(w) as w
        from unnest(coalesce(topic_words, '{}')) w
        where length(w) >= 3
        limit 40
    ),
    topic as (
        select ch.u,
               max(ch.username)     as username,
               max(ch.channel_name) as channel_name,
               count(distinct words.w)::numeric as score
        from ch
        join words on lower(coalesce(ch.channel_name, '')) like '%' || words.w || '%'
                   or ch.u like '%' || words.w || '%'
        where ch.u not in (select u from ex)
          and ch.u not in (select u from together)
        group by ch.u
    )
    select * from (
        select username, channel_name, 'together'::text as reason, score, shared_ads from together
        union all
        select username, channel_name, 'topic'::text, score, 0 from topic
    ) r
    order by (r.reason = 'together') desc, r.score desc, r.shared_ads desc, r.username
    limit least(greatest(coalesce(max_results, 100), 1), 3000);
$$;

-- fast "own rows" reads for each browser
create index if not exists telegram_channels_user_id_idx on telegram.telegram_channels (user_id, id);

-- ---------------------------------------------------------------------
-- Channel Intel dashboard functions (tcd_status_summary, tcd_daily_checked, tcd_size_tiers,
-- tcd_media_totals, …). They came over from Supabase into the public schema but still point at
-- public.* tables, which moved to the telegram schema. Copy each one into telegram, pointing at
-- telegram.* (the public copies are left as they are).
-- ---------------------------------------------------------------------
do $$
declare
    r   record;
    def text;
begin
    -- while copying, table names without a schema mean the telegram tables
    perform set_config('search_path', 'telegram, public', true);

    for r in select p.oid, p.proname
             from pg_proc p join pg_namespace n on n.oid = p.pronamespace
             where n.nspname = 'public' and p.proname like 'tcd\_%' and p.prokind = 'f'
    loop
        def := pg_get_functiondef(r.oid);
        def := regexp_replace(def, '\mpublic\.', 'telegram.', 'g');
        def := regexp_replace(def, 'SET search_path TO [^\n]*', 'SET search_path TO ''telegram'', ''public''', 'g');
        begin
            execute def;
        exception when others then
            raise notice 'tcd function % not copied: %', r.proname, sqlerrm;
        end;
    end loop;

    -- table names without a schema inside the copies must mean the telegram tables
    for r in select p.oid::regprocedure as sig
             from pg_proc p join pg_namespace n on n.oid = p.pronamespace
             where n.nspname = 'telegram' and p.proname like 'tcd\_%'
    loop
        execute format('alter function %s set search_path = telegram, public', r.sig);
    end loop;
end $$;
