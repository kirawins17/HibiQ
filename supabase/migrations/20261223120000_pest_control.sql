-- Pest Control: bug reports, ideas and fan art from inside HibiQ.
-- Only adds new things, all named pest_*. Nothing here can be read or written with the app's public key:
-- the two edge functions (pest-report, pest-mine) are the only way in and out, with the service role.

create table public.pest_people (
  report_id  text primary key check (report_id ~ '^HQ-[0-9A-HJKMNP-TV-Z]{10}$'),
  key_hash   text not null check (key_hash ~ '^[0-9a-f]{64}$'),   -- SHA-256 of a key only that install has
  created_at timestamptz not null default now()
);

create table public.pest_reports (
  id          uuid primary key default gen_random_uuid(),
  report_id   text not null references public.pest_people (report_id) on delete cascade,
  kind        text not null check (kind in ('bug', 'look', 'idea', 'art')),
  title       text not null check (char_length(title) between 3 and 100),
  body        text not null check (char_length(body) between 1 and 4000),
  steps       text check (char_length(steps) <= 2000 and (steps is null or kind = 'bug')),
  app_version text not null check (char_length(app_version) <= 20),
  os          text not null check (char_length(os) <= 60),
  style       text check (char_length(style) <= 40),
  log         text check (char_length(log) <= 20000),
  credit      text check (char_length(credit) <= 60),            -- the name to show with fan art, if any
  may_show    boolean not null default false,                    -- "HibiQ may show this"
  image_path  text,
  status      text not null default 'received' check (status in ('received', 'fixing', 'fixed')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index pest_reports_person on public.pest_reports (report_id, created_at desc);
create index pest_reports_created on public.pest_reports (created_at desc);

-- how often someone sent lately; `who` is an ID, 'all', or a hash of the connection that changes every day
create table public.pest_sends (
  who text not null,
  at  timestamptz not null default now()
);
create index pest_sends_who on public.pest_sends (who, at);

alter table public.pest_people  enable row level security;
alter table public.pest_reports enable row level security;
alter table public.pest_sends   enable row level security;
-- no policies on purpose: with RLS on that refuses everyone but the service role. The grants go as well.
revoke all on public.pest_people, public.pest_reports, public.pest_sends from anon, authenticated;
grant select, insert, update, delete on public.pest_people, public.pest_reports, public.pest_sends to service_role;

create function public.pest_touch() returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;
create trigger pest_reports_touch before update on public.pest_reports for each row execute function public.pest_touch();

-- One report, with its limits checked in the same step so quick repeats cannot slip past them:
-- 5 an hour for an ID, 10 an hour for a connection, 500 a day in all.
create function public.pest_submit(p_report_id text, p_key_hash text, p_net text, p jsonb) returns uuid
language plpgsql set search_path = '' as $$
declare
  v_id uuid;
begin
  perform pg_advisory_xact_lock(hashtext('pest_submit'));
  delete from public.pest_sends where at < now() - interval '1 day';
  if (select count(*) from public.pest_sends where who = p_report_id and at > now() - interval '1 hour') >= 5
     or (select count(*) from public.pest_sends where who = p_net and at > now() - interval '1 hour') >= 10
     or (select count(*) from public.pest_sends where who = 'all') >= 500 then
    raise exception 'pest_too_many';
  end if;
  insert into public.pest_people (report_id, key_hash) values (p_report_id, p_key_hash) on conflict (report_id) do nothing;
  if not exists (select 1 from public.pest_people where report_id = p_report_id and key_hash = p_key_hash) then
    raise exception 'pest_wrong_key';
  end if;
  insert into public.pest_reports (report_id, kind, title, body, steps, app_version, os, style, log, credit, may_show)
  values (p_report_id, p ->> 'kind', p ->> 'title', p ->> 'body', p ->> 'steps', p ->> 'app_version', p ->> 'os',
          p ->> 'style', p ->> 'log', p ->> 'credit', coalesce((p ->> 'may_show')::boolean, false))
  returning id into v_id;
  insert into public.pest_sends (who) values (p_report_id), (p_net), ('all');
  return v_id;
end $$;

-- a person's own list: only with the ID and its key, and only what the list shows
create function public.pest_mine(p_report_id text, p_key_hash text)
returns table (id uuid, kind text, title text, status text, created_at timestamptz)
language sql stable set search_path = '' as $$
  select r.id, r.kind, r.title, r.status, r.created_at
  from public.pest_reports r join public.pest_people p using (report_id)
  where p.report_id = p_report_id and p.key_hash = p_key_hash
  order by r.created_at desc limit 50
$$;

revoke all on function public.pest_submit(text, text, text, jsonb), public.pest_mine(text, text), public.pest_touch() from public, anon, authenticated;
grant execute on function public.pest_submit(text, text, text, jsonb), public.pest_mine(text, text) to service_role;

-- pictures: private, 5 MB, three kinds. No storage policies, so again only the service role gets in.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('pest-images', 'pest-images', false, 5242880, array['image/png', 'image/jpeg', 'image/webp']);
