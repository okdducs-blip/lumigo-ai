-- Run the entire script in Supabase SQL Editor.
create table if not exists public.daily_usage (
 user_id uuid not null references auth.users(id) on delete cascade,
 usage_date date not null default (now() at time zone 'utc')::date,
 used integer not null default 0 check (used >= 0),
 primary key (user_id, usage_date)
);
alter table public.daily_usage enable row level security;
revoke all on public.daily_usage from anon, authenticated;
grant select on public.daily_usage to authenticated;
drop policy if exists "Users can read their own usage" on public.daily_usage;
create policy "Users can read their own usage" on public.daily_usage for select to authenticated using (auth.uid() = user_id);
create or replace function public.consume_daily_quota(p_user_id uuid)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare v_used integer; v_limit constant integer := 10; v_today date := (now() at time zone 'utc')::date;
begin
 if p_user_id is null then raise exception 'user id required'; end if;
 insert into public.daily_usage(user_id,usage_date,used) values(p_user_id,v_today,0) on conflict(user_id,usage_date) do nothing;
 select used into v_used from public.daily_usage where user_id=p_user_id and usage_date=v_today for update;
 if v_used>=v_limit then return jsonb_build_object('allowed',false,'remaining',0); end if;
 update public.daily_usage set used=used+1 where user_id=p_user_id and usage_date=v_today returning used into v_used;
 return jsonb_build_object('allowed',true,'remaining',v_limit-v_used);
end;
$$;
revoke all on function public.consume_daily_quota(uuid) from public,anon,authenticated;
grant execute on function public.consume_daily_quota(uuid) to service_role;
