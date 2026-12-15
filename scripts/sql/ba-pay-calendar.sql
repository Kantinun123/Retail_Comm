-- ปฏิทินวันจ่ายเงิน BA (Q-Chang) ต่อเดือนขาย : Profit Share (ร้านค้า) / Incentive (พนักงาน)
-- แหล่ง: commission-app/BA Profit Share_ร้านค้า/B2C Offline_Commission 2026.xlsx ชีต Tracking (ทีม BA ดูแล)
-- นำเข้าด้วย scripts/import-ba-pay-calendar.mjs ; API /api/ba-incentive, /api/ba-profit-share ใช้แสดง "จ่ายแล้ว / รอจ่าย · กำหนด"
-- RLS เปิด ไม่มี policy = อ่าน/เขียนผ่าน service role เท่านั้น
create table if not exists public.ba_pay_calendar (
  period text primary key check (period ~ '^\d{4}-\d{2}$'),
  profit_share_pay date,
  incentive_pay date,
  source_file text,
  updated_at timestamptz not null default now()
);
alter table public.ba_pay_calendar enable row level security;
revoke all on public.ba_pay_calendar from anon, authenticated;
