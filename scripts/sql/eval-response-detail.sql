-- รายละเอียดสัดส่วนผู้ประเมิน (ธ.ค. 69) — migration eval_response_detail
-- crm_accounts: ชื่อ/เบอร์ลูกค้า CRM เฉพาะบัญชีที่ผูกกับ Opp ของร้าน (scripts/sync-crm-accounts.mjs) ; service role เท่านั้น
-- data_download_log: บันทึกการดาวน์โหลดไฟล์ที่มีข้อมูลลูกค้า
-- eval_response_by_store(): ร้าน x เดือน (กติกาเดียวกับ eval_response_rate)
create table if not exists public.crm_accounts (
  account_id text primary key, name text, kind text, phone text, phone2 text, synced_at timestamptz not null default now()
);
alter table public.crm_accounts enable row level security;
revoke all on public.crm_accounts from public, anon, authenticated;
grant all on public.crm_accounts to service_role;

create table if not exists public.data_download_log (
  id bigserial primary key, user_id uuid, email text, role text, view_as_by uuid, kind text not null,
  dealer_code text, scope text, row_count integer, at timestamptz not null default now()
);
alter table public.data_download_log enable row level security;
revoke all on public.data_download_log from public, anon, authenticated;
grant all on public.data_download_log to service_role;
grant usage, select on sequence public.data_download_log_id_seq to service_role;

-- ฟังก์ชัน eval_response_by_store(): ดู migration eval_response_detail ใน Supabase (HE = Opp ตัดซ้ำครึ่งปี + รวม 5100761->5100676 ; SCG Home = Job Odoo)
