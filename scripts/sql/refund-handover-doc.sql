-- คำขอคืนเงินบางส่วน: เพิ่มเอกสาร "ใบส่งมอบงาน" (kind = handover) — ผู้ใช้กำหนด 11 ธ.ค. 69
-- เพิ่มค่าที่ยอมรับใน check constraint อย่างเดียว (ไม่แตะข้อมูลเดิม ; โค้ดเดิมที่ยังไม่ deploy ทำงานได้ตามปกติ)
do $$
declare c text;
begin
  select conname into c from pg_constraint
  where conrelid = 'public.refund_files'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%wht_cert%';
  if c is not null then execute format('alter table public.refund_files drop constraint %I', c); end if;
end $$;
alter table public.refund_files add constraint refund_files_kind_check
  check (kind = any (array['wht_cert', 'company_cert', 'id_card', 'bookbank', 'slip', 'receipt', 'handover', 'revised_receipt', 'other']));
