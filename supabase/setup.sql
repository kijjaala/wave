-- Wave: run once in Supabase → SQL Editor → New query → Run.
-- Safe to run again after changes.
--
-- What lives here:
--   venues        approved hotspots (only you add these) + a secret QR code each
--   profiles      your name and interests
--   checkins      proof you're at a venue (location or QR), valid 6 hours
--   members       your card in a venue's room while you're there
--   waves         who waved at whom
--   matches       created automatically when two people wave at each other
--   messages      chat between matches: open 24 h, longer if both tap "Keep in touch"
--   selfies       tonight's selfie + "where I am" note, visible only to mutual matches
--   pings         "on my way", replies, "free again"
--   blocks, reports, banned, push_tokens, push_log
--
-- The server, not the app, decides who can see what.

-- ── Venues (hotspots) ─────────────────────────────────────────────────

create table if not exists public.venues (
  id          text primary key check (id ~ '^[a-z0-9-]{1,32}$'),
  name        text not null check (char_length(name) between 1 and 60),
  kind        text not null default 'bar' check (kind in ('bar','club','restaurant','lounge','other')),
  area        text not null default '' check (char_length(area) <= 40),
  lat         double precision not null,
  lng         double precision not null,
  radius_m    integer not null default 150 check (radius_m between 30 and 1000),
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);

-- The QR code secret is kept apart so the app can never read it.
create table if not exists public.venue_secrets (
  venue_id    text primary key references public.venues(id) on delete cascade,
  qr_code     text not null default substr(md5(random()::text || clock_timestamp()::text), 1, 16)
);

create or replace function public.venue_secret_on_insert() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into venue_secrets (venue_id) values (new.id) on conflict do nothing;
  return new;
end $$;
drop trigger if exists venue_secret_on_insert on public.venues;
create trigger venue_secret_on_insert after insert on public.venues
  for each row execute function public.venue_secret_on_insert();

-- ── People ────────────────────────────────────────────────────────────

create table if not exists public.profiles (
  user_id     uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  name        text not null check (char_length(name) between 1 and 24),
  interests   text[] not null check (cardinality(interests) between 3 and 7),
  updated_at  timestamptz not null default now()
);

create table if not exists public.checkins (
  user_id     uuid not null references auth.users(id) on delete cascade,
  venue_id    text not null references public.venues(id) on delete cascade,
  method      text not null check (method in ('location','qr')),
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null,
  primary key (user_id, venue_id)
);

