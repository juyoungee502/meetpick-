-- Incremental migration for meetpick-v2; does not modify other projects.
begin;
create table meetpick_private.finalizations (
  meeting_code text primary key references meetpick_private.meetings(code) on delete cascade,
  day integer not null, start_time text not null, end_time text not null,
  finalized_at timestamptz not null default now()
);
alter table meetpick_private.finalizations enable row level security;
revoke all on meetpick_private.finalizations from public, anon, authenticated;

create function meetpick_private.prevent_finalized_response_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from meetpick_private.meetings where code = new.meeting_code for update;
  if exists (select 1 from meetpick_private.finalizations where meeting_code = new.meeting_code) then
    raise exception 'MEETING_FINALIZED';
  end if;
  return new;
end $$;
revoke all on function meetpick_private.prevent_finalized_response_change() from public, anon, authenticated;
create trigger meetpick_prevent_finalized_response_change before insert or update on meetpick_private.responses
for each row execute function meetpick_private.prevent_finalized_response_change();

create function public.meetpick_get_final(p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m meetpick_private.meetings; f meetpick_private.finalizations;
begin
  select * into m from meetpick_private.meetings where code = pg_catalog.upper(p_code);
  if not found then raise exception 'MEETING_NOT_FOUND'; end if;
  if m.expires_at < now() then raise exception 'MEETING_EXPIRED'; end if;
  select * into f from meetpick_private.finalizations where meeting_code = m.code;
  if not found then return pg_catalog.jsonb_build_object('finalization', null); end if;
  return pg_catalog.jsonb_build_object('finalization', pg_catalog.jsonb_build_object(
    'day', f.day, 'startTime', f.start_time, 'endTime', f.end_time, 'finalizedAt', f.finalized_at));
end $$;

create function public.meetpick_finalize(p_code text, p_host_token text, p_day integer, p_start text, p_end text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m meetpick_private.meetings; f meetpick_private.finalizations; start_min integer; end_min integer; minute integer; period text; total integer;
begin
  select * into m from meetpick_private.meetings where code = pg_catalog.upper(p_code) for update;
  if not found then raise exception 'MEETING_NOT_FOUND'; end if;
  if m.expires_at < now() then raise exception 'MEETING_EXPIRED'; end if;
  if p_host_token is null or m.host_token_hash <> meetpick_private.hash_token(p_host_token) then raise exception 'INVALID_HOST_TOKEN'; end if;
  if exists(select 1 from meetpick_private.finalizations where meeting_code = m.code) then raise exception 'MEETING_FINALIZED'; end if;
  select pg_catalog.count(*) into total from meetpick_private.responses where meeting_code = m.code;
  if total < m.participant_limit then raise exception 'RESPONSES_INCOMPLETE'; end if;
  if p_day is null or p_day not between m.range_start and m.range_end or p_start is null or p_end is null
    or p_start !~ '^([01][0-9]|2[0-3]):(00|30)$' or p_end !~ '^(([01][0-9]|2[0-3]):(00|30)|24:00)$' then raise exception 'INVALID_FINAL_TIME'; end if;
  start_min := pg_catalog.substring(p_start,1,2)::integer * 60 + pg_catalog.substring(p_start,4,2)::integer;
  end_min := pg_catalog.substring(p_end,1,2)::integer * 60 + pg_catalog.substring(p_end,4,2)::integer;
  if start_min < 360 or end_min <= start_min or end_min > 1440 then raise exception 'INVALID_FINAL_TIME'; end if;
  minute := start_min;
  while minute < end_min loop
    period := case when minute < 720 then 'morning' when minute < 1080 then 'afternoon' else 'evening' end;
    if exists (select 1 from meetpick_private.responses r where r.meeting_code = m.code and not coalesce(
      (r.availability -> p_day::text -> 'periods') ? period
      and (r.availability -> p_day::text ->> 'startTime' is null or r.availability -> p_day::text ->> 'startTime' <= pg_catalog.lpad((minute / 60)::text, 2, '0') || ':' || pg_catalog.lpad((minute % 60)::text, 2, '0'))
      and (r.availability -> p_day::text ->> 'endTime' is null or r.availability -> p_day::text ->> 'endTime' >= pg_catalog.lpad(((minute + 30) / 60)::text, 2, '0') || ':' || pg_catalog.lpad(((minute + 30) % 60)::text, 2, '0')), false)) then raise exception 'NOT_ALL_AVAILABLE'; end if;
    minute := minute + 30;
  end loop;
  insert into meetpick_private.finalizations(meeting_code, day, start_time, end_time) values (m.code, p_day, p_start, p_end) returning * into f;
  return pg_catalog.jsonb_build_object('finalization', pg_catalog.jsonb_build_object('day', f.day, 'startTime', f.start_time, 'endTime', f.end_time, 'finalizedAt', f.finalized_at));
end $$;
revoke all on function public.meetpick_get_final(text) from public, anon, authenticated;
revoke all on function public.meetpick_finalize(text,text,integer,text,text) from public, anon, authenticated;
grant execute on function public.meetpick_get_final(text) to anon, authenticated;
grant execute on function public.meetpick_finalize(text,text,integer,text,text) to anon, authenticated;
commit;
