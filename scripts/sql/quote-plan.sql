-- สรุปความต้องการสินค้าจากใบเสนอราคา Speedy (11 ธ.ค. 69)
-- qp_quotes / qp_products เขียนโดย scripts/sync-quote-plan.mjs ; ที่เหลือเขียนผ่าน /api/quote-plan (service role)
-- RLS เปิด ไม่มี policy = เข้าถึงผ่าน service role เท่านั้น (มีชื่อลูกค้า)
create table if not exists public.qp_quotes (
  id text primary key,              -- เลขใบเสนอราคา (เวอร์ชัน)
  base text, n_ver int, opp text, rd text,
  kind char(1) not null,            -- A = Win + วันส่ง (NEO) / B = Win ไม่มีวันส่ง / C = ยังไม่ Win
  state text, alt boolean not null default false, part text,
  modified date not null, created date, need date, need_month text,
  store text, dealer_code text, model text, region text,
  owner_rep text, owner_role text, coach_rep text, area_rep text,
  cust text, amount numeric, tiles int, status text,
  items jsonb not null,             -- [[mat_code, qty], ...]
  sol text, pkg text, prov text, dist text,
  dep_sys jsonb,                    -- {at, amount} จาก win_contract_deposit.xlsx
  active boolean not null default true,
  synced_at timestamptz not null default now()
);
create index if not exists qp_quotes_dealer_idx on public.qp_quotes (dealer_code) where active;
create index if not exists qp_quotes_owner_idx on public.qp_quotes (owner_rep) where active;

create table if not exists public.qp_products (
  mat text primary key, name text, unit text, cat text, mto boolean not null default false, fam text, color text
);

-- คำตอบล่าสุดต่อใบ (ใบหลัก = result win/unsure/loss ; ใบอื่นในกลุ่ม = alt ; Win ไม่มีวันส่ง = month)
create table if not exists public.qp_answers (
  quote_id text primary key,
  month text, result text, reason text,
  stale boolean not null default false,   -- ต้องยืนยันใหม่ (กดอัปเดตใบที่แจ้งผลิตแล้ว)
  reopened_from text,                     -- เดือนรอบเดิม เมื่อขอแจ้งซ้ำ
  answered_at timestamptz not null default now(),
  by_user uuid, by_rep text, by_name text
);
create table if not exists public.qp_answer_log (
  id bigserial primary key,
  quote_id text not null, action text not null,
  month text, result text, reason text,
  at timestamptz not null default now(), by_user uuid, by_name text
);
create index if not exists qp_answer_log_quote_idx on public.qp_answer_log (quote_id, at desc);

-- ค่ามัดจำ/ค่าเตรียมการที่ร้านแจ้ง (ใบที่ยังไม่ Win และระบบไม่รู้)
create table if not exists public.qp_deposits (
  quote_id text primary key, paid boolean not null,
  at timestamptz not null default now(), by_user uuid, by_name text
);

-- รอบแจ้งผลิต (เดือน YYYY-MM) + ใบที่ถูกตัดยอด (ภาพคำตอบ ณ ตอนยืนยัน)
create table if not exists public.qp_rounds (
  month text primary key,
  confirmed_at timestamptz not null default now(), confirmed_by uuid, by_name text
);
create table if not exists public.qp_round_items (
  month text not null references public.qp_rounds(month) on delete cascade,
  quote_id text not null, answer jsonb, reopened_from text,
  primary key (month, quote_id)
);
create index if not exists qp_round_items_quote_idx on public.qp_round_items (quote_id);

do $$ declare t text; begin
  foreach t in array array['qp_quotes','qp_products','qp_answers','qp_answer_log','qp_deposits','qp_rounds','qp_round_items'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;
