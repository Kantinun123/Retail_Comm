-- ห้องคุยงาน BOQ (1 คำขอ = 1 ห้อง) — เข้าถึงผ่าน API (service role) เท่านั้น : RLS เปิด ไม่มี policy
create table if not exists public.boq_messages (
  id bigserial primary key,
  request_id bigint not null references public.boq_requests(id) on delete cascade,
  author_id uuid,
  author_name text not null,
  kind text not null check (kind in ('text', 'image', 'checklist')),
  body text,
  data jsonb,
  mentions uuid[] not null default '{}',
  created_at timestamptz not null default now()
);
create index if not exists boq_messages_req_idx on public.boq_messages (request_id, id);

-- สมาชิกที่ถูกเชิญเพิ่ม (สมาชิกอัตโนมัติคำนวณจากคำขอ ไม่เก็บ)
create table if not exists public.boq_members (
  request_id bigint not null references public.boq_requests(id) on delete cascade,
  user_id uuid not null,
  added_by uuid,
  added_at timestamptz not null default now(),
  primary key (request_id, user_id)
);

-- อ่านถึงข้อความไหนแล้ว (ป้ายยังไม่อ่าน)
create table if not exists public.boq_reads (
  request_id bigint not null references public.boq_requests(id) on delete cascade,
  user_id uuid not null,
  last_read_id bigint not null default 0,
  read_at timestamptz not null default now(),
  primary key (request_id, user_id)
);

-- ลิงก์ดูอย่างเดียวสำหรับคนนอกระบบ (เห็นแบบ + BOQ ล่าสุด ไม่เห็นแชท / เบอร์ลูกค้า)
create table if not exists public.boq_share_links (
  token text primary key,
  request_id bigint not null references public.boq_requests(id) on delete cascade,
  created_by uuid not null,
  created_by_name text,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz
);
create index if not exists boq_share_links_req_idx on public.boq_share_links (request_id);

alter table public.boq_messages enable row level security;
alter table public.boq_members enable row level security;
alter table public.boq_reads enable row level security;
alter table public.boq_share_links enable row level security;
revoke all on public.boq_messages, public.boq_members, public.boq_reads, public.boq_share_links from anon, authenticated;
revoke all on sequence public.boq_messages_id_seq from anon, authenticated;
