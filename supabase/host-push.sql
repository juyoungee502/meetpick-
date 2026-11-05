-- Replace the placeholder with a random server secret before running.
begin;
do $$ begin
  if '__MEETPICK_PUSH_SECRET__' like '__MEETPICK_%' then raise exception 'PUSH_SECRET_NOT_CONFIGURED'; end if;
end $$;
create table meetpick_private.push_config (secret_hash text not null);
insert into meetpick_private.push_config values (meetpick_private.hash_token('__MEETPICK_PUSH_SECRET__'));
create table meetpick_private.push_subscriptions (
  meeting_code text not null references meetpick_private.meetings(code) on delete cascade,
  endpoint text not null, subscription jsonb not null, primary key (meeting_code, endpoint)
);
alter table meetpick_private.push_config enable row level security;
alter table meetpick_private.push_subscriptions enable row level security;
revoke all on meetpick_private.push_config, meetpick_private.push_subscriptions from public, anon, authenticated;
create function public.meetpick_register_push(p_code text, p_host_token text, p_subscription jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m meetpick_private.meetings; v_endpoint text;
begin
  select * into m from meetpick_private.meetings where code = pg_catalog.upper(p_code);
  if not found then raise exception 'MEETING_NOT_FOUND'; end if;
  if m.expires_at < now() then raise exception 'MEETING_EXPIRED'; end if;
  if p_host_token is null or m.host_token_hash <> meetpick_private.hash_token(p_host_token) then raise exception 'INVALID_HOST_TOKEN'; end if;
  v_endpoint := p_subscription->>'endpoint';
  if v_endpoint is null or pg_catalog.length(v_endpoint) > 2048 or v_endpoint !~ '^https://(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|[a-z0-9.-]+\.push\.apple\.com)/' or pg_catalog.octet_length(p_subscription::text) > 4096 or coalesce(p_subscription->'keys'->>'auth','') = '' or coalesce(p_subscription->'keys'->>'p256dh','') = '' then raise exception 'INVALID_PUSH_SUBSCRIPTION'; end if;
  insert into meetpick_private.push_subscriptions(meeting_code, endpoint, subscription) values(m.code, v_endpoint, p_subscription)
  on conflict (meeting_code, endpoint) do update set subscription = excluded.subscription;
  return pg_catalog.jsonb_build_object('registered', true);
end $$;
create function public.meetpick_get_push_subscriptions(p_code text, p_secret text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if p_secret is null or not exists(select 1 from meetpick_private.push_config where secret_hash = meetpick_private.hash_token(p_secret)) then raise exception 'INVALID_PUSH_SECRET'; end if;
  return coalesce((select pg_catalog.jsonb_agg(subscription) from meetpick_private.push_subscriptions where meeting_code = pg_catalog.upper(p_code)), '[]'::jsonb);
end $$;
revoke all on function public.meetpick_register_push(text,text,jsonb) from public, anon, authenticated;
revoke all on function public.meetpick_get_push_subscriptions(text,text) from public, anon, authenticated;
grant execute on function public.meetpick_register_push(text,text,jsonb) to anon, authenticated;
grant execute on function public.meetpick_get_push_subscriptions(text,text) to anon, authenticated;
commit;
