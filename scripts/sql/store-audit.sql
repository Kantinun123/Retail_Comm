-- ประเมินร้านค้า 2027 (Store Standard): ร้านตรวจเอง + Area/Coach + คนนอก (QR) — 15 ธ.ค. 69
-- เข้าถึงผ่าน service_role เท่านั้น (RLS เปิด ไม่มี policy)
create table if not exists public.sa_config (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
insert into public.sa_config (key, value) values ('mode', 'trial'), ('live_from', '2027-01-01'), ('third_pass', '')
on conflict (key) do nothing;

create table if not exists public.sa_submissions (
  id bigserial primary key,
  period text not null,                       -- YYYY-MM (เดือนที่ตรวจ)
  dealer_code text not null,
  source text not null check (source in ('dealer', 'area', 'third')),
  status text not null default 'draft' check (status in ('draft', 'submitted')),
  submitted_by uuid,                          -- ผู้ใช้ที่ login (ร้าน / Area / Coach) ; คนนอก = null
  submitter_name text,
  submitter_role text,
  submitter_rep text,
  inspector_code text,                        -- รหัสผู้ตรวจภายนอก (ไม่บังคับ ร้านไม่เห็น)
  is_trial boolean not null default true,
  lat double precision,
  lng double precision,
  distance_m int,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  submitted_at timestamptz
);
create unique index if not exists sa_sub_one on public.sa_submissions (period, dealer_code, source, is_trial) where source in ('dealer', 'area');
create index if not exists sa_sub_dealer on public.sa_submissions (dealer_code, period);
create index if not exists sa_sub_period on public.sa_submissions (period, source);

create table if not exists public.sa_answers (
  id bigserial primary key,
  submission_id bigint not null references public.sa_submissions (id) on delete cascade,
  item_id text not null,
  emp_rep text not null default '',           -- rep_code พนักงาน (ข้อทักษะ) ; ข้อระดับร้าน = ''
  ans text check (ans in ('p', 'f')),
  comment text,
  updated_at timestamptz not null default now(),
  unique (submission_id, item_id, emp_rep)
);

create table if not exists public.sa_photos (
  id bigserial primary key,
  submission_id bigint not null references public.sa_submissions (id) on delete cascade,
  item_id text not null,
  emp_rep text not null default '',
  path text not null,
  lat double precision,
  lng double precision,
  taken_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index if not exists sa_photos_sub on public.sa_photos (submission_id, item_id);

-- พนักงานที่ตรวจในครั้งนั้น (สแนปช็อต: ย้ายร้าน/พักงานภายหลัง ผลย้อนหลังไม่เปลี่ยน)
create table if not exists public.sa_emps (
  submission_id bigint not null references public.sa_submissions (id) on delete cascade,
  rep_code text not null,
  name text not null,
  nickname text,
  eval_role text not null check (eval_role in ('sale', 'est', 'both')),
  absent boolean not null default false,
  primary key (submission_id, rep_code)
);

-- ข้อที่คนนอกพบว่าไม่ผ่าน -> ร้านแก้ไข + ส่งหลักฐาน -> Area/Admin อนุมัติ -> คืนคะแนน
create table if not exists public.sa_findings (
  id bigserial primary key,
  period text not null,
  dealer_code text not null,
  third_submission_id bigint not null references public.sa_submissions (id) on delete cascade,
  item_id text not null,
  status text not null default 'open' check (status in ('open', 'evidence', 'approved', 'rejected', 'expired')),
  due_on date not null,
  store_note text,
  evidence_at timestamptz,
  decided_by uuid,
  decided_name text,
  decided_at timestamptz,
  decision_note text,
  is_trial boolean not null default true,
  created_at timestamptz not null default now(),
  unique (third_submission_id, item_id)
);
create index if not exists sa_findings_dealer on public.sa_findings (dealer_code, period);
alter table public.sa_photos add column if not exists finding_id bigint references public.sa_findings (id) on delete cascade;

-- หน้าที่ในการประเมินของพนักงาน (ขายอย่างเดียว / ออกแบบประมาณการอย่างเดียว / ทั้งสอง)
alter table public.sale_reps add column if not exists eval_role text check (eval_role in ('sale', 'est', 'both'));

alter table public.sa_config enable row level security;
alter table public.sa_submissions enable row level security;
alter table public.sa_answers enable row level security;
alter table public.sa_photos enable row level security;
alter table public.sa_emps enable row level security;
alter table public.sa_findings enable row level security;
revoke all on public.sa_config, public.sa_submissions, public.sa_answers, public.sa_photos, public.sa_emps, public.sa_findings from anon, authenticated;
revoke all on sequence public.sa_submissions_id_seq, public.sa_answers_id_seq, public.sa_photos_id_seq, public.sa_findings_id_seq from anon, authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('store-audit-photos', 'store-audit-photos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;