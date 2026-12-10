-- จับคู่ชื่อพนักงานขายในไฟล์ยอดขายสินค้า (DI / Odoo) -> sale_reps.rep_code แบบมีคนยืนยัน
-- status: confirmed = ชื่อนี้คือพนักงานคนนี้ ; not_staff = ไม่ใช่พนักงานในรายชื่อ (ไม่ต้องเสนออีก)
--         rejected  = ไม่ใช่คนที่ระบบเสนอ (rep_code = คนที่ถูกปฏิเสธ ; ระบบจะไม่จับคู่อัตโนมัติกับคนนี้)
-- sync-product-sales.mjs อ่านตารางนี้ทุกรอบ (confirmed มาก่อนการจับคู่อัตโนมัติ)
create table if not exists public.rep_sales_aliases (
  id bigserial primary key,
  source text not null check (source in ('di', 'odoo')),
  dealer_code text not null,
  salesperson text not null,
  rep_code text,
  status text not null check (status in ('confirmed', 'not_staff', 'rejected')),
  created_by uuid,
  created_by_email text,
  created_at timestamptz not null default now(),
  check ((status = 'not_staff') = (rep_code is null))
);
-- ชื่อหนึ่งในร้านหนึ่ง มีคำตัดสินหลักได้อย่างเดียว (ยืนยัน หรือ ไม่ใช่พนักงาน)
create unique index if not exists rep_sales_aliases_decision on public.rep_sales_aliases (source, dealer_code, salesperson) where status in ('confirmed', 'not_staff');
create unique index if not exists rep_sales_aliases_reject on public.rep_sales_aliases (source, dealer_code, salesperson, rep_code) where status = 'rejected';
alter table public.rep_sales_aliases enable row level security; -- ไม่มี policy = service_role เท่านั้น
revoke all on public.rep_sales_aliases from anon, authenticated;

-- รายชื่อในไฟล์ต่อร้าน (รวมยอดทุกช่องทาง) ตั้งแต่ p_since ; p_dealers null = ทุกร้าน
create or replace function public.rep_alias_names(p_dealers text[] default null, p_since text default null)
returns table (source text, dealer_code text, salesperson text, rep_code text, amount numeric, months int, last_period text)
language sql stable security definer set search_path = public as $$
  select l.source, l.dealer_code, l.salesperson, l.rep_code, sum(l.amount), count(distinct l.period)::int, max(l.period)
  from product_sales_lines l
  where l.dealer_code is not null
    and (p_dealers is null or l.dealer_code = any (p_dealers))
    and (p_since is null or l.period >= p_since)
  group by 1, 2, 3, 4
$$;
revoke execute on function public.rep_alias_names(text[], text) from public, anon, authenticated;
grant execute on function public.rep_alias_names(text[], text) to service_role;
