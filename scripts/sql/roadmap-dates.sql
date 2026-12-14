-- Project Timeline: วันที่เริ่ม / จบจริง + หลายปี (14 ธ.ค. 69)
-- เพิ่มคอลัมน์อย่างเดียว ไม่ลบของเดิม: โค้ดเดิมที่ใช้ year/start_m/end_m ยังทำงานได้จนกว่าจะ deploy ใหม่ (โค้ดใหม่เขียนทั้ง 2 ชุด)
alter table public.roadmap_items add column if not exists start_date date, add column if not exists end_date date;
update public.roadmap_items
   set start_date = make_date(year, start_m, 1),
       end_date = (make_date(year, end_m, 1) + interval '1 month' - interval '1 day')::date
 where start_date is null or end_date is null;
-- งานคร่อมปี (เช่น พ.ย. 69 – ก.พ. 70) ทำให้ end_m < start_m ได้ -> ใช้ตรวจวันที่แทน
alter table public.roadmap_items drop constraint if exists roadmap_items_check;
alter table public.roadmap_items drop constraint if exists roadmap_items_dates_check;
alter table public.roadmap_items add constraint roadmap_items_dates_check check (start_date is null or end_date is null or end_date >= start_date);
create index if not exists roadmap_items_dates_idx on public.roadmap_items (start_date, end_date);
