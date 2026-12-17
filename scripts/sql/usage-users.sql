-- สรุปการใช้งานแอป (Admin) — ผู้ใช้จริงทุกบัญชี + เวลาเข้าล่าสุด (จาก auth) ; เรียกผ่าน service role เท่านั้น
create or replace function public.usage_users()
returns table (
  user_id uuid, email text, full_name text, role text, status text, dealer_code text, rep_code text, phone text, is_test boolean,
  created_at timestamptz, last_sign_in_at timestamptz, last_seen timestamptz, last_agent text, session_count int
)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.email, p.full_name, p.role, p.status, p.dealer_code, p.rep_code, p.phone, coalesce(p.is_test, false),
         u.created_at, u.last_sign_in_at,
         greatest(u.last_sign_in_at, s.last_refreshed) as last_seen,
         s.last_agent, coalesce(s.n, 0)::int
  from public.profiles p
  join auth.users u on u.id = p.id
  left join lateral (
    select max(x.refreshed_at at time zone 'UTC') as last_refreshed, count(*) as n,
           (array_agg(x.user_agent order by coalesce(x.refreshed_at, x.created_at at time zone 'UTC') desc nulls last))[1] as last_agent
    from auth.sessions x where x.user_id = u.id
  ) s on true
  where p.role is not null and p.status = 'approved' and not coalesce(u.is_anonymous, false);
$$;
revoke all on function public.usage_users() from public, anon, authenticated;
grant execute on function public.usage_users() to service_role;