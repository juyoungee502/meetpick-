begin;
alter table meetpick_private.responses add column display_name text;
alter table meetpick_private.responses add constraint responses_display_name_length check (display_name is null or pg_catalog.char_length(display_name) between 1 and 20);

create or replace function public.meetpick_submit_availability(p_code text, p_input jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m meetpick_private.meetings; r meetpick_private.responses; token text; v_availability jsonb; total integer; v_name text;
begin
  select * into m from meetpick_private.meetings where code = pg_catalog.upper(p_code) for update;
  if not found then raise exception 'MEETING_NOT_FOUND'; end if;
  if m.expires_at < now() then raise exception 'MEETING_EXPIRED'; end if;
  v_availability := case when p_input->'unavailable' = 'true'::jsonb then '{}'::jsonb else meetpick_private.validate_availability(p_input->'availability', m.range_start, m.range_end) end;
  v_name := nullif(pg_catalog.btrim(p_input->>'displayName'), '');
  if v_name is not null and (pg_catalog.char_length(v_name) > 20 or v_name ~ '[[:cntrl:]]') then raise exception 'INVALID_DISPLAY_NAME'; end if;
  if coalesce(p_input->>'responseId', '') <> '' then
    select * into r from meetpick_private.responses where meeting_code = m.code and id = p_input->>'responseId'
      and token_hash = meetpick_private.hash_token(p_input->>'editToken') and not is_host;
    if not found then raise exception 'INVALID_EDIT_TOKEN'; end if;
    update meetpick_private.responses set availability = v_availability, display_name = case when p_input ? 'displayName' then v_name else display_name end, updated_at = now() where id = r.id;
    token := p_input->>'editToken';
  else
    select pg_catalog.count(*) into total from meetpick_private.responses where meeting_code = m.code;
    if total >= m.participant_limit then raise exception 'MEETING_FULL'; end if;
    token := pg_catalog.gen_random_uuid()::text || pg_catalog.gen_random_uuid()::text;
    insert into meetpick_private.responses(id, meeting_code, token_hash, availability, display_name)
      values(pg_catalog.gen_random_uuid()::text, m.code, meetpick_private.hash_token(token), v_availability, v_name) returning * into r;
  end if;
  select pg_catalog.count(*) into total from meetpick_private.responses where meeting_code = m.code;
  return pg_catalog.jsonb_build_object('responseId', r.id, 'editToken', token, 'responseCount', total);
end $$;

create or replace function public.meetpick_get_availability(p_code text, p_response_id text, p_edit_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m meetpick_private.meetings; r meetpick_private.responses;
begin
  select * into m from meetpick_private.meetings where code = pg_catalog.upper(p_code);
  if not found then raise exception 'MEETING_NOT_FOUND'; end if;
  if m.expires_at < now() then raise exception 'MEETING_EXPIRED'; end if;
  select * into r from meetpick_private.responses where meeting_code = m.code and id = p_response_id
    and token_hash = meetpick_private.hash_token(p_edit_token) and not is_host;
  if not found then raise exception 'INVALID_EDIT_TOKEN'; end if;
  return pg_catalog.jsonb_build_object('availability', r.availability, 'displayName', r.display_name);
end $$;

create or replace function public.meetpick_get_results(p_code text, p_host_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m meetpick_private.meetings; responses jsonb;
begin
  select * into m from meetpick_private.meetings where code = pg_catalog.upper(p_code);
  if not found then raise exception 'MEETING_NOT_FOUND'; end if;
  if m.expires_at < now() then raise exception 'MEETING_EXPIRED'; end if;
  if p_host_token is null or m.host_token_hash <> meetpick_private.hash_token(p_host_token) then raise exception 'INVALID_HOST_TOKEN'; end if;
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('availability', r.availability, 'isHost', r.is_host, 'displayName', r.display_name) order by r.is_host desc, r.created_at, r.id), '[]'::jsonb)
    into responses from meetpick_private.responses r where r.meeting_code = m.code;
  return pg_catalog.jsonb_build_object('code', m.code, 'name', m.name, 'participantLimit', m.participant_limit,
    'year', m.year, 'month', m.month, 'rangeStart', m.range_start, 'rangeEnd', m.range_end,
    'createdAt', m.created_at, 'expiresAt', m.expires_at, 'responses', responses);
end $$;

create function public.meetpick_update_limit(p_code text, p_host_token text, p_limit integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m meetpick_private.meetings; total integer;
begin
  select * into m from meetpick_private.meetings where code = pg_catalog.upper(p_code) for update;
  if not found then raise exception 'MEETING_NOT_FOUND'; end if;
  if m.expires_at < now() then raise exception 'MEETING_EXPIRED'; end if;
  if p_host_token is null or m.host_token_hash <> meetpick_private.hash_token(p_host_token) then raise exception 'INVALID_HOST_TOKEN'; end if;
  if exists(select 1 from meetpick_private.finalizations where meeting_code = m.code) then raise exception 'MEETING_FINALIZED'; end if;
  select pg_catalog.count(*) into total from meetpick_private.responses where meeting_code = m.code;
  if p_limit is null or p_limit < 2 or p_limit > 30 or p_limit < total then raise exception 'INVALID_PARTICIPANT_LIMIT'; end if;
  update meetpick_private.meetings set participant_limit = p_limit where code = m.code returning * into m;
  return pg_catalog.jsonb_build_object('meeting', meetpick_private.public_meeting(m));
end $$;
revoke all on function public.meetpick_update_limit(text,text,integer) from public, anon, authenticated;
grant execute on function public.meetpick_update_limit(text,text,integer) to anon, authenticated;
commit;