create table if not exists public.members (
  room            text not null references public.venues(id) on delete cascade,
  user_id         uuid not null default auth.uid() references auth.users(id) on delete cascade,
  session_id      text not null,
  name            text not null check (char_length(name) between 1 and 24),
  about           text not null default '' check (char_length(about) <= 80),
  interests       text[] not null default '{}' check (cardinality(interests) <= 7),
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

-- ── Matches and chat ─────────────────────────────────────────────────

create table if not exists public.matches (
  id          bigint generated always as identity primary key,
  user_a      uuid references auth.users(id) on delete set null,
  user_b      uuid references auth.users(id) on delete set null,
  venue_id    text,
  matched_at  timestamptz not null default now(),
  name_a      text,
  name_b      text,
  interests_a text[] not null default '{}',
  interests_b text[] not null default '{}',
  keep_a      boolean not null default false,
  keep_b      boolean not null default false,
  ended_at    timestamptz,
  check (user_a < user_b)
);
alter table public.matches add column if not exists name_a text;
alter table public.matches add column if not exists name_b text;
alter table public.matches add column if not exists interests_a text[] not null default '{}';
alter table public.matches add column if not exists interests_b text[] not null default '{}';
create unique index if not exists matches_one_open_per_pair on public.matches (user_a, user_b) where ended_at is null;

create table if not exists public.messages (
  id          bigint generated always as identity primary key,
  match_id    bigint not null references public.matches(id) on delete cascade,
  from_user   uuid default auth.uid() references auth.users(id) on delete set null,
  body        text not null check (char_length(body) between 1 and 1000),
  created_at  timestamptz not null default now()
);
create index if not exists messages_match_idx on public.messages (match_id, created_at);

-- ── Safety ────────────────────────────────────────────────────────────

create table if not exists public.blocks (
  blocker     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  blocked     uuid not null references auth.users(id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (blocker, blocked)
);

create table if not exists public.reports (
  id          bigint generated always as identity primary key,
  reporter    uuid default auth.uid() references auth.users(id) on delete set null,
  reported    uuid references auth.users(id) on delete set null,
  reported_phone text,
  room        text,
  match_id    bigint references public.matches(id) on delete set null,
  reason      text not null default 'not_them' check (reason in ('not_them','harassment','fake','chat','other')),
  created_at  timestamptz not null default now()
);
alter table public.reports add column if not exists match_id bigint references public.matches(id) on delete set null;
alter table public.reports add column if not exists reported_phone text;

create table if not exists public.banned (
  user_id     uuid primary key,
  phone       text,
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
create index if not exists members_live_idx on public.members (room, last_seen);

-- ── Helper functions (run with owner rights so policies don't recurse) ─────

-- Banned by account or by phone number (so a new account on the same number stays banned).
create or replace function public.is_banned(u uuid) returns boolean
language sql stable security definer set search_path = public, auth as $$
  select exists (select 1 from banned b where b.user_id = u
                 or (b.phone is not null and b.phone = (select phone from auth.users where id = u)))
$$;

-- Record the phone number with every ban and report, so they survive account deletion.
create or replace function public.fill_banned_phone() returns trigger
language plpgsql security definer set search_path = public, auth as $$
begin
  if new.phone is null then new.phone := (select phone from auth.users where id = new.user_id); end if;
  return new;
end $$;
drop trigger if exists fill_banned_phone on public.banned;
create trigger fill_banned_phone before insert on public.banned
  for each row execute function public.fill_banned_phone();

create or replace function public.fill_report_phone() returns trigger
language plpgsql security definer set search_path = public, auth as $$
begin
  new.reported_phone := (select phone from auth.users where id = new.reported);
  return new;
end $$;
drop trigger if exists fill_report_phone on public.reports;
create trigger fill_report_phone before insert on public.reports
  for each row execute function public.fill_report_phone();

create or replace function public.is_member(r text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from members where room = r and user_id = auth.uid())
$$;

create or replace function public.has_checkin(r text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from checkins where venue_id = r and user_id = auth.uid() and expires_at > now())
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

-- A chat is open for 24 hours after the match, or for good if both tapped "Keep in touch".
create or replace function public.match_is_open(m public.matches) returns boolean
language sql stable as $$
  select m.ended_at is null and (m.matched_at > now() - interval '24 hours' or (m.keep_a and m.keep_b))
$$;

create or replace function public.in_match(mid bigint) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from matches where id = mid and auth.uid() in (user_a, user_b))
$$;

-- ── Actions the app calls ───────────────────────────────────────────────

-- Check in at a venue by location (within its radius) or by its QR code.
create or replace function public.check_in(p_venue text, p_lat double precision default null,
                                           p_lng double precision default null, p_code text default null)
returns text language plpgsql security definer set search_path = public as $$
declare v venues; dist double precision; how text;
begin
  if auth.uid() is null then return 'not_signed_in'; end if;
  if is_banned(auth.uid()) then return 'banned'; end if;
  select * into v from venues where id = p_venue and active;
  if not found then return 'no_venue'; end if;

  if p_code is not null then
    if not exists (select 1 from venue_secrets where venue_id = p_venue and qr_code = p_code) then return 'bad_code'; end if;
    how := 'qr';
  elsif p_lat is not null and p_lng is not null then
    dist := 2 * 6371000 * asin(sqrt(
              power(sin(radians(p_lat - v.lat) / 2), 2) +
              cos(radians(v.lat)) * cos(radians(p_lat)) * power(sin(radians(p_lng - v.lng) / 2), 2)));
    if dist > v.radius_m then return 'too_far'; end if;
    how := 'location';
  else
    return 'missing';
  end if;

  insert into checkins (user_id, venue_id, method, created_at, expires_at)
  values (auth.uid(), p_venue, how, now(), now() + interval '6 hours')
  on conflict (user_id, venue_id) do update
    set method = excluded.method, created_at = now(), expires_at = excluded.expires_at;
  return 'ok';
end $$;

-- The Hotspots tab. Counts only; under 5 people shows as "a few" so nobody can be singled out.
create or replace function public.hotspots()
returns table (id text, name text, kind text, area text, lat double precision, lng double precision,
               here integer, few boolean, open_to_meet integer, interests jsonb)
language sql stable security definer set search_path = public as $$
  select v.id, v.name, v.kind, v.area, v.lat, v.lng,
         case when c.n >= 5 then c.n end,
         c.n between 1 and 4,
         case when c.n >= 5 then c.open_n end,
         case when c.n >= 5 then coalesce(t.tops, '[]'::jsonb) else '[]'::jsonb end
  from venues v
  cross join lateral (
    select count(*)::int as n, (count(*) filter (where m.status = 'open'))::int as open_n
    from members m where m.room = v.id and m.last_seen > now() - interval '30 minutes'
  ) c
  left join lateral (
    select jsonb_agg(jsonb_build_object('name', x.i, 'count', x.cnt) order by x.cnt desc) as tops
    from (select i, count(*)::int as cnt from members m, unnest(m.interests) i
          where m.room = v.id and m.last_seen > now() - interval '30 minutes'
          group by i order by count(*) desc limit 5) x
  ) t on true
  where v.active and auth.uid() is not null
  order by c.n desc, v.name
$$;

-- "Keep in touch": the chat stays open after 24 hours once both have tapped it.
create or replace function public.set_keep(p_match bigint, p_keep boolean) returns void
language sql security definer set search_path = public as $$
  update matches set
    keep_a = case when user_a = auth.uid() then p_keep else keep_a end,
    keep_b = case when user_b = auth.uid() then p_keep else keep_b end
  where id = p_match and auth.uid() in (user_a, user_b) and ended_at is null;
$$;

-- Unmatch: ends the chat for both and removes my wave.
create or replace function public.end_match(p_match bigint) returns void
language plpgsql security definer set search_path = public as $$
declare m matches;
begin
  update matches set ended_at = now() where id = p_match and auth.uid() in (user_a, user_b) and ended_at is null
  returning * into m;
  if found then
    delete from waves where from_user = auth.uid()
      and to_user = case when m.user_a = auth.uid() then m.user_b else m.user_a end;
  end if;
end $$;

-- Lets a person delete their own account and everything tied to it (Apple requires this).
-- Exceptions, for safety: chats that were reported, the reports, and bans are kept
-- for review (reported chats up to 12 months), without the deleted account attached.
create or replace function public.delete_me() returns void
language plpgsql security definer set search_path = public, auth as $$
declare me uuid := auth.uid();
begin
  if me is null then return; end if;
  update matches set ended_at = coalesce(ended_at, now()) where me in (user_a, user_b);
  delete from matches mt where me in (mt.user_a, mt.user_b)
    and not exists (select 1 from reports r where r.match_id = mt.id);
  delete from auth.users where id = me;
end $$;

revoke all on function public.check_in(text, double precision, double precision, text) from public, anon;
revoke all on function public.hotspots() from public, anon;
revoke all on function public.set_keep(bigint, boolean) from public, anon;
revoke all on function public.end_match(bigint) from public, anon;
revoke all on function public.delete_me() from public, anon;
grant execute on function public.check_in(text, double precision, double precision, text) to authenticated;
grant execute on function public.hotspots() to authenticated;
grant execute on function public.set_keep(bigint, boolean) to authenticated;
grant execute on function public.end_match(bigint) to authenticated;
grant execute on function public.delete_me() to authenticated;

-- ── Automatic matches ─────────────────────────────────────────────────

-- When a wave makes things mutual, open a match (and its chat).
create or replace function public.match_on_wave() returns trigger
language plpgsql security definer set search_path = public as $$
declare a uuid := least(new.from_user, new.to_user); b uuid := greatest(new.from_user, new.to_user);
begin
  if exists (select 1 from waves where room = new.room and from_user = new.to_user and to_user = new.from_user)
     and not is_blocked_between(new.from_user, new.to_user) then
    -- Close an old match between the two that has run out.
    update matches set ended_at = now()
      where user_a = a and user_b = b and ended_at is null and not match_is_open(matches);
    -- Names and interests are copied in, so the chat still makes sense after people leave the venue.
    insert into matches (user_a, user_b, venue_id, name_a, name_b, interests_a, interests_b)
    select a, b, new.room, ma.name, mb.name, coalesce(ma.interests, '{}'), coalesce(mb.interests, '{}')
    from (select 1) x
    left join members ma on ma.room = new.room and ma.user_id = a
    left join members mb on mb.room = new.room and mb.user_id = b
    on conflict do nothing;
  end if;
  return new;
end $$;
drop trigger if exists match_on_wave on public.waves;
create trigger match_on_wave after insert on public.waves
  for each row execute function public.match_on_wave();

-- Blocking someone ends any match with them.
create or replace function public.end_match_on_block() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update matches set ended_at = now()
    where ended_at is null and user_a = least(new.blocker, new.blocked) and user_b = greatest(new.blocker, new.blocked);
  return new;
end $$;
drop trigger if exists end_match_on_block on public.blocks;
create trigger end_match_on_block after insert on public.blocks
  for each row execute function public.end_match_on_block();

-- ── Row level security ─────────────────────────────────────────────────

alter table public.venues        enable row level security;
alter table public.venue_secrets enable row level security;
alter table public.profiles      enable row level security;
alter table public.checkins      enable row level security;
alter table public.members       enable row level security;
alter table public.waves         enable row level security;
alter table public.selfies       enable row level security;
alter table public.pings         enable row level security;
alter table public.matches       enable row level security;
alter table public.messages      enable row level security;
alter table public.blocks        enable row level security;
alter table public.reports       enable row level security;
alter table public.banned        enable row level security;
alter table public.push_tokens   enable row level security;
alter table public.push_log      enable row level security;
-- venue_secrets and push_log have no policies: only the server can use them.

drop policy if exists venues_read on public.venues;
create policy venues_read on public.venues for select to authenticated using (active);

drop policy if exists profiles_own on public.profiles;
create policy profiles_own on public.profiles for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists checkins_own on public.checkins;
create policy checkins_own on public.checkins for select to authenticated using (user_id = auth.uid());

-- members: cards are visible only to people checked in to the same room, never across a block.
drop policy if exists members_read on public.members;
create policy members_read on public.members for select to authenticated
  using (user_id = auth.uid()
         or (is_member(room) and not is_banned(auth.uid()) and not is_blocked_between(auth.uid(), user_id)));
drop policy if exists members_insert on public.members;
create policy members_insert on public.members for insert to authenticated
  with check (user_id = auth.uid() and not is_banned(auth.uid()) and has_checkin(room));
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

-- selfies: your own, plus those of people you have a mutual wave with.
drop policy if exists selfies_read on public.selfies;
create policy selfies_read on public.selfies for select to authenticated
  using (user_id = auth.uid() or is_mutual(room, auth.uid(), user_id));
drop policy if exists selfies_write on public.selfies;
create policy selfies_write on public.selfies for insert to authenticated
  with check (user_id = auth.uid() and not is_banned(auth.uid()) and has_checkin(room));
drop policy if exists selfies_update on public.selfies;
create policy selfies_update on public.selfies for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists selfies_delete on public.selfies;
create policy selfies_delete on public.selfies for delete to authenticated
  using (user_id = auth.uid());

-- pings: only between mutual matches in the same room.
drop policy if exists pings_read on public.pings;
create policy pings_read on public.pings for select to authenticated
  using (from_user = auth.uid() or to_user = auth.uid());
drop policy if exists pings_insert on public.pings;
create policy pings_insert on public.pings for insert to authenticated
  with check (from_user = auth.uid() and is_mutual(room, auth.uid(), to_user) and not is_banned(auth.uid()));

-- matches: the two people in it can see it; changes go through set_keep / end_match.
drop policy if exists matches_read on public.matches;
create policy matches_read on public.matches for select to authenticated
  using (auth.uid() in (user_a, user_b));

-- messages: readable by the two people in the match; sendable only while the chat is open.
-- Links are allowed only once both have tapped "Keep in touch".
drop policy if exists messages_read on public.messages;
create policy messages_read on public.messages for select to authenticated
  using (in_match(match_id));
drop policy if exists messages_insert on public.messages;
create policy messages_insert on public.messages for insert to authenticated
  with check (
    from_user = auth.uid() and not is_banned(auth.uid())
    and exists (
      select 1 from public.matches m
      where m.id = messages.match_id and auth.uid() in (m.user_a, m.user_b)
        and public.match_is_open(m)
        and not public.is_blocked_between(m.user_a, m.user_b)
        and (messages.body !~* '(https?://|www\.|\.(com|net|org|ug|me|link|ly)(/|\s|$))' or (m.keep_a and m.keep_b))
    ));

drop policy if exists blocks_own on public.blocks;
create policy blocks_own on public.blocks for all to authenticated
  using (blocker = auth.uid()) with check (blocker = auth.uid() and blocked <> auth.uid());

drop policy if exists reports_insert on public.reports;
create policy reports_insert on public.reports for insert to authenticated
  with check (reporter = auth.uid() and reported <> auth.uid()
              and (match_id is null or in_match(match_id)));

drop policy if exists banned_own on public.banned;
create policy banned_own on public.banned for select to authenticated using (user_id = auth.uid());

drop policy if exists push_own on public.push_tokens;
create policy push_own on public.push_tokens for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ── Friends ───────────────────────────────────────────────────────────
-- Friends come from phone contacts. The app sends SHA-256 hashes of the numbers in
-- the person's contacts; the server keeps only the links to people who are on Wave
-- and throws the rest away. Two people are friends only if each has saved the
-- other's number, and both have turned on "Show friends I'm on Wave".
-- A friend sees which venue you're at only if you share with them (all friends,
-- or friends you pick), you haven't hidden from them, you're not invisible
-- tonight, and you're "Open" in that room.

do $$ begin
  create schema if not exists extensions;
  create extension if not exists pgcrypto with schema extensions;
exception when others then raise notice 'pgcrypto: %', sqlerrm;
end $$;

alter table public.profiles add column if not exists discoverable boolean not null default false;
alter table public.profiles add column if not exists share_mode text not null default 'nobody'
  check (share_mode in ('nobody','all','picked'));
alter table public.profiles add column if not exists ghost_until timestamptz;
alter table public.profiles add column if not exists phone_hash text;
alter table public.profiles add column if not exists contacts_synced_at timestamptz;
create index if not exists profiles_phone_hash_idx on public.profiles (phone_hash);

-- Fill in the phone hash from the sign-in number (the app can't set it).
create or replace function public.profile_phone_hash() returns trigger
language plpgsql security definer set search_path = public, auth, extensions as $$
begin
  new.phone_hash := (select encode(extensions.digest(regexp_replace(u.phone, '\D', '', 'g'), 'sha256'), 'hex')
                     from auth.users u where u.id = new.user_id and u.phone is not null);
  return new;
end $$;
drop trigger if exists profile_phone_hash on public.profiles;
create trigger profile_phone_hash before insert or update of user_id on public.profiles
  for each row execute function public.profile_phone_hash();

create table if not exists public.contact_links (
  owner       uuid not null references auth.users(id) on delete cascade,
  contact     uuid not null references auth.users(id) on delete cascade,
  primary key (owner, contact)
);

create table if not exists public.friend_hidden (
  owner       uuid not null default auth.uid() references auth.users(id) on delete cascade,
  hidden      uuid not null references auth.users(id) on delete cascade,
  primary key (owner, hidden)
);

create table if not exists public.share_picked (
  owner       uuid not null default auth.uid() references auth.users(id) on delete cascade,
  friend      uuid not null references auth.users(id) on delete cascade,
  primary key (owner, friend)
);

alter table public.contact_links enable row level security;  -- no policies: only server functions
alter table public.friend_hidden enable row level security;
alter table public.share_picked  enable row level security;

drop policy if exists friend_hidden_own on public.friend_hidden;
create policy friend_hidden_own on public.friend_hidden for all to authenticated
  using (owner = auth.uid()) with check (owner = auth.uid() and hidden <> auth.uid());
drop policy if exists share_picked_own on public.share_picked;
create policy share_picked_own on public.share_picked for all to authenticated
  using (owner = auth.uid()) with check (owner = auth.uid() and friend <> auth.uid());

create or replace function public.are_friends(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select a <> b
     and exists (select 1 from contact_links where owner = a and contact = b)
     and exists (select 1 from contact_links where owner = b and contact = a)
     and exists (select 1 from profiles where user_id = a and discoverable)
     and exists (select 1 from profiles where user_id = b and discoverable)
     and not is_blocked_between(a, b)
     and not is_banned(a) and not is_banned(b)
$$;

-- Replace my contact links with the Wave users found among these hashes. Returns my friend count.
create or replace function public.sync_contacts(p_hashes text[]) returns integer
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); n integer;
begin
  if me is null then return 0; end if;
  p_hashes := p_hashes[1:5000];
  delete from contact_links where owner = me;
  insert into contact_links (owner, contact)
    select me, p.user_id from profiles p
    where p.phone_hash = any (p_hashes) and p.user_id <> me
    on conflict do nothing;
  update profiles set contacts_synced_at = now() where user_id = me;
  select count(*) into n from contact_links c where c.owner = me and are_friends(me, c.contact);
  return n;
end $$;

-- My friends, and the venue each one is at if they share it with me.
-- "Not out" and "not sharing with you" look the same, so hiding is never revealed.
create or replace function public.my_friends()
returns table (user_id uuid, name text, venue_id text, venue_name text, here_since timestamptz, hidden_by_me boolean)
language sql stable security definer set search_path = public as $$
  select p.user_id, p.name,
         case when vis.ok then m.room end,
         case when vis.ok then v.name end,
         case when vis.ok then m.joined_at end,
         exists (select 1 from friend_hidden h where h.owner = auth.uid() and h.hidden = p.user_id)
  from contact_links c
  join profiles p on p.user_id = c.contact
  left join lateral (
    select mm.room, mm.joined_at from members mm
    where mm.user_id = p.user_id and mm.status = 'open' and mm.last_seen > now() - interval '30 minutes'
    order by mm.last_seen desc limit 1
  ) m on true
  left join venues v on v.id = m.room
  cross join lateral (select (
      m.room is not null
      and (p.share_mode = 'all'
           or (p.share_mode = 'picked' and exists (select 1 from share_picked sp where sp.owner = p.user_id and sp.friend = auth.uid())))
      and (p.ghost_until is null or p.ghost_until < now())
      and not exists (select 1 from friend_hidden h2 where h2.owner = p.user_id and h2.hidden = auth.uid())
    ) as ok) vis
  where c.owner = auth.uid() and are_friends(auth.uid(), p.user_id)
  order by (case when vis.ok then 0 else 1 end), p.name
$$;

revoke all on function public.sync_contacts(text[]) from public, anon;
revoke all on function public.my_friends() from public, anon;
revoke all on function public.are_friends(uuid, uuid) from public, anon;
grant execute on function public.sync_contacts(text[]) to authenticated;
grant execute on function public.my_friends() to authenticated;

-- ── Live updates ────────────────────────────────────────────────────────

do $$
declare t text;
begin
  foreach t in array array['members','waves','selfies','pings','matches','messages'] loop
    if not exists (select 1 from pg_publication_tables
                   where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

-- ── Automatic clean-up ─────────────────────────────────────────────────
-- Rooms: gone 3 hours after last activity. Chats: deleted 7 days after they close,
-- except chats that were reported, which are kept up to 12 months for review.

create or replace function public.wave_cleanup() returns void
language sql security definer set search_path = public as $$
  delete from members  where last_seen  < now() - interval '3 hours';
  delete from checkins where expires_at < now();
  delete from selfies  s where not exists (select 1 from members m where m.room = s.room and m.user_id = s.user_id);
  delete from waves    w where not exists (select 1 from members m where m.room = w.room and m.user_id = w.from_user)
                          or not exists (select 1 from members m where m.room = w.room and m.user_id = w.to_user);
  delete from pings    where created_at < now() - interval '12 hours';
  delete from push_log where created_at < now() - interval '1 day';
  update matches m set ended_at = now() where ended_at is null and not match_is_open(m);
  delete from matches mt
    where mt.ended_at < now() - interval '7 days'
      and not exists (select 1 from reports r where r.match_id = mt.id and r.created_at > now() - interval '12 months');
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
-- Add a hotspot (get lat/lng from Google Maps: long-press the spot):
--   insert into public.venues (id, name, kind, area, lat, lng)
--   values ('skyline-rooftop', 'Skyline Rooftop', 'bar', 'Kololo', 0.3301, 32.5903);
-- Its QR code link (paste into any QR generator and print it):
--   select 'wave://checkin/' || venue_id || '/' || qr_code from public.venue_secrets where venue_id = 'skyline-rooftop';
-- New QR code if one leaks:
--   update public.venue_secrets set qr_code = substr(md5(random()::text), 1, 16) where venue_id = 'skyline-rooftop';
-- Hide a venue:  update public.venues set active = false where id = 'skyline-rooftop';
--
-- Reports, most-reported first:
--   select reported, count(*) as reports, array_agg(distinct reason) as reasons, max(created_at) as latest
--   from public.reports group by reported order by reports desc;
-- Read a reported chat:
--   select m.created_at, m.from_user, m.body from public.messages m
--   where m.match_id = (select match_id from public.reports where id = REPORT-ID) order by m.created_at;
-- Ban:   insert into public.banned (user_id, reason) values ('PASTE-ID', 'harassment');
--        delete from public.members where user_id = 'PASTE-ID';
-- Unban: delete from public.banned where user_id = 'PASTE-ID';
