-- ช่องทางออนไลน์ของร้าน (เว็บไซต์ / Facebook / LINE OA / TikTok ฯลฯ) + คำขอจากร้าน (รอ Admin หรือ Area/Coach ของร้านอนุมัติ)
-- เข้าถึงผ่าน service_role เท่านั้น (RLS เปิด ไม่มี policy)
create table if not exists public.dealer_links (
  id bigserial primary key,
  dealer_code text not null references public.dealers(code) on delete cascade,
  platform text not null,
  label text,
  url text not null,
  sort int not null default 0,
  created_by uuid,
  created_by_name text,
  approved_by_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (dealer_code, url)
);
create index if not exists dealer_links_dealer_idx on public.dealer_links (dealer_code, sort);
alter table public.dealer_links enable row level security;

create table if not exists public.dealer_link_requests (
  id bigserial primary key,
  dealer_code text not null references public.dealers(code) on delete cascade,
  kind text not null check (kind in ('add', 'edit', 'delete')),
  target_id bigint references public.dealer_links(id) on delete set null,
  platform text not null,
  label text,
  url text not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'cancelled')),
  reason text,
  requested_by uuid not null,
  requested_by_name text,
  reviewed_by uuid,
  reviewed_by_name text,
  reviewed_at timestamptz,
  dismissed boolean not null default false,
  is_test boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists dealer_link_requests_dealer_idx on public.dealer_link_requests (dealer_code, status);
create unique index if not exists dealer_link_requests_one_pending_target on public.dealer_link_requests (target_id) where status = 'pending' and target_id is not null;
alter table public.dealer_link_requests enable row level security;