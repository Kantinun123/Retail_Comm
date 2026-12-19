-- คู่มือ BA Portal (PPTX/PDF) สำหรับขั้นลงทะเบียนข้อมูลรับค่า Incentive : bucket private + ทะเบียนไฟล์ (เข้าถึงผ่าน service_role เท่านั้น)
create table if not exists public.app_manuals (
  id bigserial primary key,
  title text not null,
  path text not null unique,
  size bigint not null default 0,
  ext text not null,
  sort int not null default 0,
  created_by uuid,
  created_at timestamptz not null default now()
);
alter table public.app_manuals enable row level security;
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('app-manuals', 'app-manuals', false, 26214400, array['application/vnd.openxmlformats-officedocument.presentationml.presentation','application/vnd.ms-powerpoint','application/pdf'])
on conflict (id) do nothing;