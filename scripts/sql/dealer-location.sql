-- ที่อยู่ + พิกัดร้าน (3 ธ.ค. 69)
-- แหล่ง: master_import/rept_gp_channelmodel.xlsx (sap_address, Latitude, Longitude) ผ่าน scripts/sync-dealer-location.mjs
-- address/lat/lng = ค่าที่ใช้จริง ; sap_* = ค่าดิบล่าสุดจากไฟล์
-- geo_source = 'sap' (sync เขียนทับได้) | 'manual' (Admin ตั้งเอง sync ไม่แตะ)
-- geo_warn = เหตุผลที่ควรตรวจหมุด (sync คำนวณ ; null = ไม่พบปัญหา)
alter table public.dealers
  add column if not exists address text,
  add column if not exists lat double precision,
  add column if not exists lng double precision,
  add column if not exists sap_address text,
  add column if not exists sap_lat double precision,
  add column if not exists sap_lng double precision,
  add column if not exists geo_source text not null default 'sap',
  add column if not exists geo_warn text,
  add column if not exists geo_osm text,
  add column if not exists geo_updated_at timestamptz,
  add column if not exists geo_updated_by text;

do $$ begin
  alter table public.dealers add constraint dealers_geo_source_chk check (geo_source in ('sap', 'manual'));
exception when duplicate_object then null; end $$;

do $$ begin
  alter table public.dealers add constraint dealers_latlng_chk check (
    (lat is null and lng is null) or (lat between 5 and 21 and lng between 97 and 106)
  );
exception when duplicate_object then null; end $$;

-- (3 ธ.ค. 69) ล็อกที่อยู่แยกจากหมุด: address_source = 'manual' -> sync ไม่ทับที่อยู่ แต่ยังอัปเดตหมุด SAP และคำนวณคำเตือนเทียบกับที่อยู่นี้
alter table public.dealers add column if not exists address_source text not null default 'sap';
do $$ begin
  alter table public.dealers add constraint dealers_address_source_chk check (address_source in ('sap', 'manual'));
exception when duplicate_object then null; end $$;
