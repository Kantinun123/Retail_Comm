-- สิทธิ์ดูข้อมูลร้านรายคน + ซ่อนผลประโยชน์พนักงาน (Admin เป็นผู้ตั้งเท่านั้น ; เข้าถึงผ่าน service role)
alter table public.dealers add column if not exists hide_staff_benefits boolean not null default false;
alter table public.dealers add column if not exists hide_benefits_note text;
alter table public.sale_reps add column if not exists benefits_override text check (benefits_override in ('hide','show'));
alter table public.sale_reps add column if not exists store_view_access smallint not null default 0 check (store_view_access between 0 and 2);

create table if not exists public.store_access_log (
  id bigserial primary key,
  at timestamptz not null default now(),
  actor_id uuid,
  actor_email text,
  kind text not null,          -- store_hide | person_hide | person_access
  dealer_code text,
  rep_code text,
  old_value text,
  new_value text,
  note text
);
create index if not exists store_access_log_dealer_idx on public.store_access_log (dealer_code, at desc);
alter table public.store_access_log enable row level security;
revoke all on public.store_access_log from anon, authenticated;
revoke all on sequence public.store_access_log_id_seq from anon, authenticated;
