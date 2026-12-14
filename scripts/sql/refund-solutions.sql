-- คำขอคืนเงิน: กลุ่มงานใหม่ (14 ธ.ค. 69)
--   roof  = Roof Installation  -> Area ของร้าน (เหมือนเดิม)
--   metal = Metal Roof         -> อานนท์ ศรีอุทัย (ทิ้ว) arnsri@scg.com (แทนนวพล)
--   reno  = Roof Reno (ใหม่)   -> อานนท์ ศรีอุทัย (ทิ้ว)
--   smart = Solar & AAF & AAQ  -> ภควันต์ ประคงบุญ (แบค) (คีย์เดิม ชื่อบนหน้าจอเปลี่ยน)
-- เพิ่มค่า 'reno' ได้ก่อน deploy โค้ด (โค้ดเดิมไม่ส่งค่านี้) ; ผู้อนุมัติตั้งด้วย scripts/provision-refund-team.mjs --apply
alter table public.refund_requests drop constraint refund_requests_job_group_check;
alter table public.refund_requests add constraint refund_requests_job_group_check check (job_group in ('roof', 'metal', 'reno', 'smart'));
alter table public.refund_approvers drop constraint refund_approvers_job_group_check;
alter table public.refund_approvers add constraint refund_approvers_job_group_check check (job_group in ('metal', 'reno', 'smart'));
