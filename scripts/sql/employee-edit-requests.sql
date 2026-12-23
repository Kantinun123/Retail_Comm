-- คำขอแก้ไขข้อมูลพนักงาน (ธ.ค. 69) — ใช้ตาราง employee_requests เดิม kind = 'edit'
-- payload = { changes: {field: ค่าใหม่}, base: {field: ค่าเดิมตอนขอ}, reason, approvedFields? }
alter table public.employee_requests drop constraint if exists employee_requests_kind_check;
alter table public.employee_requests add constraint employee_requests_kind_check check (kind in ('new','edit'));
alter table public.employee_requests add column if not exists target_rep_code text;
-- พนักงาน 1 คนมีคำขอแก้ไขที่รออยู่ได้ครั้งละ 1
create unique index if not exists employee_requests_one_pending_edit on public.employee_requests (target_rep_code) where kind = 'edit' and status = 'pending';
create index if not exists employee_requests_kind_idx on public.employee_requests (kind, status, created_at desc);
