-- MeetPick v2: run once on the NEW, empty meetpick-v2 project only.
-- Tables are private; public RPCs enforce per-meeting capability tokens.
begin;

create schema meetpick_private;
revoke all on schema meetpick_private from public, anon, authenticated;

create table meetpick_private.meetings (
  code text primary key,
  name text not null check (char_length(name) between 2 and 30),
  participant_limit integer not null check (participant_limit between 2 and 30),
  year integer not null check (year between 2000 and 2100),
  month integer not null check (month between 0 and 11),
  range_start integer not null,
  range_end integer not null,
  host_token_hash text not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '45 days')
);
create table meetpick_private.responses (
  id text primary key,
  meeting_code text not null references meetpick_private.meetings(code) on delete cascade,
  token_hash text not null,
  is_host boolean not null default false,
  availability jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on meetpick_private.responses(meeting_code);
alter table meetpick_private.meetings enable row level security;
alter table meetpick_private.responses enable row level security;
revoke all on all tables in schema meetpick_private from public, anon, authenticated;

create function meetpick_private.hash_token(value text) returns text
language sql immutable strict set search_path = ''
as $$ select pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(value, 'UTF8')), 'hex') $$;

create function meetpick_private.validate_availability(value jsonb, first_day integer, last_day integer) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare item record; period jsonb; start_at text; end_at text;
begin
  if value is null or pg_catalog.jsonb_typeof(value) <> 'object' or pg_catalog.octet_length(value::text) > 30000 or value = '{}'::jsonb then
    raise exception 'EMPTY_AVAILABILITY';
  end if;
  for item in select * from pg_catalog.jsonb_each(value) loop
    if item.key !~ '^([1-9]|[12][0-9]|3[01])$' or item.key::integer not between first_day and last_day
       or coalesce(pg_catalog.jsonb_typeof(item.value), '') <> 'object' or coalesce(pg_catalog.jsonb_typeof(item.value->'periods'), '') <> 'array' then
      raise exception 'INVALID_AVAILABILITY';
    end if;
    if pg_catalog.jsonb_array_length(item.value->'periods') not between 1 and 3 then raise exception 'INVALID_AVAILABILITY'; end if;
    for period in select * from pg_catalog.jsonb_array_elements(item.value->'periods') loop
      if pg_catalog.jsonb_typeof(period) <> 'string' or (period #>> '{}') not in ('morning','afternoon','evening') then
        raise exception 'INVALID_AVAILABILITY';
      end if;
    end loop;
    start_at := item.value->>'startTime'; end_at := item.value->>'endTime';
    if start_at is not null and start_at !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then raise exception 'INVALID_AVAILABILITY'; end if;
    if end_at is not null and (end_at !~ '^(([01][0-9]|2[0-3]):[0-5][0-9]|24:00)$' or start_at is null or end_at <= start_at) then
      raise exception 'INVALID_AVAILABILITY';
    end if;
  end loop;
  return value;
end $$;

create function meetpick_private.public_meeting(m meetpick_private.meetings) returns jsonb
language sql stable set search_path = '' as $$
  select pg_catalog.jsonb_build_object(
    'code', m.code, 'name', m.name, 'participantLimit', m.participant_limit,
    'year', m.year, 'month', m.month, 'rangeStart', m.range_start, 'rangeEnd', m.range_end,
    'createdAt', m.created_at, 'expiresAt', m.expires_at,
    'responseCount', (select pg_catalog.count(*) from meetpick_private.responses r where r.meeting_code = m.code)
  )
$$;

create function public.meetpick_create_meeting(p_input jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m meetpick_private.meetings; token text; host_id text; availability jsonb; last_day integer;
begin
  if pg_catalog.jsonb_typeof(p_input) <> 'object' or pg_catalog.octet_length(p_input::text) > 40000 then raise exception 'INVALID_AVAILABILITY'; end if;
  m.name := pg_catalog.btrim(p_input->>'name');
  if m.name is null or pg_catalog.char_length(m.name) not between 2 and 30 then raise exception 'INVALID_NAME'; end if;
  begin
    m.participant_limit := (p_input->>'participantLimit')::integer;
    m.year := (p_input->>'year')::integer; m.month := (p_input->>'month')::integer;
    m.range_start := (p_input->>'rangeStart')::integer; m.range_end := (p_input->>'rangeEnd')::integer;
  exception when others then raise exception 'INVALID_RANGE'; end;
  if m.participant_limit is null or m.participant_limit not between 2 and 30 then raise exception 'INVALID_PARTICIPANT_LIMIT'; end if;
  if m.year is null or m.year not between 2000 and 2100 or m.month is null or m.month not between 0 and 11 then raise exception 'INVALID_MONTH'; end if;
  last_day := extract(day from (pg_catalog.make_date(m.year, m.month + 1, 1) + interval '1 month - 1 day'))::integer;
  if m.range_start is null or m.range_end is null or m.range_start < 1 or m.range_end < m.range_start or m.range_end > last_day then raise exception 'INVALID_RANGE'; end if;
  availability := meetpick_private.validate_availability(p_input->'hostAvailability', m.range_start, m.range_end);
  token := pg_catalog.gen_random_uuid()::text || pg_catalog.gen_random_uuid()::text;
  host_id := pg_catalog.gen_random_uuid()::text;
  m.code := pg_catalog.upper(pg_catalog.substr(pg_catalog.replace(pg_catalog.gen_random_uuid()::text, '-', ''), 1, 16));
  insert into meetpick_private.meetings(code, name, participant_limit, year, month, range_start, range_end, host_token_hash)
    values(m.code, m.name, m.participant_limit, m.year, m.month, m.range_start, m.range_end, meetpick_private.hash_token(token)) returning * into m;
  insert into meetpick_private.responses(id, meeting_code, token_hash, is_host, availability)
    values(host_id, m.code, meetpick_private.hash_token(token), true, availability);
  return pg_catalog.jsonb_build_object('meeting', meetpick_private.public_meeting(m), 'hostToken', token);
end $$;

create function public.meetpick_get_meeting(p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m meetpick_private.meetings;
begin
  select * into m from meetpick_private.meetings where code = pg_catalog.upper(p_code);
  if not found then raise exception 'MEETING_NOT_FOUND'; end if;
  if m.expires_at < now() then raise exception 'MEETING_EXPIRED'; end if;
  return pg_catalog.jsonb_build_object('meeting', meetpick_private.public_meeting(m));
end $$;

create function public.meetpick_submit_availability(p_code text, p_input jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m meetpick_private.meetings; r meetpick_private.responses; token text; v_availability jsonb; total integer;
begin
  select * into m from meetpick_private.meetings where code = pg_catalog.upper(p_code) for update;
  if not found then raise exception 'MEETING_NOT_FOUND'; end if;
  if m.expires_at < now() then raise exception 'MEETING_EXPIRED'; end if;
  v_availability := meetpick_private.validate_availability(p_input->'availability', m.range_start, m.range_end);
  if coalesce(p_input->>'responseId', '') <> '' then
    select * into r from meetpick_private.responses where meeting_code = m.code and id = p_input->>'responseId'
      and token_hash = meetpick_private.hash_token(p_input->>'editToken') and not is_host;
    if not found then raise exception 'INVALID_EDIT_TOKEN'; end if;
    update meetpick_private.responses set availability = v_availability, updated_at = now() where id = r.id;
    token := p_input->>'editToken';
  else
    select pg_catalog.count(*) into total from meetpick_private.responses where meeting_code = m.code;
    if total >= m.participant_limit then raise exception 'MEETING_FULL'; end if;
    token := pg_catalog.gen_random_uuid()::text || pg_catalog.gen_random_uuid()::text;
    insert into meetpick_private.responses(id, meeting_code, token_hash, availability)
      values(pg_catalog.gen_random_uuid()::text, m.code, meetpick_private.hash_token(token), v_availability) returning * into r;
  end if;
  select pg_catalog.count(*) into total from meetpick_private.responses where meeting_code = m.code;
  return pg_catalog.jsonb_build_object('responseId', r.id, 'editToken', token, 'responseCount', total);
end $$;

create function public.meetpick_get_availability(p_code text, p_response_id text, p_edit_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m meetpick_private.meetings; result jsonb;
begin
  select * into m from meetpick_private.meetings where code = pg_catalog.upper(p_code);
  if not found then raise exception 'MEETING_NOT_FOUND'; end if;
  if m.expires_at < now() then raise exception 'MEETING_EXPIRED'; end if;
  select availability into result from meetpick_private.responses where meeting_code = m.code and id = p_response_id
    and token_hash = meetpick_private.hash_token(p_edit_token) and not is_host;
  if not found then raise exception 'INVALID_EDIT_TOKEN'; end if;
  return pg_catalog.jsonb_build_object('availability', result);
end $$;

create function public.meetpick_get_results(p_code text, p_host_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m meetpick_private.meetings; responses jsonb;
begin
  select * into m from meetpick_private.meetings where code = pg_catalog.upper(p_code);
  if not found then raise exception 'MEETING_NOT_FOUND'; end if;
  if m.expires_at < now() then raise exception 'MEETING_EXPIRED'; end if;
  if p_host_token is null or m.host_token_hash <> meetpick_private.hash_token(p_host_token) then raise exception 'INVALID_HOST_TOKEN'; end if;
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('availability', r.availability, 'isHost', r.is_host) order by r.is_host desc, r.created_at, r.id), '[]'::jsonb)
    into responses from meetpick_private.responses r where r.meeting_code = m.code;
  return pg_catalog.jsonb_build_object('code', m.code, 'name', m.name, 'participantLimit', m.participant_limit,
    'year', m.year, 'month', m.month, 'rangeStart', m.range_start, 'rangeEnd', m.range_end,
    'createdAt', m.created_at, 'expiresAt', m.expires_at, 'responses', responses);
end $$;

revoke all on all functions in schema meetpick_private from public, anon, authenticated;
revoke all on function public.meetpick_create_meeting(jsonb) from public, anon, authenticated;
revoke all on function public.meetpick_get_meeting(text) from public, anon, authenticated;
revoke all on function public.meetpick_submit_availability(text, jsonb) from public, anon, authenticated;
revoke all on function public.meetpick_get_availability(text, text, text) from public, anon, authenticated;
revoke all on function public.meetpick_get_results(text, text) from public, anon, authenticated;
grant execute on function public.meetpick_create_meeting(jsonb) to anon, authenticated;
grant execute on function public.meetpick_get_meeting(text) to anon, authenticated;
grant execute on function public.meetpick_submit_availability(text, jsonb) to anon, authenticated;
grant execute on function public.meetpick_get_availability(text, text, text) to anon, authenticated;
grant execute on function public.meetpick_get_results(text, text) to anon, authenticated;
commit;
