-- สัดส่วนผู้ประเมิน (Cust Sat response rate) = คนที่ตอบแบบประเมิน / ลูกค้าที่ใช้บริการ
--   HE        : ผู้ประเมิน = cust_sat_lines ; ลูกค้าที่ใช้บริการ = Opp CRM ทั้งหมด (design_intake_lines) + งานสำรวจ BA type S (ba_service_sales_lines)
--   SCG Home  : ผู้ประเมิน = scghome_sat_lines ; ลูกค้าที่ใช้บริการ = Job ที่ขายสินค้าได้ใน Odoo (odoo_job_counts, ลูกค้าเดียวกันซื้อซ้ำใกล้กันนับ 1)
-- ตารางนี้ถูกเขียนโดย scripts/sync-odoo-jobs.mjs (service role) ; RLS เปิดไม่มี policy

create table if not exists public.odoo_job_counts (
  period       text    not null,          -- YYYY-MM (เดือนของ Job แรกในกลุ่มที่รวมกัน)
  dealer_code  text    not null,
  jobs         integer not null,          -- จำนวน Job หลังรวมลูกค้าซ้ำ
  raw_orders   integer not null,          -- ใบสั่งขายดิบ (sale_order ที่ยอดขาย > 0) เพื่อเทียบ
  window_days  integer not null,          -- ช่วงวันที่ใช้รวมลูกค้าซ้ำ
  updated_at   timestamptz not null default now(),
  primary key (period, dealer_code)
);
alter table public.odoo_job_counts enable row level security;
revoke all on public.odoo_job_counts from public, anon, authenticated;
grant all on public.odoo_job_counts to service_role;

create or replace function public.eval_response_rate(p_dealer text default null)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with scope as (
    select code, model from dealers
    where model in ('Housing Expert', 'SCG Home')
      and ((p_dealer is null and report_active) or code = p_dealer)
  ),
  he_resp as (
    select c.period, count(*)::int n from cust_sat_lines c join scope s on s.code = c.dealer_code and s.model = 'Housing Expert' group by c.period
  ),
  -- ตัดลูกค้าซ้ำ: ลูกค้า 1 ราย (Opp = account_id, BA = ชื่อลูกค้า) นับ 1 ครั้งต่อร้านต่อปี ในเดือนแรกที่ปรากฏ
  -- (ลูกค้าที่อยู่ทั้ง Opp และ BA แยกไม่ได้ เพราะไม่มีรหัสเชื่อมกัน)
  he_opp as (
    select period, count(*)::int n from (
      select min(i.period) period
      from design_intake_lines i join scope s on s.code = i.dealer_code and s.model = 'Housing Expert'
      group by i.dealer_code, coalesce(nullif(i.account_id, ''), i.opp_id), substr(i.period, 1, 4)
    ) x group by period
  ),
  he_ba as (
    select period, count(*)::int n from (
      select min(b.period) period
      from ba_service_sales_lines b join scope s on s.code = b.dealer_code and s.model = 'Housing Expert'
      where b.type_of_job = 'S'
      group by b.dealer_code, regexp_replace(lower(coalesce(nullif(trim(b.customer_name), ''), b.job_code)), '\s+', '', 'g'), substr(b.period, 1, 4)
    ) x group by period
  ),
  he_periods as (
    select period from he_resp union select period from he_opp union select period from he_ba
  ),
  scg_resp as (
    select c.period, count(*)::int n from scghome_sat_lines c join scope s on s.code = c.dealer_code and s.model = 'SCG Home' group by c.period
  ),
  scg_jobs as (
    select o.period, sum(o.jobs)::int n from odoo_job_counts o join scope s on s.code = o.dealer_code and s.model = 'SCG Home' group by o.period
  ),
  scg_periods as (
    select period from scg_resp union select period from scg_jobs
  )
  select jsonb_build_object(
    'ok', true,
    -- ช่วงเดือนที่แบบสอบถามเก็บข้อมูลจริง (ทุกร้านของโมเดล) ; นอกช่วงนี้ไม่ใช่ "ไม่มีคนตอบ" แต่ยังไม่ได้เก็บ/ยังไม่ได้นำเข้า
    'range', jsonb_build_object(
      'Housing Expert', (select jsonb_build_object('from', min(c.period), 'to', max(c.period)) from cust_sat_lines c join dealers d on d.code = c.dealer_code and d.model = 'Housing Expert'),
      'SCG Home', (select jsonb_build_object('from', min(period), 'to', max(period)) from scghome_sat_lines)
    ),
    'rows', coalesce((
      select jsonb_agg(r order by r->>'model', r->>'period') from (
        select jsonb_build_object('model', 'Housing Expert', 'period', p.period,
                 'respondents', coalesce((select n from he_resp where period = p.period), 0),
                 'jobs_a', coalesce((select n from he_opp where period = p.period), 0),
                 'jobs_b', coalesce((select n from he_ba where period = p.period), 0)) r
        from he_periods p
        union all
        select jsonb_build_object('model', 'SCG Home', 'period', p.period,
                 'respondents', coalesce((select n from scg_resp where period = p.period), 0),
                 'jobs_a', coalesce((select n from scg_jobs where period = p.period), 0),
                 'jobs_b', 0) r
        from scg_periods p
      ) x
    ), '[]'::jsonb)
  );
$$;
revoke execute on function public.eval_response_rate(text) from public, anon, authenticated;
grant execute on function public.eval_response_rate(text) to service_role;
