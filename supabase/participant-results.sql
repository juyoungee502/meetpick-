-- Show participant availability only to the existing host-token-protected results RPC.
create or replace function public.meetpick_get_results(p_code text, p_host_token text) returns jsonb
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
