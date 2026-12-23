-- โปรโมชั่น (หน้าเครื่องมือ): บันทึกการกดเปิดลิงก์ ไว้ดูว่าใครใช้จริง
-- เขียน/อ่านผ่าน service role เท่านั้น (RLS เปิด ไม่มี policy)
create table if not exists public.promo_clicks (
  id bigserial primary key,
  promo_key text not null,
  user_id uuid,
  role text,
  dealer_code text,
  rep_code text,
  is_test boolean not null default false,
  view_as boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists promo_clicks_key_at on public.promo_clicks (promo_key, created_at desc);
alter table public.promo_clicks enable row level security;
revoke all on public.promo_clicks from anon, authenticated;
