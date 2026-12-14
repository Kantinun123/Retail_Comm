-- Project Timeline ของแอป (หน้า /app/roadmap) — 14 ธ.ค. 69
-- เห็นเฉพาะ Admin ; แก้แผนได้เฉพาะอีเมลใน ROADMAP_EDITORS (ตรวจที่ API) ; ส่งไอเดีย / โหวตได้ทุก Admin
-- RLS เปิด ไม่มี policy + revoke anon/authenticated = อ่านเขียนผ่าน API (service role) เท่านั้น
create table if not exists public.roadmap_items (
  id text primary key,
  year int not null default 2027,
  title text not null check (length(title) between 3 and 300),
  detail text,
  kind text not null check (kind in ('add', 'improve', 'reduce', 'fix')),
  stream int not null check (stream between 1 and 5),
  roles text[] not null default '{}',
  pillar int check (pillar between 1 and 4),
  start_m int not null check (start_m between 1 and 12),
  end_m int not null check (end_m between 1 and 12),
  status text not null default 'planned' check (status in ('idea', 'planned', 'doing', 'live', 'paused')),
  progress int not null default 0 check (progress between 0 and 100),
  slips int not null default 0,
  link text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by text,
  check (end_m >= start_m)
);
create index if not exists roadmap_items_year_idx on public.roadmap_items (year, start_m);

create table if not exists public.roadmap_ideas (
  id bigserial primary key,
  year int not null default 2027,
  text text not null check (length(text) between 5 and 1000),
  from_name text,
  role text not null default 'team',
  month int not null check (month between 1 and 12),
  state text not null default 'new' check (state in ('new', 'accepted', 'rejected')),
  item_id text references public.roadmap_items(id) on delete set null,
  created_by uuid,
  created_at timestamptz not null default now()
);
create index if not exists roadmap_ideas_year_idx on public.roadmap_ideas (year, created_at desc);

create table if not exists public.roadmap_idea_votes (
  idea_id bigint not null references public.roadmap_ideas(id) on delete cascade,
  user_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (idea_id, user_id)
);

alter table public.roadmap_items enable row level security;
alter table public.roadmap_ideas enable row level security;
alter table public.roadmap_idea_votes enable row level security;
revoke all on public.roadmap_items, public.roadmap_ideas, public.roadmap_idea_votes from anon, authenticated;
revoke all on sequence public.roadmap_ideas_id_seq from anon, authenticated;
