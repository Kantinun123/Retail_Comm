-- ร้านที่ขอ BOQ DECAAR ได้ (11 ธ.ค. 69): Admin เปิด/ปิดรายร้าน ; ค่าเริ่มต้น = ปิด
-- boq_enabled = พนักงานขายของร้านนี้สร้างคำขอ BOQ ใหม่ได้ (คำขอที่ส่งแล้วยังเห็น/ทำต่อได้เสมอ)
-- boq_focus = ระดับ Focus (L / M) เป็นแค่ป้าย ไม่มีผลกับสิทธิ์ ; boq_focus_year = ปีที่กำหนด (เช่น 2027)
alter table public.dealers
  add column if not exists boq_enabled boolean not null default false,
  add column if not exists boq_focus text,
  add column if not exists boq_focus_year text,
  add column if not exists boq_enabled_at timestamptz,
  add column if not exists boq_enabled_by text;
create table if not exists public.boq_store_log (
  id bigserial primary key,
  dealer_code text not null, enabled boolean not null, focus text, source text not null default 'admin',
  at timestamptz not null default now(), by_user uuid, by_name text
);
create index if not exists boq_store_log_dealer_idx on public.boq_store_log (dealer_code, at desc);
alter table public.boq_store_log enable row level security;
revoke all on public.boq_store_log from anon, authenticated;
