-- Wave mobile app: run once in Supabase → SQL Editor → New query → Run.
-- Safe to run again after changes.
--
-- Rooms, cards, waves, selfies and "on my way" pings live in tables so people
-- stay in the room when their phone locks, and so the server (not the app)
-- decides who may see whose selfie. Everything room-related is deleted
-- automatically a few hours after people leave.

-- ── Tables ──────────────────────────────────────────────────────────────

create table if not exists public.members (
  room            text not null check (room ~ '^[a-z0-9-]{1,32}$'),
  user_id         uuid not null default auth.uid() references auth.users(id) on delete cascade,
  session_id      text not null,
  name            text not null check (char_length(name) between 1 and 24),
  about           text not null default '' check (char_length(about) <= 80),
  vibes           text[] not null default '{}' check (cardinality(vibes) <= 8),
  status          text not null default 'open' check (status in ('open','away')),
  chatting        boolean not null default false,
  chatting_since  timestamptz,
  full_matches    boolean not null default false,
  joined_at       timestamptz not null default now(),
  last_seen       timestamptz not null default now(),
  primary key (room, user_id)
);

create table if not exists public.waves (
  room        text not null,
  from_user   uuid not null default auth.uid() references auth.users(id) on delete cascade,
  to_user     uuid not null references auth.users(id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (room, from_user, to_user),
  check (from_user <> to_user)
);

create table if not exists public.selfies (
  room        text not null,
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  photo       text not null check (char_length(photo) <= 70000 and photo like 'data:image/jpeg;base64,%'),
  find        text not null default '' check (char_length(find) <= 60),
  updated_at  timestamptz not null default now(),
  primary key (room, user_id)
);

create table if not exists public.pings (
  id          bigint generated always as identity primary key,
  room        text not null,
  from_user   uuid not null default auth.uid() references auth.users(id) on delete cascade,
  to_user     uuid not null references auth.users(id) on delete cascade,
  kind        text not null check (kind in ('omw','omw_ok','omw_no','free')),
  created_at  timestamptz not null default now()
);

create table if not exists public.blocks (
  blocker     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  blocked     uuid not null references auth.users(id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (blocker, blocked)
);

create table if not exists public.reports (
  id          bigint generated always as identity primary key,
  reporter    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  reported    uuid not null references auth.users(id) on delete cascade,
  room        text,
  reason      text not null default 'not_them' check (reason in ('not_them','harassment','fake','other')),
  created_at  timestamptz not null default now()
);

create table if not exists public.banned (
  user_id     uuid primary key references auth.users(id) on delete cascade,
  reason      text,
  created_at  timestamptz not null default now()
);

create table if not exists public.push_tokens (
  user_id     uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  token       text not null check (char_length(token) <= 200),
  updated_at  timestamptz not null default now()
);

-- Written only by the notify function (service role); used for rate limiting.
create table if not exists public.push_log (
  id          bigint generated always as identity primary key,
  from_user   uuid not null,
  to_user     uuid not null,
  kind        text not null,
  created_at  timestamptz not null default now()
);

create index if not exists waves_to_idx on public.waves (room, to_user);
create index if not exists pings_to_idx on public.pings (to_user, created_at desc);
create index if not exists push_log_idx on public.push_log (from_user, created_at desc);

-- ── Helper functions (run with owner rights so policies don't recurse) ─────

create or replace function public.is_banned(u uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from banned where user_id = u)
$$;

create or replace function public.is_member(r text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from members where room = r and user_id = auth.uid())
$$;

create or replace function public.is_blocked_between(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from blocks where (blocker = a and blocked = b) or (blocker = b and blocked = a))
$$;

create or replace function public.is_mutual(r text, a uuid, b uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from waves where room = r and from_user = a and to_user = b)
     and exists (select 1 from waves where room = r and from_user = b and to_user = a)
     and not is_blocked_between(a, b)
$$;

-- Lets a person delete their own account and everything tied to it (Apple requires this).
create or replace function public.delete_me() returns void
language sql security definer set search_path = public, auth as $$
  delete from auth.users where id = auth.uid();
$$;
revoke all on function public.delete_me() from public, anon;
grant execute on function public.delete_me() to authenticated;

-- ── Row level security ─────────────────────────────────────────────────

alter table public.members     enable row level security;
alter table public.waves       enable row level security;
alter table public.selfies     enable row level security;
alter table public.pings       enable row level security;
alter table public.blocks      enable row level security;
alter table public.reports     enable row level security;
alter table public.banned      enable row level security;
alter table public.push_tokens enable row level security;
alter table public.push_log    enable row level security;

-- members: you see cards only in a room you're in, and never people you blocked or who blocked you.
drop policy if exists members_read on public.members;
create policy members_read on public.members for select to authenticated
  using (user_id = auth.uid()
         or (is_member(room) and not is_banned(auth.uid()) and not is_blocked_between(auth.uid(), user_id)));
drop policy if exists members_insert on public.members;
create policy members_insert on public.members for insert to authenticated
  with check (user_id = auth.uid() and not is_banned(auth.uid()));
drop policy if exists members_update on public.members;
create policy members_update on public.members for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid() and not is_banned(auth.uid()));
drop policy if exists members_delete on public.members;
create policy members_delete on public.members for delete to authenticated
  using (user_id = auth.uid());

-- waves: you only ever see waves you sent or received.
drop policy if exists waves_read on public.waves;
create policy waves_read on public.waves for select to authenticated
  using (from_user = auth.uid() or to_user = auth.uid());
drop policy if exists waves_insert on public.waves;
create policy waves_insert on public.waves for insert to authenticated
  with check (from_user = auth.uid() and is_member(room) and not is_banned(auth.uid())
              and not is_blocked_between(auth.uid(), to_user)
              and exists (select 1 from public.members m where m.room = waves.room and m.user_id = waves.to_user));
drop policy if exists waves_delete on public.waves;
create policy waves_delete on public.waves for delete to authenticated
  using (from_user = auth.uid());

-- selfies: your own, plus those of people you have a mutual wave with. Enforced here, not in the app.
drop policy if exists selfies_read on public.selfies;
create policy selfies_read on public.selfies for select to authenticated
  using (user_id = auth.uid() or is_mutual(room, auth.uid(), user_id));
drop policy if exists selfies_write on public.selfies;
create policy selfies_write on public.selfies for insert to authenticated
  with check (user_id = auth.uid() and not is_banned(auth.uid()));
drop policy if exists selfies_update on public.selfies;
create policy selfies_update on public.selfies for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists selfies_delete on public.selfies;
create policy selfies_delete on public.selfies for delete to authenticated
  using (user_id = auth.uid());

-- pings ("on my way", replies, "free again"): only between mutual matches.
drop policy if exists pings_read on public.pings;
create policy pings_read on public.pings for select to authenticated
  using (from_user = auth.uid() or to_user = auth.uid());
drop policy if exists pings_insert on public.pings;
create policy pings_insert on public.pings for insert to authenticated
  with check (from_user = auth.uid() and is_mutual(room, auth.uid(), to_user) and not is_banned(auth.uid()));

-- blocks: you manage and see only your own.
drop policy if exists blocks_own on public.blocks;
create policy blocks_own on public.blocks for all to authenticated
  using (blocker = auth.uid()) with check (blocker = auth.uid() and blocked <> auth.uid());

-- reports: anyone can file; only you (in the dashboard) can read them.
drop policy if exists reports_insert on public.reports;
create policy reports_insert on public.reports for insert to authenticated
  with check (reporter = auth.uid() and reported <> auth.uid());

-- bans: people can only check their own.
drop policy if exists banned_own on public.banned;
create policy banned_own on public.banned for select to authenticated
  using (user_id = auth.uid());

-- push tokens: your own only.
drop policy if exists push_own on public.push_tokens;
create policy push_own on public.push_tokens for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- push_log: no policies, so only the server function can use it.

-- ── Live updates ────────────────────────────────────────────────────────

do $$
declare t text;
begin
  foreach t in array array['members','waves','selfies','pings'] loop
    if not exists (select 1 from pg_publication_tables
                   where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

-- ── Automatic clean-up ─────────────────────────────────────────────────

create or replace function public.wave_cleanup() returns void
language sql security definer set search_path = public as $$
  delete from members  where last_seen  < now() - interval '3 hours';
  delete from selfies  s where not exists (select 1 from members m where m.room = s.room and m.user_id = s.user_id);
  delete from waves    w where not exists (select 1 from members m where m.room = w.room and m.user_id = w.from_user)
                          or not exists (select 1 from members m where m.room = w.room and m.user_id = w.to_user);
  delete from pings    where created_at < now() - interval '12 hours';
  delete from push_log where created_at < now() - interval '1 day';
$$;

-- Runs every 15 minutes if pg_cron is enabled (Database → Extensions → pg_cron).
do $$
begin
  create extension if not exists pg_cron;
  perform cron.unschedule('wave-cleanup') where exists (select 1 from cron.job where jobname = 'wave-cleanup');
  perform cron.schedule('wave-cleanup', '*/15 * * * *', 'select public.wave_cleanup()');
exception when others then
  raise notice 'pg_cron not available. Enable it under Database → Extensions, then run this file again.';
end $$;

-- ── Handy queries for you ──────────────────────────────────────────────
-- Reports, most-reported first:
--   select reported, count(*) as reports, array_agg(distinct reason) as reasons, max(created_at) as latest
--   from public.reports group by reported order by reports desc;
-- Ban:   insert into public.banned (user_id, reason) values ('PASTE-ID', 'misleading note');
--        delete from public.members where user_id = 'PASTE-ID';
-- Unban: delete from public.banned where user_id = 'PASTE-ID';
