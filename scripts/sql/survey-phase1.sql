-- แบบประเมินความพึงพอใจบริการ (สร้างในแอป) เฟส 1 : ลิงก์/QR ต่อร้าน + เก็บคำตอบ
-- เพิ่มอย่างเดียว (ไม่แก้/ลบข้อมูลเดิม) · RLS เปิดไม่มี policy = เข้าถึงผ่าน service role (API) เท่านั้น
-- คะแนน 1-5 ของฟอร์มใหม่ถูกแปลง x2 เป็นสเกล 10 ตอนเขียนลง cust_sat_lines (ข้อมูลเดิมทั้งหมดเป็นสเกล 10)

create table if not exists public.survey_links (
  id bigserial primary key,
  token text not null unique,
  dealer_code text not null references public.dealers(code) on delete cascade,
  rep_code text references public.sale_reps(rep_code) on delete cascade, -- null = ลิงก์ของร้าน
  is_active boolean not null default true,
  created_by uuid,
  created_at timestamptz not null default now(),
  deactivated_at timestamptz
);
-- 1 ร้าน / 1 พนักงาน มีลิงก์ที่ใช้งานได้ 1 อัน
create unique index if not exists uq_survey_links_active on public.survey_links (dealer_code, coalesce(rep_code, '')) where is_active;
create index if not exists idx_survey_links_dealer on public.survey_links (dealer_code);

create table if not exists public.survey_responses (
  id uuid primary key default gen_random_uuid(),
  link_id bigint references public.survey_links(id) on delete set null,
  dealer_code text not null,
  rep_code text,
  source text,          -- qr / line / job / other
  job_ref text,         -- เลขงาน (เฟส 2: ลิงก์ตามงาน)
  answers jsonb not null, -- คำตอบดิบ (สเกลที่ลูกค้ากรอก 1-5 / 1-10)
  contact_ok boolean not null default false,
  customer_name text,   -- ข้อมูลส่วนบุคคล: เก็บเฉพาะเมื่อลูกค้ายินยอมให้ติดต่อกลับ
  customer_phone text,
  consent_at timestamptz,
  ip_hash text,
  created_at timestamptz not null default now()
);
create index if not exists idx_survey_resp_dealer on public.survey_responses (dealer_code, created_at desc);
create index if not exists idx_survey_resp_ip on public.survey_responses (ip_hash, created_at desc);
create index if not exists idx_survey_resp_rep on public.survey_responses (rep_code, created_at desc) where rep_code is not null;

alter table public.cust_sat_lines add column if not exists survey_response_id uuid;
create unique index if not exists uq_cust_sat_survey_response on public.cust_sat_lines (survey_response_id) where survey_response_id is not null;

alter table public.survey_links enable row level security;
alter table public.survey_responses enable row level security;
revoke all on public.survey_links from anon, authenticated;
revoke all on public.survey_responses from anon, authenticated;
revoke all on sequence public.survey_links_id_seq from anon, authenticated;
