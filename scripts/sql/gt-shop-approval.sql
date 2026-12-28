-- GT: ขั้นอนุมัติของร้าน (พนักงานร้านคีย์ -> ผู้บริหาร/user ร้านอนุมัติ)
--   draft        = ผู้บริหารร้านตีกลับ รอพนักงานแก้ไข
--   pending_shop = พนักงานส่งแล้ว รอผู้บริหาร/user ร้านอนุมัติใบเสนอราคา (ยังไม่นับ SLA / ยังไม่ตัดสิทธิ์โค้ด)
alter table public.gt_requests drop constraint if exists gt_requests_status_check;
alter table public.gt_requests add constraint gt_requests_status_check check (status in (
  'draft', 'pending_shop', 'waiting', 'working', 'returned', 'rejected', 'sa_wait', 'sa_doing', 'closed', 'billed', 'cancelled'));
alter table public.gt_returns drop constraint if exists gt_returns_by_role_check;
alter table public.gt_returns add constraint gt_returns_by_role_check check (by_role in ('se', 'sa', 'shop'));
-- โค้ดที่พนักงานพิมพ์ไว้ตอนร่าง (ตรวจและตัดสิทธิ์ตอนผู้บริหารอนุมัติ)
alter table public.gt_requests add column if not exists code_input text;

-- ใบที่ยังไม่อนุมัติไม่มีผู้อนุมัติ / เวลาเริ่ม SLA
alter table public.gt_requests alter column approved_by drop not null, alter column approved_at drop not null, alter column sla_from drop not null;
