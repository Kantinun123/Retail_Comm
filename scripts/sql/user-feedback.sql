-- Pop up ขอความเห็นจากผู้ใช้ (รอบสั้น ระบุชื่อ) : รอบ / คำตอบ / การเลื่อน-ไม่ถามอีก
-- ใช้ผ่าน API (service role) เท่านั้น : เปิด RLS ไม่มี policy + ถอนสิทธิ์ anon/authenticated

create table if not exists public.feedback_rounds (
  id          bigint generated always as identity primary key,
  title       text not null,
  starts_on   date not null,
  ends_on     date not null,
  status      text not null default 'draft' check (status in ('draft','open','closed')),
  -- all = ผู้ใช้จริงทุก Role (ไม่รวมบัญชีทดสอบ) ; test = ซ้อมเฉพาะบัญชีทดสอบ (ไม่กระทบผู้ใช้จริง)
  audience    text not null default 'all' check (audience in ('all','test')),
  created_by  uuid,
  created_at  timestamptz not null default now(),
  check (ends_on >= starts_on)
);

create table if not exists public.feedback_responses (
  id          bigint generated always as identity primary key,
  round_id    bigint not null references public.feedback_rounds(id) on delete cascade,
  user_id     uuid not null,
  role        text not null,
  name        text,
  store_label text,
  rating      smallint not null check (rating between 1 and 4),
  topics      text[] not null default '{}',
  message     text,
  trigger_key text,
  status      text not null default 'new' check (status in ('new','considering','done','rejected')),
  theme       text,
  admin_note  text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (round_id, user_id)
);
create index if not exists feedback_responses_round_idx on public.feedback_responses (round_id, role);

create table if not exists public.feedback_prompts (
  round_id     bigint not null references public.feedback_rounds(id) on delete cascade,
  user_id      uuid not null,
  snooze_until timestamptz,
  dismissed    boolean not null default false,
  updated_at   timestamptz not null default now(),
  primary key (round_id, user_id)
);

alter table public.feedback_rounds enable row level security;
alter table public.feedback_responses enable row level security;
alter table public.feedback_prompts enable row level security;
revoke all on public.feedback_rounds, public.feedback_responses, public.feedback_prompts from anon, authenticated;
