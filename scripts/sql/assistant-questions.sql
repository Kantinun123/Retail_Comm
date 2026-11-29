-- น้องเลขา: คำถามที่ตอบไม่ได้ (Admin ดูแล้วเพิ่มคำตอบใน Google Sheet)
-- RLS เปิดไม่มี policy = เข้าถึงผ่าน service role (/api/assistant/question) เท่านั้น
create table if not exists public.assistant_questions (
  id bigserial primary key,
  user_id uuid references auth.users(id) on delete set null,
  role text,
  dealer_code text,
  question text not null,
  sent_to_admin boolean not null default false,
  resolved boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists assistant_questions_created on public.assistant_questions (created_at desc);
alter table public.assistant_questions enable row level security;
revoke all on public.assistant_questions from anon, authenticated;
grant all on public.assistant_questions to service_role;
grant usage, select on sequence public.assistant_questions_id_seq to service_role;
