-- ทะเบียนบัญชีแอปของพนักงาน (ขอ User -> ผู้ดูแลแอปเปิด -> ส่งกลับพนักงาน -> เช็คลิสต์) + ขั้นลงทะเบียนข้อมูลรับค่า Incentive (BA Portal)
-- เข้าถึงผ่าน service role เท่านั้น (RLS เปิด ไม่มี policy) ; เก็บถาวรเฉพาะ username ; ข้อความรหัสชั่วคราวเข้ารหัส ดูได้ครั้งเดียว หมดอายุ 48 ชม.
create table if not exists public.app_accounts (
  id bigserial primary key,
  rep_code text not null,
  app_key text not null,                       -- rc | crm | rudy | speedy | rsd | script | qcb | qcp (รายการแอปอยู่ใน src/lib/server/app-accounts.ts)
  status text not null default 'none' check (status in ('none','req','done','na','close','closed')),
  username text,
  comment text,                                 -- Comment ถาวรจากผู้ดูแล (ไม่ใช่ความลับ)
  requested_at timestamptz,
  requested_by uuid,
  requested_by_name text,
  claimed_by uuid,                              -- ผู้รับงาน (ทีม SSS กดรับ) ; แอปของทีมอื่นเว้นว่างได้
  claimed_at timestamptz,
  done_at timestamptz,
  done_by uuid,
  closed_at timestamptz,
  is_test boolean not null default false,
  updated_at timestamptz not null default now(),
  unique (rep_code, app_key)
);
create index if not exists app_accounts_status_idx on public.app_accounts (status, app_key);
create index if not exists app_accounts_claim_idx on public.app_accounts (claimed_by) where claimed_by is not null;

create table if not exists public.app_account_secrets (
  account_id bigint primary key references public.app_accounts(id) on delete cascade,
  enc text not null,                            -- AES-256-GCM (iv.tag.cipher)
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  viewed_at timestamptz
);

create table if not exists public.app_account_log (
  id bigserial primary key,
  at timestamptz not null default now(),
  rep_code text not null,
  app_key text,
  actor_id uuid,
  actor_name text,
  kind text not null,
  text text
);
create index if not exists app_account_log_rep_idx on public.app_account_log (rep_code, at desc);

create table if not exists public.app_owners (
  user_id uuid primary key,
  team text not null check (team in ('admin','yo','sss')),
  nick text,
  active boolean not null default true
);

create table if not exists public.app_incentive_reg (
  rep_code text primary key,
  stage text not null default 'todo' check (stage in ('todo','review','fix','approved')),
  round int not null default 0,
  items jsonb not null default '{}'::jsonb,     -- { sign|bank|idaddr|taxaddr: { done, verdict, comment } }
  id_copy boolean not null default false,
  passbook boolean not null default false,
  approved_at timestamptz,
  approved_by uuid,
  history jsonb not null default '[]'::jsonb,
  is_test boolean not null default false,
  updated_at timestamptz not null default now()
);

alter table public.app_accounts enable row level security;
alter table public.app_account_secrets enable row level security;
alter table public.app_account_log enable row level security;
alter table public.app_owners enable row level security;
alter table public.app_incentive_reg enable row level security;
revoke all on public.app_accounts, public.app_account_secrets, public.app_account_log, public.app_owners, public.app_incentive_reg from anon, authenticated;
revoke all on sequence public.app_accounts_id_seq, public.app_account_log_id_seq from anon, authenticated;
