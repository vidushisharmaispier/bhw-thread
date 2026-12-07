#!/usr/bin/env bash
# Copies channels that the TG Ad Assistant extension saved in Supabase AFTER the main copy
# (5 Dec 2026, ~11:30 IST) into DigitalOcean: telegram-channel-db, schema telegram.
# Safe to run again: channels already in DigitalOcean (same username) are skipped.
# Run on the droplet as root:  bash sync-telegram-from-supabase.sh
set -euo pipefail

SINCE="${SINCE:-2026-12-05 06:00:00+00}"   # a little before the main copy, to be safe
DB=$(grep '^DATABASE_URL=' /opt/bhw-db/.env | cut -d= -f2-)
[ -n "$DB" ] || { echo "DATABASE_URL not found in /opt/bhw-db/.env (run setup-droplet.sh first)"; exit 1; }

echo "Supabase connection string (the vidushisharma project; Connect > Session pooler; real password, no [ ])"
read -rp "> " SB
SB=$(printf '%s' "$SB" | tr -d '\r')
case "$SB" in *sslmode=*) ;; *\?*) SB="$SB&sslmode=require" ;; *) SB="$SB?sslmode=require" ;; esac

TMP=$(mktemp /tmp/tg_new.XXXXXX.csv)
COLS="user_id, account, ad_title, channel_name, telegram_url, username, subscribers, similar_checked_at, searched_at, fetched_at"

echo "Reading channels saved in Supabase since $SINCE ..."
psql "$SB" -v ON_ERROR_STOP=1 -q -c "\\copy (select $COLS from public.telegram_channels where fetched_at >= '$SINCE' order by id) to '$TMP' with csv"
echo "   found $(wc -l < "$TMP") rows"

psql "$DB" -v ON_ERROR_STOP=1 -q <<SQL
create temp table incoming (
    user_id uuid, account text, ad_title text, channel_name text, telegram_url text, username text,
    subscribers integer, similar_checked_at timestamptz, searched_at timestamptz, fetched_at timestamptz);
\\copy incoming from '$TMP' with csv
with added as (
    insert into telegram.telegram_channels ($COLS)
    select $COLS from incoming
    where username ~ '^[A-Za-z0-9_]{5,32}\$'
    on conflict ((lower(username))) do nothing
    returning 1
)
select 'copied ' || count(*) || ' new channels into telegram.telegram_channels' from added;
select 'DigitalOcean now has ' || count(*) || ' channels' from telegram.telegram_channels;
SQL
rm -f "$TMP"
