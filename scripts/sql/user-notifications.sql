-- กล่องแจ้งเตือนในแอป (กระดิ่ง) : ทุกครั้งที่ระบบส่ง push หาใคร บันทึกที่นี่ด้วยเสมอ (แม้ไม่ได้เปิด push)
-- เข้าถึงผ่าน /api/notifications (service role) เท่านั้น ; เก็บ 60 วัน
create table if not exists public.user_notifications (
  id bigserial primary key,
  user_id uuid not null,
  title text not null,
  body text,
  url text,
  tag text,
  n int not null default 1,          -- จำนวนที่รวมไว้ (เช่น ข้อความในห้องคุยงานเดียวกัน)
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index if not exists user_notifications_user_idx on public.user_notifications (user_id, created_at desc);
create index if not exists user_notifications_unread_idx on public.user_notifications (user_id, tag) where read_at is null;
alter table public.user_notifications enable row level security;
revoke all on public.user_notifications from anon, authenticated;
revoke all on sequence public.user_notifications_id_seq from anon, authenticated;
