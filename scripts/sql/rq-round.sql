-- เบิกเสื้อ เฟส 2b : รอบสั่งเสื้อประจำปี (SE ตอบไซส์ -> โค้ชอนุมัติรายคน -> Admin ตัดรอบสั่ง -> Excel โรงงาน -> สร้างใบจัดส่ง)
create table if not exists public.rq_rounds (
  id bigserial primary key,
  title text not null,
  year int not null,
  status text not null default 'open' check (status in ('open','closed')),
  is_test boolean not null default false,
  final_cutoff date,
  created_by uuid,
  created_at timestamptz not null default now()
);
create table if not exists public.rq_round_batches (
  id bigserial primary key,
  round_id bigint not null references public.rq_rounds(id) on delete cascade,
  no int not null,
  cut_by uuid,
  cut_at timestamptz not null default now(),
  unique (round_id, no)
);
create table if not exists public.rq_round_answers (
  id bigserial primary key,
  round_id bigint not null references public.rq_rounds(id) on delete cascade,
  rep_code text not null,
  dealer_code text,
  name text,
  nickname text,
  sizes jsonb not null default '[]'::jsonb,
  status text not null default 'answered' check (status in ('answered','approved','later','skipped','ordered','distributed')),
  note text,
  answered_by uuid,
  answered_by_coach boolean not null default false,
  answered_at timestamptz not null default now(),
  decided_by uuid,
  decided_at timestamptz,
  batch_no int,
  request_id bigint,
  unique (round_id, rep_code)
);
create index if not exists rq_round_answers_round on public.rq_round_answers (round_id, status);
alter table public.rq_rounds enable row level security;
alter table public.rq_round_batches enable row level security;
alter table public.rq_round_answers enable row level security;
