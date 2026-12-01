-- LHS Commission (ฝั่งร้าน SCG Home) = ค่าบริการร้าน : ยอดโอนให้ร้านตัวแทน SCG Home จากงานบริการหลังคา
-- ที่มา: summaryData_SCGHome_2026.xlsx ชีต rawData (คอลัมน์ Order_Value / Dealer_Fee / Dealer_fee Ex.Vat / WHT3% / ยอดรวมโอน Dealer)
-- แยกจาก lhs_commission_lines (ค่าคอมพนักงาน) เพื่อไม่ให้ข้อมูลเงินของร้านปนกับของพนักงาน
-- RLS เปิดไม่มี policy = เข้าถึงผ่าน API ฝั่ง server (service role) เท่านั้น ; RPC ถอนสิทธิ์ public/anon/authenticated

create table if not exists public.lhs_store_fee_lines (
  id bigserial primary key,
  period text not null,                 -- YYYY-MM (ปี/เดือนตามไฟล์ เหมือน LHS Commission พนักงาน)
  dealer_code text,                     -- null = จับคู่ร้านไม่ได้ (ไม่แสดงหน้าร้านใด)
  dealer_name text,
  shop_name text,
  order_number text,                    -- SO No
  document_number text,                 -- Document Number (CSD-LH-BPM-...)
  project_tracking text,                -- Job No
  customer_name text,
  project_name text,
  department_name text,
  sub_solution_name text,
  so_created_date date,
  order_value numeric(14,2) not null default 0,
  dealer_fee numeric(14,2) not null default 0,         -- ค่าบริการร้าน (รวม VAT)
  dealer_fee_ex_vat numeric(14,2) not null default 0,
  dealer_wht numeric(14,2) not null default 0,         -- หัก ณ ที่จ่าย 3%
  dealer_transfer numeric(14,2) not null default 0,    -- ยอดรวมโอนร้าน = ค่าบริการ - WHT
  approve_status text,
  source_file text,
  created_at timestamptz not null default now()
);
create index if not exists lhs_store_fee_period on public.lhs_store_fee_lines (period);
create index if not exists lhs_store_fee_dealer on public.lhs_store_fee_lines (dealer_code, period);

alter table public.lhs_store_fee_lines enable row level security;
revoke all on public.lhs_store_fee_lines from anon, authenticated;
grant usage, select on all sequences in schema public to service_role;

-- สรุปรายเดือน (ไม่นับแถวที่ระบุว่า "ไม่อนุมัติ")
create or replace function public.lhs_store_fee_summary(p_dealer text default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_months jsonb;
  v_total numeric(14,2);
  v_fee numeric(14,2);
  v_order numeric(14,2);
begin
  select coalesce(jsonb_agg(row_to_json(t) order by t.period desc), '[]'::jsonb) into v_months
  from (
    select l.period,
           sum(l.order_value)        as order_value,
           sum(l.dealer_fee)         as dealer_fee,
           sum(l.dealer_fee_ex_vat)  as fee_ex_vat,
           sum(l.dealer_wht)         as wht,
           sum(l.dealer_transfer)    as transfer,
           count(*)                  as line_count
    from public.lhs_store_fee_lines l
    where l.dealer_code is not null
      and coalesce(l.approve_status, '') not like '%ไม่อนุมัติ%'
      and (p_dealer is null or l.dealer_code = p_dealer)
    group by l.period
  ) t;

  select coalesce(sum(dealer_transfer), 0), coalesce(sum(dealer_fee), 0), coalesce(sum(order_value), 0)
    into v_total, v_fee, v_order
    from public.lhs_store_fee_lines
   where dealer_code is not null
     and coalesce(approve_status, '') not like '%ไม่อนุมัติ%'
     and (p_dealer is null or dealer_code = p_dealer);

  return jsonb_build_object('ok', true, 'total_transfer', v_total, 'total_fee', v_fee, 'total_order', v_order, 'months', v_months);
end;
$$;

-- รายการงานของเดือน (drill-down)
create or replace function public.lhs_store_fee_month_lines(p_period text, p_dealer text default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare v_rows jsonb;
begin
  select coalesce(jsonb_agg(row_to_json(t) order by t.dealer_transfer desc), '[]'::jsonb) into v_rows
  from (
    select dealer_code, dealer_name, order_number, document_number, customer_name, project_name,
           sub_solution_name, so_created_date, order_value, dealer_fee, dealer_fee_ex_vat, dealer_wht, dealer_transfer
    from public.lhs_store_fee_lines
    where period = p_period
      and dealer_code is not null
      and coalesce(approve_status, '') not like '%ไม่อนุมัติ%'
      and (p_dealer is null or dealer_code = p_dealer)
    limit 3000
  ) t;
  return jsonb_build_object('ok', true, 'lines', v_rows);
end;
$$;

-- เรียกผ่าน API ฝั่ง server (service role) เท่านั้น — default ของ Postgres ให้ PUBLIC execute จึงต้อง revoke จาก public ด้วย
revoke all on function public.lhs_store_fee_summary(text) from public, anon, authenticated;
revoke all on function public.lhs_store_fee_month_lines(text, text) from public, anon, authenticated;
grant execute on function public.lhs_store_fee_summary(text) to service_role;
grant execute on function public.lhs_store_fee_month_lines(text, text) to service_role;
