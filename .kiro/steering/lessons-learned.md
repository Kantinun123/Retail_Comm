---
inclusion: always
---

# Development Guidelines: Lessons Learned

> **Purpose**: Actionable guidelines to follow during implementation to avoid common errors and maximize efficiency.

---

## 🚀 PERFORMANCE RULES (Follow Every Time)

### Rule 1: ALWAYS Execute Tools in Parallel
**Before every tool invocation, ask: "Can these run in parallel?"**

```typescript
// ❌ SLOW - Sequential tool calls
readFile("file1.ts")
readFile("file2.ts")

// ✅ FAST - Parallel tool calls in a single turn
```

**Impact**: 5-10x faster execution

### Rule 2: Trust Context - Don't Re-Read
**Read once, trust the result. Only re-read on actual errors.**

```typescript
// ❌ SLOW - Re-reading unnecessarily
readFile("App.tsx")
// ... make edit ...
readFile("App.tsx") // Wasteful re-read

// ✅ FAST - Read once, apply edit, trust the result
```

### Rule 3: Verify Once at the End
**Make all changes first, then run build or check once.**

```bash
# ❌ SLOW - Verify after each single edit
# Edit 1 → pnpm build
# Edit 2 → pnpm build

# ✅ FAST - Complete edits, then verify once
# Edit 1, 2, 3 → pnpm build
```

### Rule 4: Use Line Ranges and Search
**Don't read entire large files when you need specific sections.**

```typescript
// ❌ SLOW - Read 500 lines to check one function
readFile("large_file.ts")

// ✅ FAST - Search first, then read targeted range
grepSearch(query="functionName", includePattern="**/*.ts")
readFile("large_file.ts", startLine=100, endLine=120)
```

---

## 🐛 COMMON ERRORS & RECOVERIES

### TypeScript & React Guidelines

**React Named Imports**
```typescript
// ✅ Named imports (React 17+)
import { useState, useEffect } from 'react'

// ❌ Avoid default React import unless needed
import React from 'react'
```

**Null Safety**
```typescript
// ✅ Use optional chaining and nullish coalescing
const name = user?.name ?? 'Unknown'
```

---

### Tailwind CSS 4 & Font Loading

**Avoid `@import url()` in CSS Files**
```css
/* ❌ FAILS - Tailwind CSS 4 strips external @import url() in CSS */
@import "tailwindcss";
@import url('https://fonts.googleapis.com/...');

/* ✅ Load Google Fonts via <link> tags in layout.tsx */
```

```tsx
// src/app/layout.tsx
<html lang="en">
  <head>
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
    <link href="https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@400;700&display=swap" rel="stylesheet" />
  </head>
  ...
</html>
```

**Recovery**: Always load Google Fonts using `<link>` tags inside `layout.tsx` when working with Tailwind CSS 4.

---

### Large Component Editing

**Incremental Append Corruption**
```
# ❌ FAILS - Modifying a 500+ line TSX file via many small append calls
# Result: Duplicated functions, misaligned JSX, syntax errors

# ✅ Replace targeted sections cleanly with context or rewrite large files in structured chunks
```

**Recovery**: When editing large single-file components (>200 lines), make precise replacements including surrounding line context. If errors occur, rewrite the file in a single structured operation.

---

## 🔧 QUICK COMMANDS

```bash
pnpm dev       # Start development server
pnpm build     # Verify TypeScript & Next.js production build
pnpm lint      # Run ESLint validation
```

---

## 📋 DEVELOPMENT CHECKLIST

- [ ] Execute independent tools in parallel.
- [ ] Read files once and trust edit operations.
- [ ] Use line ranges or grep search for quick navigation.
- [ ] Verify build cleanly with `pnpm build` at the end of feature implementation.


---

## 🧾 Session Log: Porting commission-app (static HTML) → Next.js

### Encoding: preserve Thai (UTF-8) when extracting data via PowerShell
```
# ❌ FAILS - Set-Content default encoding mangled Thai into mojibake (เธ...)
Set-Content -Path out.ts -Value $data -Encoding UTF8   # still added BOM / wrong page

# ✅ Use .NET UTF8Encoding($false) for both read and write
$utf8 = New-Object System.Text.UTF8Encoding($false)
$c = [System.IO.File]::ReadAllText($path, $utf8)
[System.IO.File]::WriteAllText($out, $content, $utf8)
```
**Recovery**: When copying Thai/Unicode data literals out of source files, always read AND write with `System.Text.UTF8Encoding($false)`.

### Type exports: import types from where they are declared
- `MonthBucket`, `GroupAgg`, `SolutionAgg` were declared in `logic.ts`, not `types.ts`.
- **Recovery**: `import { fn, type TypeName } from "./logic"` — don't assume all types live in `types.ts`.

### sessionStorage in React 19: use useSyncExternalStore, not setState-in-effect
```
// ❌ ESLint error react-hooks/set-state-in-effect (cascading renders)
useEffect(() => { setSession(readSession()); setReady(true); }, []);

// ✅ External store pattern for sessionStorage-backed state
const session = useSyncExternalStore(subscribe, getSnapshot, () => null);
// getServerSnapshot returns null so `ready = session !== null` guards SSR/hydration
```
**Recovery**: For any browser-only external store (sessionStorage/localStorage), read via `useSyncExternalStore` with a server snapshot of `null`.

### Toolchain: pnpm not on PATH on Windows
```
corepack enable
corepack prepare pnpm@latest --activate   # then `pnpm install` / `pnpm build`
```

### Environment note
- `pnpm dev` may report "Another next dev server is already running" on port 3000; a server can already be up. Verify against the existing server instead of forcing a new one.

---

## 🔐 Supabase RLS vs Session Model (Phase ง)

**อาการ**: ย้าย data layer ให้ hydrate จาก Supabase ฝั่ง client แล้วข้อมูลว่าง (ทุก query คืน `[]` แม้ตารางมีข้อมูล)

**สาเหตุ**: ตารางเปิด RLS policy เป็น `to authenticated` (เฉพาะผู้ล็อกอินผ่าน Supabase Auth) แต่แอปนี้ล็อกอินด้วย `sessionStorage` (dropdown role แบบ MVP) ไม่ใช่ Supabase Auth จริง → browser client เป็น `anon` → RLS บล็อก คืน 0 แถว (status ยังเป็น 200 ทำให้เข้าใจผิดว่าสำเร็จ)

**วิธีเช็คเร็ว**: ยิง REST ตรงด้วย publishable (anon) key:
```
Invoke-WebRequest "$url/rest/v1/<table>?select=*&limit=1" -Headers @{ apikey=$key; Authorization="Bearer $key" }
```
ถ้า body = `[]` ทั้งที่มีข้อมูล = RLS บล็อก anon

**ทางแก้ (เลือกตามบริบท)**:
- ปลอดภัยสุด: เชื่อม Supabase Auth จริงก่อน แล้วค่อยเปิด client-side hydration (เลือกทางนี้ — เก็บโค้ด hydration ไว้แบบ dormant)
- เดโมเร็ว: เพิ่ม policy `to anon` สำหรับ SELECT (⚠️ ข้อมูลกลายเป็น public เพราะ publishable key เปิดเผยฝั่ง client)
- กลาง: ดึงผ่าน server action/route ด้วย service role (bypass RLS) ไม่เปิด anon

**บทเรียน**: ก่อนออกแบบ client-side fetch จาก Supabase ให้เช็คก่อนว่า auth model ของแอปตรงกับ RLS policy หรือไม่ — session แบบ custom (sessionStorage) ไม่ทำให้ Supabase client เป็น authenticated

---

## 🔐 SECURITY DEFINER function ที่ใช้ใน RLS ต้อง GRANT EXECUTE (Auth เฟส 2)

**อาการ**: หลัง `revoke execute ... from anon, authenticated` บน helper functions ที่ใช้ใน RLS policy → ทุก query พังด้วย `permission denied for function my_emp_id` (code 42501)

**สาเหตุ**: RLS policy เรียก helper function (เช่น `my_emp_id()`, `is_admin()`) ตอนประเมินสิทธิ์ — caller (anon/authenticated) ต้องมี **EXECUTE** ถึงจะเรียกได้ แม้ function เป็น `SECURITY DEFINER` ก็ตาม (definer เปลี่ยนแค่ "บริบทตอนรัน" ไม่ใช่ "สิทธิ์เรียก")

**วิธีแก้**: `grant execute on function ... to anon, authenticated` — ต้องให้ role ที่อยู่ใน policy เรียก function ได้เสมอ

**หมายเหตุ advisor**: Supabase advisor จะเตือน WARN `anon/authenticated_security_definer_function_executable` สำหรับ helper เหล่านี้ — เป็น WARN ที่ยอมรับได้ (functions จำเป็นต้อง callable เพื่อให้ RLS ทำงาน) ไม่ใช่ ERROR อย่าไป revoke execute ออกเพื่อปิด warning เพราะจะทำ RLS พัง

**ทางเลือกถ้าอยากปิด warning จริง ๆ**: inline logic ใน policy (ไม่ใช้ function) หรือย้าย helper ไป schema ที่ไม่ expose ผ่าน PostgREST (เช่น schema `private`)

---

### Next.js 16 cacheComponents: ห้าม `export const dynamic` ใน Route Handler

```ts
// ❌ FAILS — build error: "Route segment config 'dynamic' is not compatible with nextConfig.cacheComponents"
export const dynamic = "force-dynamic";

// ✅ ลบออก — route handler ที่อ่าน query string / cookies / request body
//    ถูก Next.js ถือเป็น dynamic โดยอัตโนมัติอยู่แล้ว ไม่ต้องประกาศ
```

**สาเหตุ**: โปรเจคเปิด `cacheComponents` ใน `next.config.ts` ซึ่ง incompatible กับ route segment config `dynamic` (เหมือนกรณี page ที่ต้องใช้ `export const instant = false` + `<Suspense>` แทน `force-static`).

**Recovery**: เอา `export const dynamic = ...` ออกจาก route handler ทั้งหมด. ถ้าต้องการบังคับ dynamic ให้พึ่งพฤติกรรมอัตโนมัติ (อ่าน `req.nextUrl.searchParams` / `cookies()` / `req.json()` ก็เพียงพอ).

---

## 🐛 Store-Eval Sub-Items: ต้องเก็บทุกคน (People categories ประเมินรายบุคคล)

**อาการ**: modal "คะแนนรายด้าน" แสดงข้อย่อยเป็น ✓ ครบทุกข้อ ทั้งที่คะแนนหมวดไม่เต็ม (เช่น "ทักษะพนักงานขาย 27.5/35")

**สาเหตุ**: หมวด People (s4_staff, s5_estimate, s6_sales) ในชีตประเมินแยกเป็นรายคน (คนที่ 1/2/3 คนละชุดคอลัมน์) แต่ import เดิมเก็บเฉพาะคนที่ 1 ซึ่งผ่านครบ → คนที่ 2 ที่ตกบางข้อหายไป ทำให้ผลรวมหมวดไม่ตรงกับข้อย่อยที่แสดง

**วิธีแก้**:
1. เพิ่มคอลัมน์ `staff_no` ใน `store_eval_items` (null = หมวดร้าน/Physical, 1/2/3 = พนักงานคนที่ N)
2. แก้ `scripts/import-eval-items.mjs`: แยก PHYSICAL (staff_no=null) กับ PEOPLE (วน person 1/2/3 ตาม column group, ข้ามคนที่ทุกคอลัมน์ว่าง)
3. RPC `store_eval_items` คืน `staff_no` + `order by category_key, staff_no nulls first, item_no`
4. store client: เพิ่ม `staffNo` ใน `EvalItem`; UI `CategoryRow` จัดกลุ่มด้วย `groupByStaff()` แล้วแสดงหัวข้อ "พนักงานคนที่ N" + จำนวนข้อที่ตกต่อคน

**บทเรียน**: ก่อน import ข้อมูลแบบตรวจที่มีหลาย entity (เช่นหลายคน/หลายรายการต่อ 1 submission) ให้ตรวจ layout คอลัมน์ว่ามีการซ้ำกลุ่มต่อ entity หรือไม่ อย่าเก็บแค่ entity แรก

---

## 🧭 Cust. Sat.: ไม่มีคอมเมนต์แยกรายด้าน + กรอง insight ด้วยคะแนน < 7

**บริบท**: ผู้ใช้ขอให้ "เมื่อหัวข้อใดต่ำกว่า 7 ให้แสดงคอมเมนต์ว่าเรื่องอะไร" แต่ `cust_sat_lines` มีคอมเมนต์แค่ 2 ช่องต่อรีวิว (impress_text/improve_text) เป็นความเห็นรวมของทั้งรีวิว **ไม่มีคอมเมนต์ผูกกับด้านที่ได้คะแนนต่ำ** (sheet DATA คอลัมน์ 10-13,15,17 เป็นตัวเลขล้วน; คอมเมนต์อยู่ col 18-19)

**วิธีแก้ (ทำได้จริงตามข้อมูล)**:
1. MonthDetailModal: ด้านที่คะแนนเฉลี่ย < 7 แสดงแดง + ป้าย "ต้องปรับปรุง"
2. เพิ่มปุ่ม "ดูรีวิวของด้านที่คะแนนต่ำ" ใน modal → เปิด ReviewsModal พร้อม filter "low" (lowCats ไม่ว่าง) เพื่อให้อ่าน improve_text เป็นบริบท
3. ReviewsModal: แต่ละรีวิวแสดง chip ด้านที่ < 7 (lowCats) ที่คำนวณฝั่ง client จาก q_* ที่ RPC ส่งมา
4. insight band: กรอง improve_text เฉพาะรีวิวที่ `least(q_welcome..q_refer) < 7` + เพิ่มฟิลด์ `insight_total` แยกจาก `improve_total`

**Data note**: ไฟล์ "Cus Sat - Housing Expert & SCG HOME.xlsx" ให้ใช้ **เฉพาะ sheet DATA** (2,536 แถว) — sheet "Cus Sat - New" เป็น subset ที่รวมอยู่ใน DATA แล้ว (เดิม import รวมทั้งสองทำให้ซ้ำ 300 แถว) ลบ block การอ่าน "Cus Sat - New" ออกจาก import-cust-sat.mjs

**บทเรียน**: เมื่อผู้ใช้ขอฟีเจอร์ที่ data ไม่รองรับตรงๆ ให้ตรวจ schema ก่อน แล้วเสนอทางเลือกที่ data รองรับ (ไฮไลต์ + ลิงก์ไปบริบท + กรอง) แทนการ fabricate การ map ที่ไม่มีจริง

---

## 💰 Service Sales (ยอดขายงานบริการ) — win_contract_all.xlsx

**ไฟล์**: `commission-app/ยอดขายทั้งหมด/ยอดขายงานบริการ LHS_Rudy ร้านค้า/win_contract_all.xlsx` (Sheet1, 38,917 แถว, 103 คอลัมน์)

**ข้อควรรู้เรื่องการ map ร้าน**:
- **อย่าใช้ BPNO** เป็นรหัสร้าน — 90% เป็น "None" ไม่ผูกร้าน
- รหัสร้านจริงได้จาก `rept_gp_shopgroup` → map กับ `Master_Dealer.csv` (normalize ชื่อ, เหมือน `import-lhs-purchase-discount.mjs`)
- ยอดที่ map เข้าร้าน dealer ได้ = ~23% (9,188 แถว) ที่เหลือเป็น shopgroup อื่น (Onetime, SCG Home, บริษัทติดตั้ง) → เก็บเป็น `dealer_code = null` ให้ admin เห็นเป็น "ไม่ระบุร้าน"

**ยอดขาย**: `plan_amount_incl_vat` (รวม VAT), ใช้ทุกสถานะ (ไฟล์เป็น win ทั้งหมด)

**period**: จาก `project_close_date` (serial → YYYY-MM) ข้ามแถวที่ไม่มีวันปิด (381 แถว)

**3-group rollup** (จาก hierarchy H3/H5):
- SMART SOLUTION = H3 ∈ {AIR SOLUTION, SOLAR ROOF, HOME AUTOMATION, CEILING & WALL PERFORMANCE}
- Qchang = H3=HOME RENOVATION SYSTEM หรือ H5 ∈ {ROOF REPAIR, REROOF, ROOF REPAINT, ROOF RENEW, TOP UP ROOF}
- ROOF SERVICE = H3 ∈ {ROOF SYSTEM, METAL ROOF} (ที่เหลือ)
- sub_group: ROOF/SMART ใช้ H4, Qchang ใช้ H5

**Scope ใน RPC**: `p_dealer null` = admin (รวมทุกแถว incl. unmapped) ; `code` = เฉพาะ `dealer_code = code` (dealer เห็นเฉพาะร้านตัวเอง, ไม่เห็น unmapped)

**ของที่สร้าง**: ตาราง `service_sales_lines` + `import-service-sales.mjs` + RPC `service_sales_summary`/`service_sales_groups` + `/api/service-sales` + `service-sales-store.ts` + `service-sales-screen.tsx` (hero + YearChips + 3-group accordion) + page `/app/service-sales` + หัวข้อ "ยอดขาย" ในหน้าหลัก + nav admin

---

## 🔄 Dev server 404 ทุกหน้า หลังสลับ build/dev (Turbopack cache เพี้ยน)

**อาการ**: หลังรัน `pnpm build` แล้ว restart `pnpm dev` → ทุกหน้า (รวมหน้าที่มีมานาน เช่น /app/home) ตอบ 404 ทั้งที่ไฟล์ route มีจริงและ build ผ่าน

**สาเหตุ**: `pnpm build` กับ `pnpm dev` (Turbopack) ใช้ cache ใน `.next` คนละชุด สลับกันไปมาทำให้ manifest เพี้ยน

**วิธีแก้**: หยุด dev server → `Remove-Item -Recurse -Force .next` → เปิด `pnpm dev` ใหม่ (ยืนยันด้วยการยิง request เห็น 200)

**ป้องกัน**: หลังตรวจ build เสร็จ ถ้าจะ restart dev อยู่เรื่อยๆ ควรเลี่ยงการ build ทับ dev หรือ clear `.next` ก่อนเปิด dev

---

## 📊 BA Service Sales — Pending B2C Offline.xlsx (แหล่งที่ 2 ของยอดขายงานบริการ)

**ไฟล์**: `commission-app/ยอดขายทั้งหมด/ยอดขายงานบริการ BA ร้านค้า/Pending B2C Offline.xlsx` sheet "raw data" (7,867 แถว)

**ข้อควรรู้**:
- **job_id ซ้ำ 76 กลุ่ม** (เนื้อหาเหมือนกันทุกช่อง) → ต้อง dedupe ด้วย `job_id` ก่อนสรุปยอด (ไม่ใช่ `job_code` เพราะ 1 job_code มีได้ทั้งแถว S และ I)
- **type_of_job**: `S` = สำรวจหน้างาน (survey), `I` = ติดตั้งหน้างาน (installation) — ตามคำสั่งผู้ใช้ **รวมทั้ง S และ I เป็นยอดขาย** (S มักมี gmv เป็นค่าสำรวจหลักร้อย/พัน แต่ก็ถือเป็นยอดขาย)
- **ยอด** = `gmv`, สถานะ = `sale_status = win`, period จาก `win_date`
- **map ร้าน 2 ชั้น**: (1) ใช้ `dealer_code` ที่ติดมาในไฟล์ตรง ๆ ก่อน (เช็คกับตาราง `dealers` จริงใน Supabase — ตรงเกือบ 100%) (2) ถ้าไม่มี ลอง map `store_name` ผ่าน `Dealer Name_BA App_1-4` ใน Master_Dealer.csv (3) map ไม่ได้ → `dealer_code = null` เก็บไว้ให้ admin เห็น "ไม่ระบุร้าน" (ส่วนใหญ่เป็นชื่อ Q-CHANG/GT ที่ไม่ตรง format)
- **ไม่ซ้ำกับไฟล์ Rudy** (win_contract_all.xlsx) — ตรวจด้วย job_code และยอดเงินที่มีเศษสตางค์ ไม่พบ overlap นัย่สำคัญ → เป็นแหล่งข้อมูลคนละชุดจริง

**สถาปัตยกรรมรวม 2 แหล่ง**: สร้าง view `service_sales_union` (security_invoker, revoke anon/authenticated) รวม `service_sales_lines` (source='rudy') + `ba_service_sales_lines` (source='ba') คอลัมน์ให้ตรงกัน แล้ว RPC ทุกตัว (`service_sales_summary/groups/month_groups/jobs`) เพิ่ม param `p_source` (null = รวมทั้งคู่) อ่านจาก view นี้แทนตารางเดิมตรง ๆ — ทำให้ของเดิม (`/app/service-sales`) ใช้งานต่อได้แบบไม่พังพร้อมรวมแหล่งใหม่เข้าไปอัตโนมัติ

**UI**: หน้ารวม `/app/service-sales` (source=null) มีการ์ดย่อย 2 ใบแยกไปหน้า `/app/service-sales/lhs` และ `/app/service-sales/ba` (คนละ URL แต่ใช้ component เดียวกันผ่าน prop `source`) หน้าแรกก็เหมือนกัน: กล่องรวม + การ์ดย่อย 2 ใบ

---

## 🔁 อัปเดตไฟล์ LHS Commission (Housing Expert) — ขั้นตอนอัปเดตข้อมูลรอบถัดไป

**หลักการ**: ผู้ใช้วางไฟล์ใหม่ (ชื่อใหม่) ในโฟลเดอร์เดิมแล้วแจ้ง → เทียบกับไฟล์เดิม → dry-run → apply (ไม่วางทับชื่อเดิม)

**ความเสี่ยงที่เจอ (อย่าพลาดซ้ำ)**:
1. `lhs_commission_lines` ถูกเขียนจาก 2 สคริปต์: `import-lhs-commission.mjs` (Housing Expert) และ `import-lhs-scghome.mjs` (SCG Home, **append**) — สคริปต์เดิมล้างทั้งตารางด้วย `delete().neq("id",0)` ซึ่ง **จะลบแถว SCG Home ทิ้งไปด้วย** → แก้เป็นลบเฉพาะ `source_file` ของ Housing Expert (`.in("source_file",[OLD_CSV, NEW_XLSX])`)
2. `rep_code` ไม่ได้มาจากไฟล์ แต่ถูกเติมภายหลังด้วย `backfill-rep-code.mjs` (vendor_code -> sale_reps.netsuite_id) → หลัง re-import ต้องรัน `node scripts/backfill-rep-code.mjs` ทุกครั้ง ไม่งั้นหน้าพนักงานรายคน (`p_rep`) ว่างเปล่า
3. ไฟล์ CSV เดิมมีแถว placeholder (มีแค่ Year/Month ไม่มี order_number) ของ ต.ค./พ.ย./ธ.ค. เดือนละ 100 แถว ถูกนำเข้าเป็นแถวว่าง 300 แถว → สคริปต์ใหม่ข้ามแถวที่ไม่มี order_number (RPC กรอง dealer_code is not null อยู่แล้ว หน้าจอจึงไม่เปลี่ยน)

**ไฟล์ใหม่ (summaryData_HousingExpert_2026 (1).xlsx)**: อ่านชีต `summarry_HEcommission`; วันที่เป็น Excel serial (ไม่ใช่ d/m/yyyy แล้ว); มีคอลัมน์ใหม่ `Dealer Code` (เช่น "0005100071" ตัด 0 นำหน้า) ใช้ map ร้านก่อนชื่อร้าน — ตรง dealers ใน Supabase 100% และไม่ขัดแย้งกับ map ด้วยชื่อ; เป็นข้อมูลสะสม (ครอบคลุมของเดิม 100 order_number, ยอด commission ไม่เปลี่ยน) + ต.ค. เพิ่ม 49 แถว

**ผล**: HE 149 แถว commission 287,984.14 + SCG Home 20 แถว 21,669.75 = 309,653.89 (ตรงกับ `lhs_commission_summary`); rep_code เติมได้ 147/149 (เหลือ V041942, V070278 ที่ไม่อยู่ใน sale_reps)


---

## 👁 Admin "ดูในมุมมอง" ร้านค้า/พนักงาน (view-as) + ตัวกรองประเภท/ภาค

**แนวคิด**: admin ดูหน้าเหมือนบัญชีร้านค้า (`/app/home`) หรือพนักงาน (`/app/home-staff`) โดยไม่ต้องสลับบัญชี ใช้กลไก scope เดิม (dealerCode / repCode) ที่หน้าจอรองรับอยู่แล้ว

**session (client-only, เหมือน storeFilter)**: เพิ่ม `adminViewMode` ('admin'|'store'|'staff'), `adminViewDealer`, `adminViewRep`, `adminViewRepName` + setters `enterStoreView/enterStaffView/exitAdminView` ใน `session.ts` — ล้างทั้งตอน login และ logout

**การเชื่อม 3 หน้า**:
- `view-mode-bar.tsx` โผล่เฉพาะ admin บน dashboard/home/home-staff; กรองร้าน ประเภท(model)→ภาค(region)→ร้าน แล้วเลือกระดับ ทั้งร้าน/รายพนักงาน
- **ผูกกับ storeFilter**: แถบใช้ `storeFilter` เป็นค่าตั้งต้น และตอนเลือกร้านในแถบก็ `setStoreFilter` ด้วย → ช่องเลือกร้านที่เดียว ไม่ซ้ำซ้อน (storeFilter เดิมคงไว้ ทำหน้าที่ขอบเขตของตาราง/ภาพรวม admin)
- `home-hub-screen` / `home-staff-hub-screen`: ยอมให้ admin render เมื่ออยู่ในมุมมอง (เดิม redirect ออก) + resolve dealerCode/repCode จาก adminView* + แถบ "กำลังดูมุมมอง…"
- `bottom-nav`: admin ในมุมมอง store/staff เมนูล่างเปลี่ยนเป็นแบบ role ที่ดู (หน้าหลัก+สอบถาม)

**ข้อมูล**: เพิ่มคอลัมน์ `region`/`province` ใน `dealers` + `sync-dealer-region.mjs` (จับ Dealer Code กับ Master_Dealer) — 65/68 ร้าน map ได้ 8 ภาค; 3 ร้านที่เพิ่มเองไม่มีใน Master (region ว่าง); `Dealer` type ใน client ตั้ง region/province เป็น optional เพราะ static fallback (raw-data.ts) ไม่มี

**หมายเหตุ dashboard hub-header (ข้อ 3)**: ไม่ได้ยกเครื่อง เพราะ hero เดิมของ dashboard แสดง commission/sales/paid-pending ครบอยู่แล้ว การเพิ่มการ์ด hub จะซ้ำข้อมูล — เลือกคงโครงเดิมไว้ ความสอดคล้องได้จากแถบมุมมอง + one-tap เข้า Hub จริง


---

## 🏠 Admin ใช้ Hub ร่วมกับร้านค้า (เลิกใช้หน้า dashboard วิเคราะห์เป็นหน้าแรก)

**เหตุผล**: dashboard เดิมเปิดมาคำนวณงานทุกแถวทั้งระบบ → หนัก + รก ; เปลี่ยนให้ admin เปิดมาเจอ Hub (`/app/home`) แบบ "ทุกร้าน" ซึ่งดึงแค่ยอดสรุป (summary API, dealerCode=null) → เบากว่ามาก และหน้าตาสอดคล้องกับ dealer/sales

**ยืนยันแล้ว**: summary API ทุกตัว (back-margin / ba-profit-share / service-sales / store-eval / cust-sat / commission / lhs / ba) คืนยอด "รวมทุกร้าน" เมื่อ dealerCode ว่าง → Hub ใช้ fetch ชุดเดิมได้เลย ไม่ต้องแก้ API

**การเปลี่ยน**:
- `home-hub-screen`: admin ไม่ redirect ไป dashboard แล้ว ; dealerCode = storeFilter (null=ทุกร้าน) หรือ adminViewDealer เมื่ออยู่ในมุมมองร้าน ; Back Margin/LHS Discount แสดงเมื่อ admin ดูทุกร้าน (adminAllStores) หรือร้าน HE
- เพิ่มการ์ด "เครื่องมือผู้ดูแล" บน Hub (staff-incentive, database, redemptions, points) เพราะเมนูล่าง admin ถูกย่อ
- `bottom-nav`: admin เมนูล่าง = หน้าหลัก + สอบถาม (+ กระดิ่ง + ฉัน เหมือน dealer) — เมนูจัดการย้ายไปการ์ด
- `useHomeHref()` + login-screen + exitAdminView → admin ไป `/app/home` (ไม่ใช่ /app/dashboard)
- **หน้า dashboard เดิมไม่ลบ** (route ยังอยู่ กันพัง) แค่ไม่ใช้เป็นหน้าแรก — ถ้าอยากกลับมาใช้ภายหลังได้

**ยังไม่ทำ (รอตัดสินใจ)**: ยัง ไม่ได้ commit ; ยังไม่ได้ลบ/ซ่อน route /app/dashboard อย่างเป็นทางการ


---

## 🧭 หน้าแรก admin = การ์ด launcher (ไม่ดึงตัวเลข เบาสุด)

**โครง**: `/app/home` แยก component ตาม role ผ่าน `home-router.tsx`:
- admin (ไม่อยู่ในมุมมองร้าน) → `admin-home-screen.tsx` (การ์ด launcher 4 ใบ ไม่ fetch ตัวเลข)
- admin กำลังดูมุมมองร้าน (adminViewMode=store) หรือ dealer → `home-hub-screen.tsx`
- sales → HomeHubScreen redirect ไป /app/home-staff

**4 การ์ด** แบ่ง 2 กลุ่ม: ดูข้อมูล (มุมมองร้านค้า / มุมมองพนักงาน — กดแล้ว picker โผล่ในหน้าเดียวกัน) + จัดการระบบ (ฐานข้อมูล / อนุมัติแลกของรางวัล). เอาออกตามที่ผู้ใช้สั่ง: staff-incentive, points (route ยังอยู่)

**ค้นหาร้านแบบพิมพ์ได้**: ดึง combobox จาก login-screen มาเป็น component กลาง `searchable-select.tsx` (`SearchableSelect` + `ComboOption`) ใช้ทั้ง picker ร้านและพนักงาน (กรองด้วย label/sub/value, cap 80 รายการ). ตัวกรองประเภท/ภาคเป็น native select, ส่วนร้าน/พนักงานเป็น SearchableSelect

**picker flow**: มุมมองร้านค้า = เลือกร้าน → `enterStoreView` → /app/home (HomeHubScreen store view) ; มุมมองพนักงาน = เลือกร้าน → โหลด sale_reps → เลือกคน → `enterStaffView` → /app/home-staff

**หมายเหตุ**: ควรรีสตาร์ท dev process ใหม่ (ไม่ reuse) หลังสลับ branch/แก้ไฟล์เยอะ ไม่งั้น Turbopack อาจค้าง module เก่า (เคยเจอ error หา dealer-login-form ไม่เจอทั้งที่ลบแล้ว)

---

## 👥 Store & Employee Master (ฐานข้อมูลร้าน+พนักงาน) — Phase 1

**เป้าหมาย**: ทำ `sale_reps` ให้เป็น employee master เต็มตัว + 2 View (Store Roster การ์ดรูป / Org Chart) + admin CRUD + อัปโหลดรูป โดยใช้เป็นแกน map ยอดขาย/ผลประโยชน์

**ตัดสินใจเชิงออกแบบ**:
- ไม่สร้างตารางพนักงานใหม่ — ขยาย `sale_reps` (มี netsuite_id/ba_app_id/di_id ที่ `backfill-rep-code.mjs` ใช้ map ยอดอยู่แล้ว ถ้าสร้างใหม่ต้องรื้อ RPC+backfill ทั้งหมด)
- `position` (store_exec/area_mng/coach/se/sale_floor) กับ `level` (B=Beginner1 / S=Standard2 / A=Advance3) แยกมิติกัน
- หัวหน้า (area/coach) ดูแลหลายร้าน → ตารางเชื่อม many-to-many `rep_store_assignments` (มี effective_from/to เผื่ออนาคต แต่ phase 1 ใช้แค่ปัจจุบัน)
- ไม่ลบจริง → `is_active=false`
- `employees` เดโมเก่า (187 แถว) ไม่แตะ (กันหน้าเดโมเกมพัง)

**DDL gotcha**: `position` เป็น reserved keyword ใน `RETURNS TABLE (...)` ของ Postgres → ต้อง quote `"position"`/`"level"` ทั้งใน column list และ ORDER BY ไม่งั้น `42601 syntax error at or near "position"`

**RLS**: ตารางเดิมใช้ helper fn (`is_admin()`, `my_dealer_code()`, `my_role()`, `is_anon_demo()`, `my_emp_id()`) ไม่ใช่แค่ `to authenticated` — ตารางใหม่ต้อง mirror pattern นี้ (ดู `read sale_reps scoped`). RPC อ่านหลักยังผ่าน server service-role (bypass RLS) อยู่แล้ว RLS รอบนี้แค่กัน client อ่านข้ามร้าน

**Supabase Storage (ครั้งแรกของโปรเจค)**: เดิมไม่มีโค้ด storage เลย (grep `storage.from`/`.upload`/`getPublicUrl` = 0) — avatars เดิมเป็น base64 data URL ใน localStorage. Phase นี้สร้าง bucket `employee-photos` (public read, 5MB, image mime) + อัปโหลดผ่าน **server route service-role** (ไม่ใช่ browser client) เพราะ login เป็น sessionStorage ไม่ใช่ Supabase Auth จริง → browser client เป็น anon เขียน Storage ไม่ได้. path คงที่ `{repCode}.{ext}` + upsert + cache-bust `?v=timestamp`

**ของที่สร้าง**:
- DB: ALTER `dealers`(+logo_url,is_active) / `sale_reps`(+position,level,photo_url,line_id,birth_date,start_date,skills[],notes,is_active) ; ตาราง `rep_positions`,`rep_store_assignments` ; RPC `store_list_with_counts()`,`store_roster(p_dealer)` ; bucket `employee-photos`
- API: `/api/employees` (GET stores/roster), `/api/employees/admin` (POST/PATCH gen SR####), `/api/employees/admin/photo` (upload)
- Store: `src/lib/commission/employee-store.ts` (POSITION_LABEL/SHORT, LEVEL_META, isNewEmployee ≤90วัน)
- UI: `store-roster-screen.tsx` (View B การ์ดรูป), `employee-admin-screen.tsx` (CRUD+อัปรูป) + pages `/app/store-roster`,`/app/employee-admin` + launcher cards ใน admin-home
- Phase 2 (ยังไม่ทำ): Org Chart view + Excel bulk import + script `import-employees.mjs`

**Build verify gotcha (Windows PowerShell)**: `pnpm build` ของ Next.js พ่นตัวอักษรกล่อง (box-drawing) ทาง stderr ทำให้ PowerShell โยน `NativeCommandError` + exit 1 ทั้งที่ build สำเร็จ (เห็น "Compiled successfully" + "Finished TypeScript" + static 55/55). ยืนยันจริงด้วย `corepack pnpm build *> $null; "LASTEXITCODE=$LASTEXITCODE"` → ต้องได้ 0

---

## 👥 Employee Master Phase 1.1 — nickname / age / phone2 + import 2 ไฟล์

**เพิ่มฟิลด์**: `nickname`, `phone2` ใน `sale_reps` (อายุไม่เก็บ — คำนวณ `ageFromBirthDate()` จาก `birth_date` ตอนแสดงผล เพราะอายุเปลี่ยนทุกปี เก็บแล้ว outdated)

**DDL gotcha ซ้ำ**: เปลี่ยน RETURNS TABLE ของ RPC (เพิ่มคอลัมน์ nickname/phone2) → ต้อง `drop function ... first` ก่อน recreate (`42P13 cannot change return type`). ต้องแก้ทุกจุดที่ส่งต่อ field: supabase RPC + store type/RawEmployee/mapEmployee + EmployeeInput + API buildRow + ฟอร์ม(toForm/emptyForm/onSave) + การ์ด roster

**xlsx ใน ESM (Windows)**: `XLSX.readFile` ใช้ไม่ได้ (ไม่มีใน ESM build) → ต้อง `XLSX.read(readFileSync(path), { type: "buffer" })` เหมือน import scripts เดิม

**PowerShell อ่าน Thai จาก console ของ node**: ต้อง `[Console]::OutputEncoding = [System.Text.Encoding]::UTF8` ก่อนรัน ไม่งั้น Thai เพี้ยน (header อังกฤษยังอ่านได้ แต่ค่า Thai เป็น เธ...)

**Import ข้อมูลพนักงาน 2 ไฟล์** (`scripts/import-employee-data.mjs`, dry-run/apply):
- แหล่ง A = SE Monitor (`0.Store _ SE Data Monitor...xlsx` sheet `Store65_SE80_HS65_H15`): header อยู่ row index 1, data เริ่ม row 3 (row 2 เป็น sub-header merged). คอลัมน์: Dealer Code(0), SE ชื่อ(30), ชื่อเล่น(31), Tel(32), วันที่เข้างาน serial(41), **Level 2025 ประเมิน(47)** = Competency grade → map `Begin`→B `Standard`→S `Advance`→A, `N/A`/ว่าง→null. เป็น SE ทั้ง sheet → สร้างใหม่ตั้ง `position='se'`
- แหล่ง B = Training Reward (`20261022_SCG Training Reward Points.xlsx` sheet `members`, 510 แถว): First/Last name, Phone number, `Date of Birth (dd-mm-yyyy)`(col7), `ชื่อไลน์ตัวเอง`(col19). **ไม่มี dealer code ที่เชื่อถือได้** → ใช้เติม field เท่านั้น ไม่สร้างใหม่. 1 คนมีหลายแถว = หลายเบอร์ → dedup เบอร์แล้วใส่ phone(เบอร์แรก)/phone2(เบอร์ที่ต่าง)
- **match ด้วยชื่อ** normalize = ตัดคำนำหน้า (นาย/นาง/นางสาว/น.ส./คุณ) + ตัดช่องว่างทั้งหมด + lowercase → SE Monitor match 79/118, Reward match 83/489
- **กฎทับข้อมูล**: เติมเฉพาะช่องว่างใน DB (`queuePatch` ข้ามถ้า field มีค่าแล้ว) ไม่ทับที่ admin กรอกเอง ; ลำดับแหล่ง level/start/nickname/phone←SE Monitor, birth/line←Reward
- **sanity วันเกิด**: Excel/ไฟล์กรอกผิดทำให้ได้ birth_date ปี 2015 (อายุ 11) → `dmyToIso` กรองอายุนอกช่วง 15-70 ปีทิ้ง (คืน null)
- **Excel serial → date**: `new Date(Math.round((n-25569)*86400*1000))` ; เบอร์ที่ xlsx ตัด 0 นำหน้า (9 หลัก) → เติม "0"
- **ผล**: sale_reps 189→223 (สร้างใหม่ 34 SE) ; อัปเดต 95 คน (nickname 71, level 52, start 67, birth 76, line 82, phone 15, phone2 3) ; level dist A16/B9/S43 ตรงไฟล์

**หมายเหตุ map ยอด**: พนักงานสร้างใหม่ 34 คนยังไม่มี netsuite_id/ba_app_id → ยัง map ยอดขายไม่ได้จนกว่าจะเติมรหัสระบบ (เป็นแค่ข้อมูล roster/ทีมงานก่อน)

---

## 👥 Employee Phase 1.2 — StorePicker, อายุงาน, สถานะ Active/Non-active, ย้ายร้าน

**StorePicker (component กลาง)**: `store-picker.tsx` chip ภาค + chip model + ช่องค้นหา ทำงาน AND, นับจำนวนบน chip (`countBy` เรียงมาก→น้อย ข้ามค่าว่าง), ปุ่มล้างตัวกรอง. ใช้ซ้ำทั้ง `store-roster-screen` + `employee-admin-screen` (ลบ picker ซ้ำออกจากทั้งคู่ เหลือ `<StorePicker>`). ทำ client ล้วน region/model มาจาก `fetchStores()` ไม่แตะ DB/API. ข้อมูลจริง: 8 ภาค (ใต้2/ตะวันออก 11, อีสาน2/นครหลวง 9, ตะวันตก 8, เหนือ/อีสาน1 7, ใต้1 3, ไม่มีภาค 3), model HE 49/SCG Home 19

**อายุงาน**: `tenureFromStartDate()` คำนวณ "X ปี Y เดือน" จาก `start_date` (คิดเดือนด้วย getMonth diff + ลบ 1 ถ้ายังไม่ถึงวันที่ของเดือน, <1 เดือน = "น้อยกว่า 1 เดือน", วันอนาคต = null). เหมือนอายุ/อายุ — คำนวณตอนแสดงผล ไม่เก็บ DB

**ลำดับแสดงวันเกิด/อายุ**: ผู้ใช้ขอให้วันเกิดขึ้นก่อน → "เกิด dd/mm/yyyy · อายุ N ปี" + เปลี่ยนเงื่อน render จาก `age !== null` เป็น `emp.birthDate` (แสดงวันเกิดได้แม้คำนวณอายุไม่ได้)

**สถานะ Active/Non-active + ย้ายร้าน (แบบ A — ไม่เก็บประวัติ)**:
- ใช้ `is_active` + `dealer_code` ที่มีอยู่แล้ว (API PATCH รองรับทั้งคู่) ไม่แตะ DB
- ฟอร์ม admin: dropdown "ร้านที่สังกัด (ย้ายร้าน)" เลือกร้านใหม่ → เปลี่ยน dealer_code ; toggle switch Active/Non-active (เห็นชัดกว่า checkbox เดิม) ; เตือน "จะย้ายเมื่อกดบันทึก" ถ้า dealerCode ต่างจากร้านเดิม (`currentDealerOf` อ่านจาก roster)
- onSave: detect `moved` (repCode เดิม + dealerCode เปลี่ยน) → หลังบันทึกปิดฟอร์ม + `fetchStores()` refresh empCount (คนย้ายออกจาก roster ร้านปัจจุบัน)
- รายการ admin: ตัวนับ "ทำงาน X · พักงาน Y" + ปุ่ม toggle แสดงทั้งหมด/เฉพาะทำงาน + ปุ่ม pill พักงาน/ทำงาน (toggle_on/off) + ป้าย Active/Non-active ในแต่ละแถว
- หน้า roster (ฝั่งดู): default **ซ่อน** inactive (`showInactive=false`), ตัวนับ "(N ทำงาน · M พักงาน)", ปุ่มแสดง/ซ่อนพักงาน (โผล่เฉพาะเมื่อ inactiveCount>0), `hasSE`/"ไม่มี SE" คิดจาก activeMembers เท่านั้น

**ประวัติย้ายร้าน (แบบ B)**: ยังไม่ทำ — ยอดขาย map ผ่าน rep_code (ตัวคน) ไม่ผูกร้านในประวัติ การย้ายร้านจึงกระทบแค่ "คนแสดงในร้านไหน" ไม่กระทบยอด. ถ้าต้องการยอดย้อนหลังตามร้าน ณ เวลานั้น ค่อยทำ effective_from/to ใน rep_store_assignments + รื้อ RPC commission

---

## 🏪 จัดการร้านค้า Active/Non-active (Phase 1.3)

**บริบท**: ร้านมีเปิด-ปิด (ยกเลิก/มาใหม่) เหมือนพนักงาน. ใช้ `dealers.is_active` ที่เพิ่มไว้ตั้งแต่แรก ไม่แตะ DB

**ตรวจพบตอนเช็ค Master_Dealer**: `dealers` ใน DB = 68 ร้าน แต่ `Master_Dealer.csv` มีแค่ 65 code จริง (67 บรรทัด - header - 1 บรรทัดที่ col[3] เป็นหัว "รหัสร้านค้า"). มี 3 ร้าน region=null ที่ไม่อยู่ใน CSV (5100761 วัฒนาโฮมเซ็นเตอร์, 5100975 ไถ่เชียงหลังสวน, 5102009 ทรีเค หาดใหญ่) — น่าจะมาจาก import ยอดขาย BA/service-sales สร้าง dealer_code เอง. `store_list_with_counts()` ใช้ left join → **แสดงร้าน 0 คนด้วย** (66 มีคน + 2 ไม่มีคน)

**ของที่สร้าง**:
- API `/api/stores/admin` PATCH { code, isActive } (verifyAdmin + service-role update dealers.is_active)
- store helper `setStoreActive(code, isActive)`
- หน้า `store-admin-screen.tsx` (การ์ดร้าน + toggle switch + filter Model→ภาค→ค้นหา + ตัวนับ ร้านทั้งหมด/เปิด/ปิด + ซ่อน/แสดง inactive) + page `/app/store-admin` + launcher card
- **StorePicker กรอง inactive ออก**: `activeStores = stores.filter(isActive)` ร้านที่ปิดจะไม่โผล่ในหน้าดู/จัดการพนักงาน (จัดการที่หน้า store-admin เท่านั้น) — ต้องเปลี่ยนทั้ง models/regions/filtered/total ให้อิง activeStores

**หมายเหตุ**: toggle switch pattern (w-14 h-7 rounded-full + span เลื่อน left-0.5/left-7) ใช้ซ้ำจากฟอร์มพนักงาน. ร้าน 0 คนยังแสดงในหน้า store-admin (admin ต้องเห็นเพื่อจัดการ)

---

## ✏️ EmployeeEditModal — แก้ไขพนักงานจบในหน้าเดียว (Phase 1.4)

**โจทย์**: หน้า store-roster ดูพนักงานแล้วอยากแก้ได้เลย ไม่ต้องสลับไปหน้า employee-admin

**ข้อควรระวังเรื่องสิทธิ์**: store-roster เข้าได้ทั้ง admin + dealer/sales (เห็นร้านตัวเอง) → ปุ่มแก้ไข/modal ต้องเปิด**เฉพาะ admin** (`session.isAdmin`) ไม่งั้น dealer แก้ข้อมูลพนักงานได้

**ของที่ทำ**:
- แยกฟอร์มเป็น component กลาง `employee-edit-modal.tsx` (modal เต็มจอ sm:center, backdrop blur) self-contained: form state + save + อัปรูป + toggle active + ย้ายร้าน. props: `employee`(null=เพิ่มใหม่), `stores`, `defaultDealer`, `onClose`, `onSaved(moved)`
- `store-roster-screen`: state `editing` (undefined=ปิด/null=เพิ่ม/Employee=แก้), ปุ่ม edit มุมขวาบนการ์ด + ปุ่ม "เพิ่ม" ใน header (เฉพาะ admin), `reloadRoster()` callback, เพิ่ม `pr-9` ให้เนื้อการ์ดไม่ชนปุ่ม edit
- `employee-admin-screen`: **rewrite ทั้งไฟล์** (จาก ~700 → ~320 บรรทัด) ใช้ modal ตัวเดียวกันแทนฟอร์ม inline เดิม — ตามหลัก lessons-learned "ไฟล์ใหญ่ >200 บรรทัดให้ rewrite ทั้งไฟล์แทนแก้ทีละจุด" ป้องกัน JSX เพี้ยน
- การสร้างใหม่ใน modal: บันทึกแล้วไม่ปิด (เก็บ repCode ให้อัปรูปต่อได้) เรียก onSaved(false) ; แก้ไข/ย้ายร้าน: บันทึกแล้วปิด modal + onSaved(moved)

**pattern modal**: `fixed inset-0 z-50` + backdrop `bg-black/40 backdrop-blur-sm` (onClick ปิด) + panel `max-w-md max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl` + sticky header. ย้าย `<style jsx global>.form-in` เข้า modal component

---

## 🏬 หน้ารายละเอียดร้าน + seed Area/RE (Phase 1.5)

**เป้าหมาย**: กดการ์ดร้าน → หน้า detail รวม ข้อมูลร้าน + Area Manager + RE/Coach + พนักงานขาย ; Area/RE ใช้ฟอร์มย่อ(field น้อยกว่า SE)

**Seed Area/RE จาก SE Monitor** (`scripts/seed-area-re.mjs` dry-run/apply):
- คอลัมน์ Area Manager(28) + RE/Coach(29) ต่อแถว SE ในชีต Store65_SE80_HS65_H15
- Area มีชื่อเต็ม+ชื่อเล่นในวงเล็บ "ธรรมนูญ แสงพุ่มพงษ์ (หน่อง)" → `parseName()` แยกชื่อ/เล่น ; Coach มีแค่ชื่อต้น (คมสัน/ปราโมทย์) ไม่มีนามสกุล
- ไม่มีใครอยู่ใน sale_reps → สร้างใหม่ทั้ง 19 คน (11 area_mng + 8 coach) position ตั้งตามคอลัมน์
- ผูก `rep_store_assignments` (role_in_store: area→'manager', coach→'coach') เฉพาะ dealer ที่มีจริงใน dealers → 131 assignment ; upsert `onConflict: rep_code,dealer_code,role_in_store ignoreDuplicates` = idempotent รันซ้ำได้
- ยืนยัน: `store_roster('5100126')` คืน area+coach เป็น is_supervisor=true + SE ปกติ

**ฟอร์มย่อ Area/RE** (EmployeeEditModal): `isSupervisorPos = position in (area_mng,coach)` → ซ่อน level/วันเกิด/วันเข้างาน/skills/ย้ายร้าน (Area/Coach ผูกหลายร้านผ่าน assignment ไม่ใช่ dealer_code เดียว) เหลือ ชื่อ/ชื่อเล่น/ตำแหน่ง/เบอร์1-2/Line/email/รูป/หมายเหตุ/สถานะ

**หน้า store detail** (`store-detail-screen.tsx` + `/app/store/[code]/page.tsx`):
- page เป็น async อ่าน `params: Promise<{code}>` (Next 16) → `const {code} = await params`
- ข้อมูลร้าน (hero) + SupervisorSection ×2 (Area/Coach การ์ดย่อ + ปุ่มโทร + edit) + StaffCard (เต็มแบบ roster) ; admin กด edit/เพิ่ม เปิด EmployeeEditModal จบในหน้าเดียว ; dealer/sales ดูอย่างเดียว
- store-admin: เนื้อการ์ด (ชื่อ/รหัส) ครอบ `<Link href=/app/store/{code}>` + chevron ; toggle switch แยกเป็นปุ่มนอก Link

---

## 📇 Enrich Area/Coach จาก Master_Member.csv (Phase 1.5b)

**โจทย์**: Area/Coach ที่ seed จาก SE Monitor มีแค่ชื่อ (Coach เป็นชื่อต้นล้วน) ไม่มีนามสกุล/เบอร์/email → enrich จาก Master_Member.csv

**ค้นพบใน Master_Member.csv** (192 แถว, header 2 แถว — row0 อังกฤษ row1 ไทย): มีคอลัมน์ Area/Coach ครบในตัว
- Area: col 23 (Area ชื่อ+เล่นในวงเล็บ), 24 (Email Area), 25 (Tel. Area)
- Coach: col 26 (Coach ชื่อ+เล่น), 27 (Email Coach), 28 (Tel.Coach)
- **Coach ในไฟล์นี้มีชื่อเต็ม** (ต่างจาก SE Monitor ที่มีแค่ชื่อต้น) เช่น "พงษ์พัฒน์ แช่มขุนทด (เอ็ม)"

**match strategy** (`scripts/enrich-area-re.mjs`): record ใน DB ชื่ออาจเป็นชื่อต้นล้วน → match ด้วย `position + normFirst(name)` (คำแรก lowercase) ; เก็บตัวที่ชื่อยาวที่สุดใน Master (มีนามสกุล) ; patch: name(ถ้า Master ยาวกว่า=มีนามสกุล), nickname/email/phone(เติมถ้า DB ว่าง)

**ผล**: enrich 14/19 คน (Coach ได้ชื่อเต็ม+นามสกุล+เล่น+เบอร์+email ครบ). **5 คน match ไม่ได้** (area: ณัฐพล เต่าทอง, เศรษฐา ศรีใส, เผ่าพันธ์ เทียบศรไชย, ชวพณ จรุ่มเครือ ; coach: จักรี) — ยืนยันด้วย grep ว่า **ไม่มีใน Master_Member เลย** (0 matches) เป็น Area/Coach ที่อยู่ใน SE Monitor แต่ไม่อยู่ใน Master → ข้อจำกัดข้อมูล ให้ admin กรอกเองผ่านฟอร์ม store detail (คนพวกนี้ดูแลร้านน้อย 1-2 ร้าน)

**บทเรียน**: เมื่อ enrich ชื่อที่มีแค่ชื่อต้น ให้ match ด้วยคำแรก + position ไม่ใช่ชื่อเต็ม ; ก่อนสรุปว่า "match ไม่ได้" ให้ grep ทั้งไฟล์ยืนยันว่าไม่มีจริง ไม่ใช่สะกดต่าง

---

## 🐛 Area/Coach ไปโผล่เป็น "พนักงานในร้าน" หลังแก้ข้อมูล (Phase 1.5c)

**อาการ**: แก้ข้อมูล Area/Coach ผ่านฟอร์มแล้วเขาหลุดจากส่วน "Area Manager"/"RE Coach" ไปโผล่ในส่วน "พนักงานขาย" แทน

**สาเหตุ**: `store_roster` แยก supervisor/member ด้วย 2 branch UNION — branch member = `sale_reps.dealer_code = p_dealer` (is_supervisor=false), branch supervisor = ผูกผ่าน `rep_store_assignments` AND `r.dealer_code is distinct from p_dealer` (is_supervisor=true). **ฟอร์มแก้ข้อมูลส่ง `dealerCode` (ค่าที่ toForm โหลดมา) กลับมาตอน save เสมอ** → Area/Coach ถูกเซ็ต `dealer_code` เท่ากับร้านที่กำลังดู → ตกไป branch member (เพราะ dealer_code ตรง p_dealer เงื่อน `is distinct from` false) → โผล่เป็นพนักงานขาย. เจอ 4 คน (2 area + 2 coach) ที่ถูกเซ็ต dealer_code ผิด

**แก้ 2 ชั้น**:
1. ข้อมูล: `update sale_reps set dealer_code = null where position in ('area_mng','coach') and dealer_code is not null` (Area/Coach ผูกร้านผ่าน assignment เท่านั้น ไม่ควรมี dealer_code เดียว)
2. ต้นเหตุ (กันซ้ำ):
   - API `buildRow`: ถ้า `row.position in (area_mng,coach)` → บังคับ `row.dealer_code = null`
   - modal onSave: `dealerCode: isSupervisorPos ? null : form.dealerCode`

**บทเรียน use-before-declaration**: ย้าย `const isSupervisorPos = ...` ขึ้นไปก่อน `onSave()` ที่ใช้มัน — const ไม่ hoist เหมือน function ถ้า onSave อ้างก่อนประกาศจะ ReferenceError ตอน runtime (build ผ่านแต่จะ error ตอนกดบันทึก)

**หลักการ**: ตำแหน่งที่ผูกร้านแบบ many-to-many (area/coach ผ่าน assignment) ต้องไม่มี single dealer_code — ทุก write path (API + ทุกฟอร์ม) ต้อง enforce null ให้ตรงกัน ไม่งั้น RPC ที่แยกด้วย dealer_code จะจัดกลุ่มผิด

---

## 🧩 รวม 3 หน้า (ทีมงานรายร้าน / จัดการร้านค้า / จัดการพนักงาน) เป็น "ร้านค้าและทีมงาน"

**โครงสร้างใหม่**: `/app/stores` (รายการร้าน + สรุป + ตัวกรอง) -> `/app/store/[code]` (แก้ทุกอย่างของร้านที่เดียว). หน้าเดิมสามหน้า (`store-admin`, `store-roster`, `employee-admin`) เหลือแค่ `redirect("/app/stores")` ; ร้านค้า/พนักงานที่เข้า `/app/stores` ถูกพาไป `/app/store/{ร้านตัวเอง}` (ดูอย่างเดียว) และเปิดร้านอื่นไม่ได้
- สิทธิ์ที่หน้าจอรวมไว้ที่เดียว: `src/lib/commission/permissions.ts` -> `getStoreTeamCaps(session)` (canViewAllStores / canEditEmployee / canToggleStore / canManageSupervisors) ตอนนี้ตัดสินจาก `isAdmin`. **เป็นการซ่อนปุ่มที่หน้าจอเท่านั้น** ฝั่ง API ยังไม่ตรวจสิทธิ์ในโหมดเดโม (verifyAdmin คืน ok เมื่อ `NEXT_PUBLIC_REAL_AUTH != 1`)
- ไฟล์คอมโพเนนต์เดิม `store-roster-screen.tsx`, `employee-admin-screen.tsx`, `store-picker.tsx` ยังอยู่แต่ไม่มีใครเรียกแล้ว — ไม่ลบเพราะงานทั้งหมดยังไม่ได้ commit (ลบแล้วกู้จาก git ไม่ได้) ลบได้หลัง commit

**บทเรียน 1 — ตรวจ DB ห้ามสั่งพร้อมกับการเขียน**: ตอนทดสอบ API ตั้ง Area/Coach ผมวางคำสั่ง PATCH กับ SELECT ตรวจผลไว้ในชุด tool call เดียวกัน มันรันขนานกัน SELECT เลยเห็นช่วงที่ API ลบแล้วแต่ยังไม่ insert ทำให้เข้าใจผิดว่าข้อมูลหาย (และเผลอสั่ง insert กู้คืนซ้ำ). ต้องเรียก API ให้เสร็จก่อน แล้วค่อยตรวจในขั้นตอนถัดไปเสมอ

**บทเรียน 2 — อย่า "ลบก่อนแล้วค่อยเพิ่ม" กับข้อมูลที่ต้องมีเสมอ**: API `/api/stores/admin/supervisor` เดิมลบ assignment ของ role นั้นก่อนแล้วค่อย insert — มีช่วงที่ร้านไม่มี Area/Coach และถ้า insert พังหลังลบ ข้อมูลหาย. แก้เป็น upsert (ignoreDuplicates) คนใหม่ก่อน แล้ว `delete ... neq(rep_code, ใหม่)` ; เรียกซ้ำด้วยคนเดิมต้องไม่เปลี่ยนรหัสแถว (id)

**บทเรียน 3 — ตรวจนับให้ตรงคำพูด**: เคยสรุปว่า "ทุกร้านมี Area/Coach อย่างละ 1 คน" แต่นับแค่ "มีอย่างน้อย 1" จริงๆ ร้าน 5100975 (บ.ไถ่เชียงหลังสวน จก. — ร้านที่ไม่อยู่ใน Master_Dealer) มี Area 2 + Coach 2 (มาจากไฟล์ SE Monitor ที่ระบุต่างกันแต่ละแถว). ต้อง `group by ... having count(*) > 1` เมื่อจะพูดว่า "อย่างละ 1"

**lint vs build**: `pnpm build` ของโปรเจกต์ไม่รัน ESLint -> `react-hooks/set-state-in-effect` (เช่น `setLoading(true)` ต้นเอฟเฟกต์) ไม่เคยถูกจับ. ให้รัน `pnpm exec eslint <ไฟล์>` แยก ; แก้โดยตั้ง loading เริ่มต้น true + ใส่ `key={code}` ที่ page เพื่อ remount เมื่อเปลี่ยนร้าน. ขณะ dev server เปิดอยู่ใช้ `tsc --noEmit` แทน `pnpm build` (ไม่ทับ cache ของ dev)

**Next 16 redirect()**: ใน page ที่เป็น server component `redirect()` ตอบ HTTP 200 + ฝัง `NEXT_REDIRECT` ในเนื้อหา (ไม่มี Location header) ให้เบราว์เซอร์พาไปเอง — ตรวจด้วยการหา `NEXT_REDIRECT` ใน body ไม่ใช่ดูสถานะ 30x

---

## 📷 รูปร้านค้า (dealers.photo_url + bucket store-photos)

**ของที่สร้าง**: migration `store_photos` (คอลัมน์ `dealers.photo_url` แยกจาก `logo_url`, bucket `store-photos` public/5MB/jpeg-png-webp, RPC `store_list_with_counts` คืน `photo_url` เพิ่ม — ต้อง drop/create ใหม่เพราะเปลี่ยน RETURNS TABLE) ; API `POST /api/stores/admin/photo` (multipart dealerCode+file, ตรวจร้านมีอยู่จริง -> 404, mime -> 400, upsert `<รหัสร้าน>.<ext>` แล้วลบนามสกุลอื่นกันไฟล์ตกค้าง, ใส่ `?v=timestamp` กันแคช) ; `uploadStorePhoto()` + `fileToResizedBlob()` (ย่อด้านยาวสุด 1600px JPEG q0.85 ที่เบราว์เซอร์ก่อนส่ง รูปมือถือไม่ติดลิมิต 5MB) ; สิทธิ์ `canEditStore` ใน permissions.ts ; หน้า detail มีส่วน "รูปร้าน" (+เปลี่ยนรูป, กดขยายเต็มจอ) ; การ์ดรายการร้านมีรูปเล็ก `loading="lazy"`

**ข้อมูลรูปจริง** (`commission-app/รูปร้านค้าและพนักงาน/ร้านค้า/<ภาค>/<ชื่อร้าน>.jpg`): 63 ไฟล์ .jpg/.JPG ตั้งชื่อ**เป็นชื่อร้าน ไม่ใช่รหัสร้าน** -> ต้องจับคู่ด้วยชื่อ. รูปมีทั้งแนวตั้ง 38 / แนวนอน 24 / จัตุรัส 1 (ส่วนใหญ่ 1108x1477) และรูปที่เปิดดูเป็น**ป้ายใหญ่ริมถนน** (ไม่ใช่ตัวร้านทั้งหลัง) => ห้ามใช้แบนเนอร์กว้างตัดภาพ ใช้การ์ด `object-contain` สูงไม่เกิน max-h-80 + กดขยาย ; ไฟล์ >5MB มีแค่ 1 (เคยบอกผิดว่า 3)
- ชื่อไฟล์ลงท้าย `จก..jpg` (จุดซ้อน) -> ตัดนามสกุลด้วย `basename(f, extname(f))` ก่อน normalize
- ชื่อไฟล์ vs ชื่อใน DB ต่างกัน: `วัตถุ` vs `วัสดุ`, `บ.`/`บจก.`, ต่อท้าย ` +` -> normalize (ตัดช่องว่าง/จุด/วงเล็บ, วัตถุ->วัสดุ) + Dice bigram similarity ; ยอมรับเมื่อเป๊ะ หรือ >=90% และห่างอันดับสอง >=5% ; ที่เหลือ**ไม่เดา** ให้ผู้ใช้ยืนยันแล้วใส่ใน `MANUAL` (เช่น `บ.อุดมชัยสมุทรสงครามซิเมนต์ จก.` -> 5100119 ซึ่งชื่อใน DB เป็น `บ.อุดมชัยกู๊ดโฮมสมุทรสงคราม จก.`)
- รูปจากกล้องมือถือมี EXIF orientation -> สคริปต์ใช้ `sharp(...).rotate()` ก่อน resize ; เบราว์เซอร์วาดลง canvas ได้ทิศถูกเอง
- `sharp` ติดมากับ next (0.35.x) แต่**ไม่ได้ประกาศใน package.json** ใช้ในสคริปต์ได้ แต่อย่าพึ่งมันใน API route ของแอป

**ข้อจำกัดที่รู้**: การ์ดรายการใช้ไฟล์เดิมขนาด ~0.1-0.4MB เป็นรูปเล็ก (ไม่มี thumbnail แยก ; Supabase image transform เป็นฟีเจอร์เสียเงิน) พึ่ง lazy-load ; รูปพนักงาน (`uploadEmployeePhoto`) ยังไม่ได้ย่อที่เบราว์เซอร์ (ลิมิต 5MB เดิม) ใช้ `fileToResizedBlob` ได้ถ้าต้องการ

---

## 🔐 ตรวจระบบก่อนทำ login จริง — ช่องโหว่ที่พบ (ยังไม่ได้แก้ รอยืนยัน)

**สถานะ**: โหมดเดโมยังเป็นค่าเริ่มต้น (`NEXT_PUBLIC_REAL_AUTH` ไม่มีใน .env ; ค่าบน Vercel ตรวจจากเครื่องนี้ไม่ได้). auth.users 23 (20 anonymous จาก demo bridge, 3 จริง = admin/sales/dealer ที่ approved), profiles 3 แถว, trigger `handle_new_user` สร้าง profile (status default `pending`) เฉพาะผู้สมัครจริง

**ช่องโหว่ที่ยืนยันจากนโยบาย/สิทธิ์ใน DB (ยังไม่ได้ทดสอบโจมตีจริง)**:
1. **ยกสิทธิ์ตัวเองเป็น admin ได้**: `profiles` มี policy "update own profile" (`id = auth.uid()`) + role `authenticated` มีสิทธิ์ UPDATE ทุกคอลัมน์ (role, status, dealer_code, emp_id, approved_*) + **ไม่มี trigger** กันคอลัมน์ -> ผู้ใช้ที่ล็อกอินแล้วแก้ role/status ของตัวเองได้ -> `is_admin()` เป็นจริง และ `verifyAdmin()` ใน API ผ่านด้วย. ต้องแก้ก่อนเปิด REAL_AUTH (revoke UPDATE รายคอลัมน์ เหลือแค่ full_name หรือ trigger กัน)
2. **RPC ข้อมูลเปิดให้ anon เรียกผ่าน public key**: advisor เตือน 41 ฟังก์ชัน SECURITY DEFINER ที่ `anon` execute ได้ (ยืนยันด้วย has_function_privilege: ba_incentive_summary, lhs_commission_summary, service_sales_summary, back_margin_summary ฯลฯ) -> เรียก `/rest/v1/rpc/...` ด้วย p_dealer = null ได้ (= ทุกร้าน) โดยไม่ล็อกอิน
3. **ความผิดพลาดของผมเอง**: `store_roster()` และ `store_list_with_counts()` ผม `grant execute ... to anon, authenticated` ไว้ -> ใครก็ได้ที่มี public key ดึง **เบอร์โทร/อีเมล/วันเกิด/Line ของพนักงานทั้งหมด** ได้ ทั้งที่ API ของแอปใช้ service-role อยู่แล้วจึงไม่จำเป็นต้อง grant. ตารางพนักงาน (`sale_reps`) ก็อยู่หลัง policy ที่มี `is_anon_demo()` (anonymous sign-in เปิดอยู่ ใครก็ขอ session แบบ anonymous ได้) ทั้งที่ผมเพิ่มคอลัมน์ข้อมูลส่วนตัวเข้าไปในตารางนั้น
4. Anonymous sign-ins เปิดอยู่ ; Leaked password protection ปิดอยู่ ; 5 ตารางเปิด RLS แต่ไม่มี policy (ตั้งใจ — ใช้ผ่าน service-role เท่านั้น ไม่ใช่ปัญหา)

**บทเรียน**: ห้าม `grant execute ... to anon/authenticated` ให้ฟังก์ชัน SECURITY DEFINER ที่คืนข้อมูลจริง — เฉพาะฟังก์ชันช่วยของ RLS (`is_admin`, `my_role`, `my_dealer_code`, `my_emp_id`, `is_anon_demo`) เท่านั้นที่ต้อง grant (ดูหัวข้อ "SECURITY DEFINER function ที่ใช้ใน RLS" ด้านบน). RPC ที่ API route เรียกผ่าน service-role ควร revoke จาก `public, anon, authenticated` (ต้อง revoke จาก `public` ด้วย เพราะ default ของ Postgres ให้ PUBLIC execute) ; อย่าอ้างว่า "WARN ยอมรับได้" ใช้กับ RPC ข้อมูลที่ไม่ใช่ helper

**✅ ข้อ 0 แก้แล้ว** (migration `security_hardening_step0`, SQL เก็บที่ `scripts/sql/security-hardening-step0.sql`):
- trigger `protect_profile_privileged_columns` : ผู้ใช้ authenticated/anon ที่ไม่ใช่ admin แก้ role/status/dealer_code/emp_id/approved_* ไม่ได้ (service_role/postgres/admin ยังแก้ได้ ; แก้ full_name/note ของตัวเองได้) + `revoke update on profiles from anon`
- revoke execute ของ RPC ข้อมูล 36 ตัวจาก `public, anon, authenticated` แล้ว grant ให้ `service_role` ; เก็บไว้เฉพาะ `is_admin, is_anon_demo, my_dealer_code, my_emp_id, my_role, my_dealer_access, handle_new_user`
- **พิสูจน์ก่อน-หลัง**: ยกสิทธิ์ตัวเองด้วย session ของ sales ในทรานแซกชันที่ rollback (`do $$ ... raise exception 'TEST_RESULT => ...' $$`) ก่อนแก้ = `NOT BLOCKED rows=1 is_admin=t` หลังแก้ = `BLOCKED permission denied` ; `scripts/check-anon-exposure.mjs` (ใช้ public key ล้วนๆ) ก่อน EXPOSED=10 -> หลัง DENIED=10 EXPOSED=0 ; advisor `anon_security_definer_function_executable` 41 -> 5 (เหลือเฉพาะที่ตั้งใจ)
- ตรวจแอปไม่พัง: ยิง 27 API route ผ่าน dev server ผ่านหมด (ok=true, ได้ข้อมูลจริง เช่น service-sales count=45566) ; ฝั่งเบราว์เซอร์ไม่มีโค้ดเรียก `.rpc(` เลย (grep) จึงถอน anon ได้
- **ยังเปิดอยู่ (ตั้งใจเลื่อนไป cutover)**: policy ของ ~20 ตารางที่ใช้ `is_anon_demo()` ยังให้ session นิรนามอ่านตารางตรงๆ ได้ รวม `sale_reps` (เบอร์/อีเมล/วันเกิด/Line) และตารางค่าคอมมิชชัน — anonymous sign-in เปิดอยู่ใครก็ขอ session ได้ด้วย public key ; โหมดเดโมพึ่งสิ่งนี้ในการ hydrate ข้อมูล (`dataset.ts`) จึงปิดทันทีไม่ได้ ; Leaked password protection ยังปิด (ตั้งใน dashboard)

**บทเรียนการทดสอบ**: (1) สคริปต์ตรวจต้องแยก "ถูกปฏิเสธสิทธิ์" (รหัส 42501) ออกจาก error อื่น — รอบแรกผมป้าย PGRST203 (ชื่อฟังก์ชันกำกวมเพราะ overload) และ 57014 (statement timeout) เป็น DENIED ทั้งที่ฟังก์ชันเรียกได้ ; (2) อย่าสั่งคำสั่งเขียนกับคำสั่งตรวจผลใน tool call ชุดเดียวกัน (รันขนาน) ; (3) `service_sales_summary` แบบทุกร้านเคย statement timeout เป็นบางครั้งตอนเรียกครั้งแรก (พบทั้งก่อนและหลังแก้ ไม่เกี่ยวกับการถอนสิทธิ์) — ควรทำ index/cache ภายหลัง

**ช่องว่างเชิงสถาปัตยกรรมของ login จริง**: API route อ่านขอบเขตร้านจาก query string (`?dealerCode=`) ที่ client ส่งมา แล้วเรียก RPC ด้วย service-role -> แม้ล็อกอินจริงแล้ว ผู้ใช้ก็เปลี่ยน dealerCode ดูร้านอื่นได้. ต้องย้ายการหาขอบเขตไปฝั่งเซิร์ฟเวอร์ (อ่าน session cookie -> profile -> รายการร้านที่อนุญาต) ทุก route ; Area/Coach ดูหลายร้าน -> ใช้ `profiles.emp_id` (rep_code) -> `rep_store_assignments`

---

## 🔑 Microsoft (Azure) login รอบ 1 — โครงที่วางไว้ (ยังไม่เปิดใช้จนกว่าตั้ง Azure provider)

- `profiles.emp_id` มี FK ไป `employees(emp_code)` (ตารางเดิม) ใส่ rep_code ของ `sale_reps` ไม่ได้ -> เพิ่มคอลัมน์ `profiles.rep_code` (ไม่มี FK) และใส่ใน trigger `protect_profile_privileged_columns` ด้วย
- คำเชิญ: ตาราง `user_invites` (RLS เปิด ไม่มี policy = service_role เท่านั้น) ; `handle_new_user` ใช้คำเชิญ **เฉพาะ provider = azure** กัน email/password สมัครด้วยอีเมลคนอื่นแล้วแย่งสิทธิ์ (SQL: `scripts/sql/auth-msft-invites.sql`)
- flow: ปุ่ม Microsoft -> `/auth/callback?redirect_to=/auth/bridge` -> `/auth/bridge` เรียก `/api/me` -> `doLogin` (admin หรือ area) ; role ใหม่ `"area"` ใน session (เก็บ `areaStores`)
- `getAuthContext()` (`src/lib/supabase/auth-context.ts`): มี session จริง -> บังคับขอบเขตร้านฝั่ง server ; ไม่มี (เดโม) -> พฤติกรรมเดิม ใช้แล้วที่ `GET /api/employees`
- `/auth/callback` เดิมต่อ `redirect_to` ตรง ๆ (open redirect `//evil.com`) -> ตรวจให้เป็น path ภายในเท่านั้น และถ้า exchange code ล้มเหลวให้ไป `/auth/error`
- `server-only` ไม่ได้ติดตั้งในโปรเจค อย่า import
- ยังไม่ได้ทดสอบ OAuth จริง (รอ Tenant/Client ID) ; ตรวจแล้วเฉพาะ tsc, `/api/me` ไม่ login = 401, callback กัน `//evil.com`

---

## 🏪 ร้านค้าสมัครเอง + admin อนุมัติ (email/password, 1 บัญชีต่อร้าน)

- flow: `/auth/signup` (`supabase.auth.signUp` + user_metadata: full_name/phone/requested_dealer_code) -> ยืนยันอีเมล -> `/auth/callback` -> `/auth/bridge` -> (pending) `/auth/pending` ; admin อนุมัติที่ `/app/admin-users` (`/api/admin/users` GET/POST)
- trigger `handle_new_user` เก็บคำขอไว้ใน `profiles.requested_dealer_code` / `phone` (ไม่ตั้ง role/dealer_code จนกว่า admin อนุมัติ) ; ตรวจว่ารหัสร้านมีจริง ; ทดสอบด้วย DO block ที่ insert ลง auth.users แล้ว `raise exception` เพื่อ rollback (ได้ status=pending, req_dealer ตรง)
- 1 บัญชีต่อร้าน: partial unique index `profiles_one_dealer_account_per_store` + API ตรวจก่อน (409) ; ต้อง "ระงับ" บัญชีเดิมก่อน
- `/api/admin/users` ใช้ `getAuthContext()` ต้องเป็น admin **session จริงเสมอ** (ไม่ผูก flag REAL_AUTH) -> admin ที่เข้าแบบเดโมใช้หน้านี้ไม่ได้ (จะได้ 401 พร้อมข้อความอธิบาย) ต้อง login ด้วย Microsoft หรือ `/auth/email`
- ESLint `set-state-in-effect`: อย่าเรียกฟังก์ชัน async ที่ setState จาก useEffect ผ่าน useCallback ; เขียน `fetch().then()` ใน effect ตรง ๆ + ตัวนับ `reload` สำหรับรีเฟรช, และ setLoading(true) ใน event handler แทน
- ต้องเปิด "Confirm email" ใน Supabase Auth (Providers > Email) เองใน dashboard ; SMTP เริ่มต้นของ Supabase จำกัดจำนวนอีเมลต่อชั่วโมง ควรตั้ง custom SMTP ก่อนเปิดจริง (ยังไม่ได้ตรวจค่าที่ตั้งไว้)

---

## 🔐 แจกบัญชีร้าน + เปลี่ยนรหัสผ่าน (must_change_password)

- admin สร้างบัญชีที่ `/app/admin-users` (`POST /api/admin/users {action:'create'}`): `auth.admin.createUser(email_confirm:true)` + อัปเดต profile เป็น dealer/approved/`must_change_password=true` ; ถ้าอัปเดต profile ล้มเหลวต้อง `deleteUser` ย้อนกลับ ไม่ให้เหลือ auth user ค้าง ; ไม่ระบุอีเมล -> `<รหัสร้าน>@retail-comm.local` (รีเซ็ตทางอีเมลไม่ได้ ต้องให้ admin รีเซ็ต)
- รหัสชั่วคราวสุ่มด้วย `crypto.randomInt` (`src/lib/supabase/temp-password.ts`) แสดงให้ admin ครั้งเดียว ไม่ log ไม่เก็บ
- เปลี่ยนรหัสผ่านผ่าน `POST /api/account/password` (service_role `updateUserById` แล้วเคลียร์ flag) ไม่ใช้ `auth.updateUser` ฝั่ง client เพราะผู้ใช้เคลียร์ flag เองไม่ได้ (trigger ป้องกันคอลัมน์ ตอบ 42501) ; ทดสอบแล้ว: login รหัสชั่วคราวได้, เคลียร์ flag เองถูกบล็อก, เปลี่ยนรหัสแล้วรหัสเก่าใช้ไม่ได้
- การบังคับเปลี่ยนรหัสเป็นระดับหน้าจอ (sessionStorage `mustChangePw` + `AppGuard` redirect) ; API อื่นยังไม่ปฏิเสธจนกว่าจะเปลี่ยน (`/api/me` ส่ง `mustChangePassword` ไว้ให้บังคับฝั่ง server ภายหลัง)
- `doLogout()` เดิมล้างแค่ sessionStorage ไม่ได้ออกจาก Supabase session จริง -> cookie ผู้ใช้เก่ายังอยู่ ทำให้ API ที่ใช้ `getAuthContext()` scope ตามคนเดิมหลังสลับบัญชีเดโม ; แก้ให้ `doLogout` signOut เฉพาะ session ที่ไม่ใช่ anonymous
- ESLint `set-state-in-effect` ที่ `home-hub-screen.tsx:207` เป็นของเดิม ไม่เกี่ยวกับงานนี้

---

## 🔁 คำขอรีเซ็ตรหัสผ่านจากร้านค้า (ไม่ต้อง SMTP)

- ร้านส่งที่ `/auth/forgot` -> `POST /api/public/reset-request` (ไม่ต้อง login) -> ตาราง `password_reset_requests` (RLS เปิดไม่มี policy, เข้าถึงผ่าน service_role) -> admin ดูและกด "รีเซ็ตรหัสผ่าน"/"ปิดคำขอ" ใน `/app/admin-users` (`/api/admin/reset-requests`)
- API สาธารณะตอบ `ok:true` เหมือนกันทั้งกรณีร้านไม่มีจริง/ซ้ำ (ไม่เปิดเผยว่าร้านมีบัญชีไหม) ; unique index ร้านละ 1 คำขอที่ค้าง (23505 ถือว่าสำเร็จ) ; ตัดความยาวชื่อ/เบอร์/หมายเหตุ
- ทดสอบ: ส่งซ้ำแล้วเหลือ 1 แถว, ร้านไม่มีจริงไม่สร้างแถว, ชื่อว่างได้ 400 ; ลบแถวทดสอบแล้ว ; ส่วน admin ต้องใช้ session จริงจึงยังไม่ได้ทดสอบผ่านหน้าจอ (ไม่ login ได้ 401)
- PowerShell: ส่ง body ภาษาไทยด้วย `Invoke-WebRequest` ให้แปลงเป็น bytes UTF-8 (`[Text.Encoding]::UTF8.GetBytes`) ; ฟังก์ชันชื่อ `Post` ใน script ยาว ๆ ทำให้ output หาย ใช้ชื่ออื่น เช่น `Send`

---

## 🖼️ รูปพนักงาน SE จาก PowerPoint (รายชื่อ SE_...pptx) — จับคู่ตามตำแหน่งผิดได้ ต้องให้คนตรวจ

- pptx = zip: รูปอยู่ `ppt/media/`, ตำแหน่งใน `ppt/slides/slideN.xml` (`<p:pic>` + `a:off/a:ext`, `r:embed` -> `_rels`) ; ข้อความกล่องร้านมีชื่อ/ชื่อเล่น/วันเข้างาน/Tel/Email แต่ **รูปไม่ได้ผูกกับชื่อ** ต้องเดาจากตำแหน่ง (คอลัมน์เดียวกัน เรียงบนลงล่าง)
- รูปถูกครอปบนสไลด์ด้วย `<a:srcRect l t r b>` (หน่วย 1/1000 %) — ต้อง extract ตามนี้ ไม่งั้นได้รูปเต็มตัว+ชื่อใต้รูป
- **จับคู่ตามตำแหน่งผิด 8 คน** (สไลด์ที่กล่องร้านซ้อนกัน/รูปวางข้ามคอลัมน์) แม้หลายรายได้ "ความมั่นใจสูง" -> ต้องสร้างภาพรวมพร้อมชื่อ (`--sheet`) ให้ผู้ใช้ตรวจด้วยตาก่อน apply เสมอ ; ผลการตรวจเก็บเป็น `OVERRIDE`/`EXCLUDE` ในสคริปต์ให้รันซ้ำได้
- สคริปต์: `scripts/import-se-photos-pptx.mjs` (dry-run เป็นค่าเริ่มต้น, ไม่เขียนทับรูปเดิมเว้นแต่ `--overwrite`, `--include-review` เมื่อผู้ใช้ยืนยันภาพรวมแล้ว) ; อัปโหลด 61 คน -> bucket `employee-photos/<rep_code>.jpg` (≤800px)
- PowerShell: ห้ามส่งสตรีม progress ของ `Expand-Archive` ปน stdout (ตั้ง `$ProgressPreference='SilentlyContinue'`) ; อ่านผลจากไฟล์ log แทน console เมื่อ output ยาว/มีภาษาไทย

---

## 🔄 BA ยอดขายงานบริการ: ต้นทางคือ Google Sheet → sync ด้วย job_id (ไม่ลบทั้งตาราง)

- ไฟล์ `Pending B2C Offline.xlsx` มาจาก Google Sheet (ผู้ใช้ยืนยัน) ; ลิงก์ export CSV เก็บใน `.env` = `BA_GSHEET_CSV_URL` ; สคริปต์ `scripts/sync-ba-service-sales-gsheet.mjs` (dry-run ค่าเริ่มต้น)
- ต้นทางแก้ย้อนหลังได้ (งานหายจาก win, ย้ายเดือน, ยอดเปลี่ยน) -> ต้อง sync เพิ่ม/แก้/ลบ ด้วย `job_id` (มี unique index `uq_ba_service_sales_jobid`) ; upsert ก่อนแล้วค่อยลบ ; กันพังถ้ายอด/จำนวนลด >30% (exit 2)
- Google Sheet CSV มีค่า error ของสูตร (`#N/A`) -> ต้องแปลงเป็น null ไม่งั้นทับค่าว่างในฐานข้อมูล (เจอใน region 8 งาน)
- วันที่ใน Sheet เป็น "YYYY-MM-DD HH:MM:SS" ใช้ส่วนวันที่ตรง ๆ จะตรงกับ period ที่นำเข้าจาก xlsx เดิม (ตรวจแล้วเดือน ธ.ค.25–ส.ค.26 ตรงกันทุกเดือน)
- web_fetch: export CSV ของ Google Sheet redirect ไป `*.googleusercontent.com` (ต้องอนุมัติ origin แยก) ; ใน node ใช้ `fetch(..., {redirect:"follow"})` ได้ตรง
- Sheet ตอนนี้แชร์แบบ "ทุกคนที่มีลิงก์" ทั้งที่มีชื่อลูกค้า -> แจ้งผู้ใช้ให้จำกัดสิทธิ์ แล้วเปลี่ยนไปอ่านด้วย Google service account
- ผล sync ครั้งแรก (2026-11-08): เพิ่ม 86 (พ.ย.) แก้ 4 ลบ 3 -> 7,119 งาน ยอด 202,590,627.69 ; รันซ้ำได้ 0/0/0 (idempotent)

---

## 😊 Cust Sat จาก Google Sheet: 2 แบบสอบถาม อย่ารวมคะแนนกัน + ช่วงเวลาที่ Sheet เป็นเจ้าของ

- Sheet "งานบริการ" (`CUSTSAT_GSHEET_SERVICE_CSV_URL`) = แบบสอบถามรุ่นต่อจาก sheet DATA ใช้ **ทั้ง Housing Expert และ SCG Home** (ผู้ใช้คิดว่าเป็น HE อย่างเดียว — ตรวจด้วย model ของร้านใน DB ก่อนเชื่อ) ; เป็นต้นทางตั้งแต่ **1 ต.ค. 2026** เท่านั้น ข้อมูล ม.ค.–ก.ย. มาจาก xlsx sheet DATA ห้ามลบ (sync ลบเฉพาะ eval_date >= CUTOFF)
- ไม่มีรหัสคำตอบ -> `cust_sat_lines.source_key` = "<วันที่>T<เวลา>|<สาขา>" ; ตรวจลำดับคอลัมน์ด้วยการเทียบคะแนนกับข้อมูลเดิมที่ซ้อนกัน (297/297 ตรง) ก่อน apply
- upsert `onConflict` ใช้ **partial unique index ไม่ได้** -> ใช้ unique index เต็ม (NULL ซ้ำได้อยู่แล้ว)
- Sheet "สินค้าและร้าน SCG Home" (`CUSTSAT_GSHEET_SCGHOME_CSV_URL`) เป็นแบบสอบถามคนละชุด -> ตาราง `scghome_sat_lines` แยก (คีย์ `Case_no`, RLS ไม่มี policy) แสดงเป็นส่วนแยกในหน้าความพึงพอใจ (`/api/scghome-sat`, `ScghomeSatSection`) ไม่รวมกับคะแนนงานบริการ ; ไม่เก็บชื่อ/เบอร์ลูกค้าและชื่อพนักงาน
- ชื่อสาขาใน Sheet อาจเป็นชื่อนิติบุคคล เช่น "บุญทวีโฮมเซ็นเตอร์" = 5102653 เอสซีจีโฮม บุญถาวร (จันทบุรี) -> หาใน Master_Dealer.csv แล้วใส่ OVERRIDE พร้อมเหตุผล
- PowerShell: ผล node ที่มีภาษาไทยให้ `| Out-File -Encoding utf8` (redirect `>` ทำ mojibake) ; อย่ารัน SQL ตรวจผลขนานกับคำสั่ง apply (อ่านได้ค่ากลางทาง)

---

## 📐 แบบรับเข้า (CRM Opportunity → design_intake_lines)

- ต้นทาง `crm_trn_opportunity.xlsx` (74k แถว ทุก BU ตั้งแต่ 2023) ; คีย์ `id` (OP…) ; เก็บเฉพาะ BU `Housing Expert (GT)` + `SCG Home Retail (JV)` ตั้งแต่ 2025 (ไว้เทียบปีก่อน) ; สคริปต์ `scripts/sync-design-intake.mjs` (dry-run ค่าเริ่มต้น)
- **เดือนใช้ `crm_created_date`** (ตรงกับ Power BI) — `start_date` ส่วนใหญ่ว่าง/1899/ปี พ.ศ. 2567 ห้ามใช้
- ภาพ Power BI ที่ผู้ใช้ส่งถูกกรองกลุ่มสินค้า (scg Metal Roof) เหลือ 25 แบบ ทั้งที่จริงมี ~1,300/เดือน — ตรวจ export กับไฟล์ดิบเสมอก่อนเชื่อตัวเลขในภาพ ; ตัวกรองระดับหน้า/visual ไม่ติดมากับ export
- ประเภท: Material = service_category/sub มี "ถอดแบบประมาณการ"/"ออกแบบประมาณการ" ; Solution = งานบริการอื่นที่มี sub ; ไม่มี service = ไม่นับ (`design_type` null)
- ร้าน: `created_by_group_name` จับคู่ด้วยชื่อทุกคอลัมน์ใน Master_Dealer + OVERRIDE 9 ชื่อ (ชื่อ+จังหวัดตรงร้านเดียว) -> 98.4% ; ที่เหลือคือร้านที่ไม่อยู่ในแอป (กิจเจริญโฮม อุบลฯ, บุญถาวร เมืองขอนแก่น)
- พนักงาน: `crm_created_name` = username/อีเมล -> sale_reps.email (เต็มหรือส่วนหน้า @) map ได้ 76%
- อ่าน xlsx 15MB ใช้เวลาหลายวินาที ; รายงาน dry-run ต้องเขียนผ่าน `[Console]::OutputEncoding=UTF8` + `Out-File -Encoding utf8` ไม่งั้นชื่อร้านไทยเพี้ยน

---

## 🛒 Product Sales (DI / Odoo) — ไฟล์ใหญ่และไฟล์ที่คอลัมน์เลื่อน

**DI (`hpb_salesout_details.csv`)**:
- คั่นด้วย `;` (ไม่ใช่ `,`) และภาษาไทยเป็น `windows-874` → ถ้าอ่านเป็น UTF-8 จะได้ mojibake ใช้ `new TextDecoder("windows-874")`
- ไม่มีคอลัมน์ `GBU` ตามที่ผู้ใช้บอก → ใช้ `MISL5_name` แทน (ตรวจ header ก่อนเสมอ อย่าเชื่อชื่อคอลัมน์จากคำบอกเล่า)
- ~83k แถวมีคอลัมน์ขาด (field น้อยกว่า header) ทำให้ค่าเลื่อน → ถ้า field สุดท้ายเป็น timestamp ให้ถือว่า 2 ช่องท้ายคือ created/modified และเชื่อเฉพาะ index `< length-2`; ช่องที่เชื่อไม่ได้ให้เป็น "ไม่ระบุ"

**Odoo (`odoo_hpb_vendor_sales_detail.xlsx`)**:
- SheetJS โหลดไม่ได้ (sheet XML แตกแล้ว ~808 MB เกิน string limit ของ V8) → เขียน streaming reader เอง `scripts/lib/xlsx-stream.mjs` (อ่าน zip central directory + `zlib.createInflateRaw` แล้ว parse `<row>` ทีละชิ้น) อ่านจบ ~13 วินาที ไม่ต้องเพิ่ม dependency
- รหัสร้านใน Odoo บางตัวไม่ตรงกับรหัสในแอป (สาขา/รหัสภายใน เช่น 8030, 8210) → ต้องมี OVERRIDE map ที่ผู้ใช้ยืนยัน ห้ามเดา map เอง

**Storage**: เก็บแบบ aggregate (เดือน × ร้าน × กลุ่ม × พนักงาน) แทนรายบรรทัด (1.35M แถว) เพราะ DB ใหญ่ 235 MB แล้ว

### Product Sales: จับคู่พนักงานขายในไฟล์ -> sale_reps (ให้พนักงานเห็นเฉพาะยอดตัวเอง)
- DI `SaleCode` เป็นรหัสล็อกอิน POS ของร้าน (เช่น "31kung") **ไม่ใช่** `sale_reps.di_id` และไม่มีคอลัมน์ไหนใน DI ตรงกับ di_id → ต้องจับคู่ด้วยชื่อ
- ชื่อใน DI รก (ชื่อเล่น, เบอร์โทร, "-ชื่อ" = รายการคืน) → normalize: ตัดคำนำหน้า/เบอร์/วงเล็บ แล้วลอง ชื่อเต็ม → ชื่อต้น → ชื่อเล่น **ภายในร้านเดียวกันเท่านั้น**; key ที่ชนหลายคนในร้าน = ไม่ใช้
- ❌ จับคู่ด้วยชื่อต้นอย่างเดียวพลาด: "วิจิตรา ฐิติพลธำรง" ถูกจับเป็น "วิจิตรา ไตรพิมพ์" → ✅ ถ้าชื่อในไฟล์มีนามสกุล (token ≥5 ตัว) ที่ไม่ตรงนามสกุลในระบบ (เทียบ 2 ตัวอักษรแรก เผื่อสะกดต่าง) ให้ปฏิเสธ
- ตรวจหลัง sync: query rep_code ที่มีหลาย salesperson string เพื่อหาคู่ที่น่าสงสัย
- ร้าน HE บางร้าน (5100119, 5100163, 5100967, 5100968, 5100974) มีทั้ง Odoo (ถึง ~มี.ค. 2026) และ DI → เป็นการย้ายระบบ POS ไม่ใช่ยอดซ้ำ รวมกันได้

### Service Sales detail (LHS/Rudy + BA): ผูกพนักงาน + RPC ใหม่
- BA (`ba_service_sales_lines`) **ไม่มีคอลัมน์พนักงานร้าน** (Google Sheet มีแค่ `assignee_sales_team` = ทีมขาย Q-Chang ส่วนกลาง) → ผูกผ่าน `job_code` กับ `ba_incentive_lines` (rep_code + sale_rep_name) ได้ 93.6% ของยอด
- LHS/Rudy `sales_name` (ผู้สร้างโครงการ) ตรงชื่อเต็มกับ sale_reps ในร้านเดียวกันได้ ~51% ของยอด (ที่เหลือเช่น "housing", "sfg-solution" = บัญชีกลาง)
- ฟังก์ชัน `refresh_service_sales_reps()` ต้องเรียกหลัง import/sync ทุกครั้ง (import-service-sales ล้างทั้งตาราง → rep_code หาย) — ใส่ไว้ใน import-service-sales, import-ba-service-sales, sync-ba-service-sales-gsheet, backfill-rep-code แล้ว
- ❌ ฟังก์ชัน `STABLE` ใช้ temp table (create/insert) ไม่ได้ ("INSERT is not allowed in a non-volatile function") → ✅ เขียนเป็น `language sql` + CTE หลายชั้นแทน
- เปลี่ยน signature RPC (เพิ่ม param) ต้อง `drop function` ของเดิมก่อน ไม่งั้นเกิด overload; ตั้ง default ให้ param ใหม่ทุกตัว → โค้ด production เดิมที่เรียกด้วยชื่อ param เดิมยังทำงานได้ (DB ใช้ร่วมกับ production)
- `/api/service-sales` เดิมไม่มีการเช็คสิทธิ์เลย (ร้านที่ล็อกอินจริงส่ง dealerCode ว่าง = เห็นทุกร้าน) → เพิ่ม getAuthContext: sales บังคับ repCode ตัวเอง, ร้านต้องส่ง dealerCode ของตัวเอง

### Sync อัตโนมัติ (Task Scheduler) — `scripts/sync-runner.mjs`
- กลุ่ม `gsheet` (ทุก 1 ชม. 08:00–19:00) และ `sharepoint` (09:30/12:00/16:00, รันเฉพาะไฟล์ที่ mtime+size เปลี่ยน) ; ลงทะเบียนด้วย `scripts/register-sync-tasks.ps1` ; เรียกผ่าน `run-sync-hidden.vbs` (ไม่มีหน้าต่างเด้ง)
- ❌ เดาผิดว่าไฟล์ SharePoint อัปเดตวันละครั้ง → ✅ จริงๆ ต้นทางเขียนทับหลายรอบต่อวัน (10 พ.ย.: CRM 10:18, LHS 13:28, DI 14:01, Odoo 14:08) — ดูจาก mtime ก่อนสรุปตารางเวลา
- ❌ อ่านไฟล์ระหว่าง OneDrive กำลังดาวน์โหลด = ได้ไฟล์ไม่ครบ → ✅ ไฟล์ที่ mtime < 3 นาที ให้ข้ามไปรอบหน้า (เจอจริงกับ Odoo ในรอบทดสอบ)
- ❌ `import-service-sales.mjs` (LHS) เดิมล้างตารางแล้ว insert ใหม่ — ถ้ารันอัตโนมัติแล้วพังกลางทาง ข้อมูลหาย + rep_code หาย → ✅ เปลี่ยนเป็น diff ด้วย "ลายเซ็นทั้งแถว + จำนวนครั้ง" (project_number ซ้ำได้) + guard ลดเกิน 30%
- สคริปต์ลูก exit 2 = guard (ข้อมูลลดผิดปกติ) → runner บันทึก `guard` ไม่อัปเดต state รอบหน้าจะลองใหม่ ; log ที่ `logs/sync-YYYY-MM-DD.log` (gitignored, เก็บ 30 วัน) + ตาราง `sync_runs`
- VBScript อ่านไฟล์เป็น ANSI → อย่าใส่ภาษาไทยในไฟล์ .vbs

### ศูนย์ข้อมูล + อัปโหลด BA Commission ผ่านเว็บ
- หน้า `/app/database` เดิมเป็นเดโม localStorage (ไม่ได้ต่อ Supabase) — อย่าสับสน ; หน้าจริงคือ `/app/data-center` (admin session จริงเท่านั้น, API 401 ในโหมดเดโม)
- สคริปต์ import เดิมพึ่ง `commission-app/Master_*.csv` ที่อยู่แค่ในเครื่อง (gitignored) → บน Vercel ไม่มีไฟล์ → ย้ายเป็นตาราง `master_aliases` (seed ด้วย `scripts/seed-master-aliases.mjs`, ชนกันใช้ค่าหลังสุดให้ตรงกับ Map.set เดิม) ; win_date ใช้ `ba_service_sales_lines` แทนไฟล์ Pending
- แทนที่ทั้งเดือนต้องทำใน transaction เดียว → RPC `replace_ba_incentive_period` (delete + insert จาก jsonb_populate_recordset) ; supabase-js ทำ transaction เองไม่ได้
- ตัวอ่านไฟล์ (`src/lib/server/ba-commission-parse.ts`) ไม่ import อะไรจาก DB/alias `@/` → ทดสอบตรงด้วย `node` (Node 24 strip types) เทียบกับข้อมูลจริงได้: ก.ย. 510/510 ตรง ร้าน/CR/rep, ไฟล์รวม มิ.ย. 877 แถวยอดตรง
- สคริปต์เดิมอ่านวันที่ string รูปแบบ `YYYY-MM-DD` ไม่ได้ (เก็บเป็น null 17 แถวใน ก.ย.) — ตัวอ่านใหม่รองรับ serial / d/m/yyyy / ISO
- Vercel จำกัด body ~4.5 MB → ตรวจขนาดรวมทั้งฝั่ง client และ server (4 MB)

### หน้าหลัก: ช่วงเวลาเดียวทั้งหน้า + ความสดของข้อมูล
- แหล่งข้อมูลมาไม่พร้อมกัน (ยอดขายรายวัน vs ไฟล์ผลประโยชน์ช้า 1–2 เดือน) → ถ้าเลือกเดือนที่ไฟล์ยังไม่มา อย่าแสดง ฿0 (ร้านจะเข้าใจว่าไม่ได้เงิน) → แยก 3 สถานะ: มียอด / ⏳ รอข้อมูล (เดือนที่เลือก > เดือนล่าสุดของแหล่งนั้นทุกร้าน) / ฿0 (ไฟล์มาแล้วแต่ร้านไม่มียอด) — ตัดสินด้วย `data_freshness().monthly`
- ❌ ต้นทาง DI มีรายการลงวันที่ล่วงหน้า (13 พ.ย. ทั้งที่วันนี้ 10 พ.ย.) ทำให้ "ข้อมูลถึง" ผิด → ✅ RPC `data_freshness` นับเฉพาะวันที่ ≤ วันนี้ (Asia/Bangkok)
- `sync_runs` เป็นตาราง admin → เปิดเฉพาะ "วันที่" ผ่าน RPC/`/api/data-freshness` ให้ทุกบทบาท (ไม่มีข้อมูลธุรกิจ)
- ข้อความ "อัปเดตทุกเช้า" ในหน้ารายงานผิดแล้ว (sync หลายรอบ/วัน) → ใช้ `freshText()` จาก freshness แทน ; เกิน 26 ชม. = สีเหลือง

### LHS Channel Discount -> sync รายวันจาก SharePoint
- ไฟล์ = `win_contract_all.xlsx` ตัวเดียวกับยอดขาย LHS/Rudy ; ทุกรายการคือ PO ที่ปิดแล้ว = ส่วนลดที่ร้านได้รับจริง (ไม่ใช่ประมาณการ) ; นับ success + waiting approval
- ❌ เดิม period = project_close_date อย่างเดียว → 67 รายการ (฿1.31M) ไม่มีวันปิด ไม่ถูกนับในยอดของร้านเลย → ✅ ไม่มีวันปิดให้ใช้เดือนของ order_created_date (ผู้ใช้ยืนยัน)
- สคริปต์เปลี่ยนจากล้างตารางเป็น diff (ลายเซ็นทั้งแถว + จำนวนครั้ง) + guard 30% ; เพิ่มเป็น job `lhs-discount` ใน sync-runner (กลุ่ม sharepoint ไฟล์เดียวกับ lhs) ; ศูนย์ข้อมูล/ความสดข้อมูลแสดงเป็นแหล่งรายวัน

### Supabase: อ่านตารางใหญ่ด้วย offset ทำให้ statement timeout
- ❌ `sync-product-sales` อ่าน `product_sales_lines` ด้วย `.eq("source").order("id").range(offset)` → ตาราง ~200k แถว offset ลึก ๆ = `canceling statement due to statement timeout` (รอบ 09:30 ของ Odoo ล้ม)
- ✅ ใช้ keyset `.gt("id", lastId).order("id").limit(1000)` + index `(source, id)` — Odoo อ่านจบใน 18s
- ตารางที่โตเรื่อย ๆ ให้ใช้ keyset เสมอ ไม่ใช่ range/offset

### Production: data_freshness timeout หลัง deploy
- ❌ ใน RPC ใช้ `from table, t where col <= t.today` (cross join CTE วันที่) → planner ไม่ใช้ index, ทั้งฟังก์ชัน 2.5s → PostgREST (service role) statement timeout บน production ทั้งที่ local ผ่าน
- ✅ ใช้นิพจน์ตรง `(now() at time zone 'Asia/Bangkok')::date` + index บนคอลัมน์วันที่/period ของทุกตาราง → 0.18s
- หลัง deploy ให้ยิง API ใหม่บน production จริงเสมอ (curl ดู status + body) ไม่ใช่แค่หน้าเว็บ 200

### นำเข้าไฟล์ BA รายเดือนจากโฟลเดอร์ (BA Incentive I-*.xlsx / BA Profit Share P-*.xlsx)
- ใช้ `node scripts/import-ba-monthly.mjs --kind incentive|profit --dir "<โฟลเดอร์>" [--apply]` — เดาเดือนจากชื่อไฟล์, แทนที่ทั้งเดือนผ่าน RPC (`replace_ba_incentive_period` / `replace_ba_profit_share_period`), บันทึก data_uploads, incentive แล้ว refresh_service_sales_reps อัตโนมัติ
- Profit Share: `sale_rep_name` = assignee_sales_team จาก Google Sheet BA (ไม่ใช่พนักงานร้าน) ; `product_brand` <- คอลัมน์ `service_brand` ในไฟล์รายร้าน
- ร้าน GT/Qkiosk หลายร้านยังไม่อยู่ใน master_aliases → ยอดเข้า "ไม่ระบุร้าน" (เหมือนเดือนก่อน ๆ)
- ⚠ query ตรวจผลที่ยิงพร้อมกัน (parallel) กับการเขียนอาจเห็น snapshot เก่า → ตรวจซ้ำหลังเขียนเสร็จเสมอ

### แบบรับเข้า: ตัวกรอง service_solution ตาม Power BI
- ทีมเจ้าของข้อมูลกรองด้วยรายการ `service_solution` ชุดเดียว (null + 26 ค่า งานหลังคา/ถอดแบบ) → ใส่เป็น `SERVICE_SOLUTION_KEEP` ใน sync-design-intake ; นอกรายการ (Roof Renovation, โซลาร์, AAQ/AAF ...) = design_type null (ไม่นับ)
- null service_solution = ไม่มีงานบริการ → Power BI ไม่จัดเป็น Material/Solution จึงไม่นับเหมือนเดิม
- ยืนยันด้วยไฟล์ export Power BI ร้าน 5100895 ต.ค. 69: 64 แบบ (M30/S34) ตรงทุก Opp_id/ประเภท/วันที่ ; ก่อนแก้แอปเกิน 1 (ระบบหลังคาโซลาร์ - OB)
- วิธีเทียบที่ได้ผล: ขอไฟล์ export ระดับ Opp_id จากรายงานต้นทาง 1 ร้าน 1 เดือน แล้วเทียบรายการต่อรายการ (ไม่ใช่แค่ยอดรวม)
- (อัปเดต) เทียบ Power BI HE ทุกร้าน ต.ค. 69 (1,006 แบบ) พบว่า `service_solution` ว่าง ถูกนับเป็น **แบบ Material** (Service categor-II = "บริการงานออกแบบประมาณการ (Estimate Service)", service_solution แสดง "ไม่ระบุ") → แก้ให้ null = material ; หลังแก้ตรง 1,006/1,006 ราย Opp_id, 46/47 ร้านตรงเป๊ะ
- ตัวอย่าง 1 ร้านไม่พอ: ร้าน 5100895 ไม่มีแถว null เลย จึงไม่เห็นกฎนี้ — ต้องเทียบกับข้อมูลหลายร้านก่อนสรุปกฎ
- ต่าง 1 รายการ: Opp ที่ BU ใน CRM = SCG Home Retail (JV) แต่ชื่อร้านเป็นร้าน HE (5100974) → Power BI (กรอง shopmodel = Housing Expert) ไม่นับ แอปนับเข้าร้านตามชื่อร้าน

---

## 📐 แบบรับเข้า (Design Intake) — เทียบ Power BI ทั้งปี ม.ค.-ต.ค. 69 (HE + SCG Home)

**ผล**: หลังแก้ 4 ข้อ ทุก Opp ใน Power BI (13,668) ตรงกับแอปราย Opp_id/เดือน/ประเภท 100%

1. **Power BI กรองด้วยโมเดลร้าน (`rept_gp_shopmodel`) ไม่ใช่ BU** → opp จาก BU อื่น (HomeSmile, SCG Solar Roof) ที่สร้างโดยร้าน HE/SCG Home ก็นับ (หายไป 311) → sync รับ BU อื่นถ้าร้านที่ map ได้เป็น model HE/SCG Home (`STORE_MODELS`)
2. **service_solution ว่าง นับเป็น Material เฉพาะ product_solution = "Roof"** (Roof 961/961 อยู่ใน PBI, สินค้าอื่น Smartwood/SFG/Q-con 0/15) — ข้อสรุปเดิม "ว่าง = Material ทั้งหมด" ถูกแค่บางส่วน เพราะเทียบแค่เดือนเดียว
3. **ชื่อกลุ่ม CRM "เอสซีจี โฮม บุญถาวร เมืองขอนแก่น" = ร้าน 5100967 แม็กซ์โฮม แอนด์ เดคคอร์** (PBI 82/82) → เพิ่ม OVERRIDE
4. **Timezone bug**: เดิม period = `toISOString().slice(0,7)` (UTC) ทำให้งานที่เปิด 00:00-07:00 เวลาไทยเลื่อนไปวันก่อน (เช่น 1 ก.พ. 05:00 → ม.ค.) → ใช้ local getter (`getFullYear/getMonth/getDate`) เพราะ SheetJS `cellDates` สร้าง Date แบบ local

**ยังต่าง (แอปนับเกิน 209)**: ร้านที่ PBI ไม่แสดงเลย 5102009 (109), 5101839 (68), 5100975 (24) ; sub_solution ใหม่ "มุงหลังคา เอสซีจี (… รอบบน)" ของ 5101027 ต.ค. (7) ; OP202610220066 5100974 (1) — ผู้ใช้ยืนยันให้คงไว้ทั้งหมด: 3 ร้านนั้นยกเลิกเป็นตัวแทนแล้ว Power BI ตัดออกเพื่อแสดงเฉพาะร้าน Active แต่แอปเก็บข้อมูลตามปกติ ; "รอบบน" นับเป็น Solution ; 5100974 คงไว้ (นับตามชื่อร้าน) → ส่วนต่าง 209 รายการนี้เป็นความต่างที่ตั้งใจ ไม่ใช่บั๊ก

**บทเรียน**: อย่าสรุปกฎจาก export เดือนเดียว ให้ขอข้อมูลหลายเดือน/ทุกโมเดลร้านแล้วเทียบราย ID และแยกสาเหตุ (ไม่มีใน DB / map ร้านไม่ได้ / ตัวกรอง / เดือนต่าง) ; วันที่จาก Excel ห้ามตัด string จาก ISO UTC

---

## 👤 BA Service Sales — คอลัมน์ใหม่ seller_name (Google Sheet BA, พ.ย. 69)

- ทีมหลังบ้านเพิ่ม `seller_name` ใน Sheet (gid 1270019465 = `BA_GSHEET_CSV_URL`) — ครอบคลุม win 7,273/7,283 และตรงกับชื่อเดิมจาก BA Incentive 6,793/6,793
- เก็บใน `ba_service_sales_lines.seller_name` (sync-ba-service-sales-gsheet.mjs) ; `refresh_service_sales_reps`: sales_name = seller_name → ชื่อจาก Incentive ; rep_code = Incentive → จับคู่ sale_reps ด้วยร้าน + ชื่อ (ตัดช่องว่าง/คำนำหน้า, ต้องเจอคนเดียว)
- ผล: มีชื่อ 6,707 → 7,161 งาน ; มี rep_code 2,524 → 3,118 งาน ; ที่เหลือ (~4,000 งาน) ชื่อไม่อยู่ใน sale_reps (ปัญหา master พนักงานเดิม) → หน้าร้านยังเห็นชื่อ แต่หน้าพนักงานรายคนไม่เห็น
- **ระวัง**: สคริปต์ตรวจที่ select จาก Supabase โดยไม่ paginate ได้แค่ 1,000 แถว (`.limit(10000)` ไม่ช่วย — max rows ของ PostgREST) → ต้อง `.range()` วนเสมอ
- ระหว่าง apply มี sync รายชั่วโมง (Task Scheduler) รันทับ ทำให้จำนวน "แก้" ตอน apply น้อยกว่า dry-run — ตรวจผลด้วยการนับในตารางแทน

---

## 🎯 เป้าหมาย (TG) — opbyhomedesign.xlsx / opbychannel.xlsx (rawdata_op)

- ตาราง `sales_targets` (kind design_intake | service_sales, period, dealer_code, store_name, shop_model, group3, h5, target) + RPC `replace_sales_targets` (แทนที่ทั้ง kind แบบ atomic) ; สคริปต์ `scripts/import-sales-targets.mjs --kind design|service [--apply]`
- **opbychannel.xlsx ใหญ่ 166MB** → อ่านเฉพาะ sheet ด้วย `XLSX.read(buf, { sheets: ["Plan"] })` (+ `--max-old-space-size=12288`) ; header มีช่องว่าง `" plan_amount_excl_vat "` → ต้อง trim ชื่อคอลัมน์ ไม่งั้นยอดเป็น 0 ทั้งหมด
- เป้ายอดขายเป็น **ไม่รวม VAT** (plan_amount_excl_vat) แต่ยอดจริง Rudy = plan_amount_incl_vat / BA = gmv → เทียบต้องปรับฐาน VAT
- group3 ของ TG: H3 ROOF SYSTEM/METAL ROOF → ROOF SERVICE ; H3 HOME RENOVATION SYSTEM หรือ H2 3.Q-Chang → Qchang ; H2 2.Smart Solution → SMART SOLUTION
- design TG ปี 2026: "TG Win แบบบ้าน" = "TG แบบบ้าน" และ "TG Win แบบเฉพาะสินค้า" = 0 → เก็บแค่ TG แบบบ้าน ; ร้าน map ด้วย OVERRIDE ชุดเดียวกับ sync-design-intake (66 ร้าน HE/SCG Home ปี 2026 map ครบ)

- **เทียบกับรายงาน Power BI ยอดขายงานบริการ ปี 2026 ม.ค.-ต.ค.** (filter Structure L1 = 2.SOLUTION, โมเดล HE/SCG Home): TG ใน `sales_targets` ตรงกับ PBI 1,059/1,064 ช่อง ; ACT ของ PBI = Rudy (รวม VAT, ไม่หาร 1.07) + BA รวมกัน ยอดรวมรายเดือนใกล้กัน (ต่างกัน ±10%) แต่รายช่องของ BA ไม่ตรง (กลุ่ม/ยอด BA ใน PBI ต่างจาก gmv + service_group ของแอป) ; LY ของ PBI = Rudy ปี 2025 ตรงกับแอป 788 ช่อง แต่บางร้านต่างกันมาก (เช่น 5100817 PBI 3.4 ล้าน / แอป 15.2 ล้าน, 5100968 PBI 8.8 ล้าน / แอป 0) → ต้องตรวจการ map ร้านของข้อมูลปี 2025 ก่อนแสดง LY
- เจออีกครั้ง: select `sales_targets` ด้วย `.limit(20000)` ได้แค่ 1,000 แถว (max rows) ทำให้ TG เดือนหลังเป็น 0 → ใช้ `.range()` วนเสมอ

---

## 📅 LHS/Rudy ยอดขายงานบริการ — กติกาตาม Power BI (พ.ย. 69)

**อาการ**: LY (Rudy ปี 2025) ของแอปไม่ตรง Power BI (ตรงแค่ 154/431 ร้าน×เดือน ; บางร้านต่างกันหลายเท่า)
**สาเหตุ**: แอปจัดเดือนตาม `project_close_date` + map ร้านด้วย `rept_gp_shopgroup` + นับทุก building type ; Power BI ใช้ `order_created_date` + `channel_detail_name` + เฉพาะ `report_gp_buildingtype` OB/NONRES (HP/TP/RES ไม่นับ)
**แก้**: `import-service-sales.mjs` period = order_created_date (fallback close date), ร้าน = channel_detail_name (normalize + override) → fallback shopgroup ; เก็บ building_type/order_date/channel_detail ทุกแถว แล้วกรองที่ view `service_sales_union` (`building_type in ('OB','NONRES')`) — ข้อมูลดิบไม่หาย ย้อนกลับได้
**ผล**: LY ตรง 347/374 (ยอดรวม ม.ค.-ต.ค. ใกล้กันทุกเดือน) ; ACT (Rudy+BA) 384/510 — ส่วนที่ยังต่างส่วนใหญ่มาจาก BA
**บทเรียน**: ก่อนทำ KPI เทียบเป้า/ปีก่อน ให้ทดสอบหลาย "กติกา" (คีย์ร้าน × ฐานวันที่ × ตัวกรอง) กับรายงานอ้างอิงแบบราย cell แล้วเลือกตัวที่ตรงที่สุด อย่าเดาจากชื่อคอลัมน์

---

## 🎯 แสดงเป้า (TG/ACT/LY) — RPC sales_targets_compare

- RPC `sales_targets_compare(p_kind, p_dealer, p_year)` คืน months (period × group3: target/actual/ly) + stores (admin) ; API `/api/targets` ; client `targets-store.ts` ; UI `target-progress.tsx` ใช้ในหน้าหลัก (การ์ดแบบรับเข้า + เป้ายอดขายงานบริการ), `/app/service-sales` (hero, เส้นเป้า/จุด LY ในกราฟ, 3 กลุ่ม, อันดับร้านเรียงตาม % ถึงเป้า), `/app/design-intake`
- **ขอบเขต admin** = ร้าน HE/SCG Home ที่ `dealers.report_active = true` (คอลัมน์ใหม่ ; 5102009/5101839/5100975 = false เพราะยกเลิกตัวแทน — Power BI ตัดออก) **ห้ามใช้ `is_active`** เพราะคุมสิทธิ์เข้าระบบ (`my_dealer_access`)
- **ช้า 1.3–3 วินาที**: หลัง re-import service_sales_lines (ลบ+เพิ่ม 38k แถว) index scan 6k แถวใช้ 690ms เพราะ heap/visibility map ยังไม่ vacuum → `vacuum analyze public.service_sales_lines` แล้วเหลือ 79ms ; STABLE function ห้ามสร้าง temp table / insert (ใช้ CTE + jsonb แทน)
- สะสมปี = ถึงเดือนที่ครบล่าสุด (ไม่นับเดือนปัจจุบัน) ; % = ACT ÷ TG ไม่ปรับ VAT (เหมือน Power BI) ; พนักงาน (sales) ไม่มีเป้ารายคน → API คืน has_target=false

---

## 🔗 ส่งช่วงเวลาจากหน้าหลักไปหน้ารายละเอียด (?p= / ?y=)

- `src/lib/commission/linked-period.ts`: `withPeriod(href, view)` ต่อ `?p=YYYY-MM` (เดือน) / `?y=YYYY` (สะสมปี) ; `useLinkedPeriod()` อ่านด้วย `useSearchParams` — ใช้ได้เพราะทุก page.tsx ห่อ screen ด้วย `<Suspense>` อยู่แล้ว (cacheComponents)
- หน้าปลายทาง: ใช้ค่าจาก URL เป็น **ค่าเริ่มต้นของ useState** เท่านั้น (ผู้ใช้เปลี่ยนต่อได้) ; ไม่มีพารามิเตอร์ = เดือนที่ครบล่าสุด (`lastFullPeriod()`) เหมือนหน้าหลัก ; หน้ารายการรายเดือน (Back Margin/Commission/ตรวจประเมิน ฯลฯ) = เลือกปี + ไฮไลต์แถวเดือนนั้น ; benefit-rollup = เปิด accordion เดือนนั้น
- "เรื่องที่ควรดู" ไม่แนบช่วงเวลา เพราะอิงข้อมูลล่าสุดเสมอ
- **Turbopack panic** `end byte index ... is not a char boundary` (ภาษาไทยใน code frame ของ error) ทำให้ dev server ตายเงียบ ๆ ระหว่างแก้ไฟล์ → ตรวจด้วย `pnpm build` แล้วเปิด dev ใหม่ ; ระวังลำดับ: ลบ `.next` ก่อนแล้วค่อย start dev (อย่าลบหลัง start)

---

## 🧩 BA service_group -> 3 กลุ่ม: งานซ่อมหลังคา = Qchang

**อาการ**: ร้าน 5100895 ต.ค. 69 กลุ่ม ROOF SERVICE ของแอป = 1.64M แต่ Power BI = 1.39M (เท่ายอด Rudy พอดี) ; Qchang แอป 68K / PBI 257K
**สาเหตุ**: `GROUP3_MAP` ของ BA จัด Roof Repair / Re-Roof / Roof Repaint เป็น ROOF SERVICE แต่ Power BI (และกติกาฝั่ง Rudy ของแอปเอง: H5 ROOF REPAIR/REROOF/ROOF REPAINT -> Qchang ; TG H2 "3.Q-Chang" มี ROOF REPAIR) จัดเป็น Qchang
**แก้**: เปลี่ยน map ใน sync-ba-service-sales-gsheet.mjs + import-ba-service-sales.mjs และ `update ba_service_sales_lines set group3='Qchang' where service_group in (...)` → ตรง PBI ร้าน×กลุ่ม×เดือน 254 -> 680 ช่อง
**ที่ยังต่าง**: งาน BA กลุ่มเล็กบางกลุ่ม (Electrical Repair, AC Cleaning/Installation, Acoustic Solution) ดูเหมือน PBI ไม่นับ — ยอดน้อย ยังไม่ตัด
**บทเรียน**: กติกาจัดกลุ่มของ 2 แหล่งข้อมูลที่รวมกันต้องสอดคล้องกัน (Rudy ใช้ H5, BA ใช้ service_group) — ตรวจกับรายงานอ้างอิงรายกลุ่ม ไม่ใช่แค่ยอดรวม
- **ผู้ใช้ตัดสิน (พ.ย. 69)**: ยอด BA ใช้จากฐานข้อมูล BA ครบทุกงาน (Power BI อาจดึง BA มาไม่ครบ) — ไม่ตัด Electrical Repair/AC/Acoustic ออก ; แต่การจัดกลุ่มใช้ตาม BI (งานซ่อมหลังคา = Qchang) → ACT/% ถึงเป้าในแอปอาจสูงกว่า Power BI เล็กน้อยเป็นเรื่องตั้งใจ (TG/LY ยังตรง PBI)

---

## 🛒 เป้ายอดขายสินค้า DI & Odoo (พ.ย. 69)

- **6 กลุ่มตาม Power BI** (`product_sales_lines.group6`): DI จาก `COMPANY_NAME` (ROOF&FITTING→ROOF, ROOF C&W ACCESSORIES, CEILING&WALL+CEMENT BOARD→CW, LANDSCAPE, SFG, WINDSOR ; HOME IMPROVEMENT = null) ; Odoo จาก MCH2 + MCH3 (`[01BM0106]` อุปกรณ์ติดตั้งหลังคา = ROOF C&W ACCESSORIES)
- **ขอบเขตเทียบเป้า = DI channel Retail + Odoo** (`product_sales_lines.channel`) — Power BI ไม่มีตัวกรอง Channel บนหน้ารายงาน แต่ยอด DI ใน PBI ≈ Retail (ค่ากลาง 98%) ; ยอด Project (~ครึ่งหนึ่งของ DI) PBI ไม่นับ → หน้ายอดขายยังแสดงทุกช่องทาง (ผู้ใช้เลือกทางเลือก ข) ; ส่วนต่าง ~2% น่าจะเป็น DI_AR/OP ที่เราไม่มีไฟล์ — รอทีมรายงานยืนยัน
- row_key คงเดิมสำหรับแถว Retail ; ต่อท้าย `|PRJ` (DI Project) / `|ACC` (Odoo อุปกรณ์หลังคา) เพื่อไม่ต้องเขียนใหม่ทั้งตาราง
- TG: opbychannel.xlsx Plan (Product Material) H2/H3 → 6 กลุ่ม ตรง PBI ทุกเดือน (ม.ค. 127.55 / ก.พ. 142.11 ล้าน) ; WINDSOR ในไฟล์สูงกว่า PBI (30.0 vs 6.3 ล้าน) ใช้ตามไฟล์ + หมายเหตุ
- **ช้า/ไม่คงที่ (0.2–5 วินาที)** บน instance เล็ก (shared_buffers 224MB): อ่าน product_sales_lines ระดับพนักงาน 139k แถวต่อครั้ง → สร้างตารางสรุป `kpi_actuals_monthly` + `refresh_kpi_actuals(kind)` ให้ sync ทุกสคริปต์เรียกหลัง apply ; `sales_targets_compare` อ่านตารางสรุปนี้ (~50ms) — **ถ้าแก้ข้อมูลด้วย SQL ตรง ต้องเรียก `select refresh_kpi_actuals()` เอง** ไม่งั้น ACT ในการ์ดเป้าจะค้าง
- **ไฟล์ Odoo ต้นทางว่าง (12 พ.ย. 69 09:09)**: `odoo_hpb_vendor_sales_detail.xlsx` เหลือแค่หัวคอลัมน์ ; มีไฟล์ใหม่ `odoo_scgh_sale.xlsx` (คนละโครงสร้าง: dealer_code เป็นรหัสสาขา 8040/8010, รวมสินค้าทุกยี่ห้อ, ไม่มีชื่อพนักงาน) → guard ยอดลด >30% หยุด sync ไว้ ข้อมูลเดิมไม่หาย ; ระหว่างนี้ group6 ของ Odoo เติมจาก MCH2 (อุปกรณ์หลังคารวมอยู่ใน ROOF)
- ระวัง: ผลจาก MCP execute_sql ทันทีหลัง refresh/apply บางครั้งอ่านได้ค่าเก่า (ได้ 0) — รันซ้ำก่อนสรุปว่าบั๊ก

- **ยอดขายสินค้าหายจากหน้าจอ (API 500 หลัง 8.5 วินาที)** หลังแยก Retail/Project (ตาราง 184k -> 245k แถว): `product_sales_summary` หา `updated_at`/`latest_date` ด้วย `where p_source is null or source = p_source` → สแกนทั้งตาราง 2 รอบทุกครั้ง + admin รวมทุกแถว → เกิน `statement_timeout` 8s ของ role authenticator ตอน cache เย็น (เรียกซ้ำตอน cache อุ่นแล้วผ่าน เลยดูเหมือนปกติ)
  แก้: max ต่อแหล่งผ่าน `unnest(['di','odoo'])` ใช้ index (source, synced_at)/(source, last_sale_date) + ตารางสรุป `product_sales_monthly` (ไม่แยกพนักงาน, ~40k แถว) ให้มุมมองร้าน/admin อ่าน — รีเฟรชใน `refresh_kpi_actuals('product_sales')` → admin 2.5s -> 0.04s, ร้าน 0.3s -> 0.12s
  **บทเรียน**: หลังเปลี่ยนจำนวนแถวของตารางใหญ่ ให้ทดสอบ API ผ่านเบราว์เซอร์/ดู log dev server (ไม่ใช่ curl ซ้ำตอน cache อุ่น) ; ระวัง `or p is null` ใน subquery ที่ทำให้ index ใช้ไม่ได้

---

## 🔑 Provision บัญชีจริง (ร้าน / Area / Coach) — scripts/provision-accounts.mjs

- **Username ร้าน** = `<รหัสร้าน><ชื่อย่อ 4 ตัว>` → email ภายใน `<username>@retail-comm.local` (ฟอร์ม login: ไม่มี `@` = เติม domain ให้ + lowercase) · Area/Coach ใช้อีเมล @scg.com จริง
- **ขั้นตอน**: dry-run (`node scripts/provision-accounts.mjs`) → backup `profiles` (`bk_20261112_profiles_preprov`) → `--apply` → ไฟล์แจกรหัสอยู่ `commission-app/accounts-YYYYMMDD/` (gitignored, มีรหัสผ่าน ห้าม commit)
- ทุกบัญชี `must_change_password = true`; role ใหม่ `coach` (ไม่มี check constraint) — ฝั่ง client map coach → session role `"area"`
- **ข้อผิดพลาดที่เจอ**: สคริปต์ ESM `import * as XLSX from "xlsx"` → `XLSX.readFile is not a function` (ESM build ไม่ผูก fs) → ใช้ `XLSX.read(readFileSync(path))` แทน (หรือ `XLSX.set_fs(fs)`)
- **ทดสอบ login จาก node ด้วย anon client**: Area/Coach นับ `rep_store_assignments` ได้ 0 เพราะ RLS (policy ไม่รู้จัก rep_code ของ area) — **ไม่ใช่บั๊ก** แอปอ่านผ่าน `/api/me` → `auth-context.ts` ด้วย service client ให้ตรวจที่ DB แทน
- จำนวนร้านใน assignments ของ Area มากกว่าในไฟล์ได้ (ร้าน inactive ไม่สร้างบัญชี)

### PostgREST `.neq()` ตัดแถว NULL ทิ้ง
- **อาการ**: แท็บ "ปฏิเสธ/ระงับ" ในหน้า admin users ว่าง ทั้งที่มีบัญชีถูกระงับ (role = null)
- **สาเหตุ**: `.neq("role","admin")` = SQL `role <> 'admin'` → NULL ไม่ผ่าน
- **วิธีแก้**: `.or("role.is.null,role.neq.admin")`
- **ปิดบัญชีทดสอบ**: `auth.users.banned_until` + `profiles.status='rejected'` + ลบ `auth.sessions` (role เดิมเก็บไว้ คืนได้) — sign-in จะได้ "User is banned"
- **ปุ่ม SCG (Microsoft)**: ซ่อนด้วย `NEXT_PUBLIC_SCG_LOGIN` (ไม่ตั้ง = ซ่อน) เปิดคืนในเฟสถัดไป

---

## 📱 PWA (เพิ่มลงหน้าจอโฮม): sessionStorage หายเมื่อปิดแอป

- **ปัญหา**: session ของแอป (role/ร้าน) อยู่ใน `sessionStorage` → ปิดแอป PWA แล้วเปิดใหม่ต้อง login ใหม่ ทั้งที่ Supabase session (cookie) ยังอยู่
- **วิธีแก้**: `restoreSession()` ใน `auth-login.ts` — หน้า login (`RealLoginForm`) เช็ค `hasRealAuthSession()` แล้วสร้าง session ใหม่จาก `/api/me` และพาไปหน้าตาม role ; AppGuard ส่ง `/?next=<path>` (ตรวจ `safeNext` กัน open redirect)
- **Race ตอนออกจากระบบ**: `doLogout()` เรียก `signOut()` แบบ async แล้ว `router.replace("/")` ทันที → หน้า login อาจกู้ session เดิมคืน → ตั้งธง `sessionStorage.loggedOut = "1"` ใน doLogout (ล้างใน doLogin) และข้ามการกู้ถ้าธงอยู่
- **ไอคอน**: iOS เติมพื้นหลังโปร่งใสเป็นสีดำ → ใช้ไอคอนพื้นขาวทึบ (`apple-touch-icon.png` 180) ; Android ต้องมี 512 + `purpose: maskable` (โลโก้ ~74% ให้อยู่ใน safe zone) ; `start_url` = `/` ไม่ใช่ `/app/home` (Area ต้องไป /app/stores)
- **ทดสอบ local**: `/` เป็นเดโมเพราะ `.env` ไม่มี `NEXT_PUBLIC_REAL_AUTH` — ทดสอบหน้า login จริงที่ `/auth/email`
- **LINE in-app browser** ติดตั้ง PWA ไม่ได้ → การ์ด `InstallAppHint` เตือนให้เปิดใน Safari/Chrome

---

## 👥 บัญชีทีม Admin + role `area_head` (scripts/provision-admin-team.mjs)

- แหล่งข้อมูล: `commission-app/Admin team/Admin Team.xlsx` (gitignored) — "ผู้ดูแลระบบ" -> admin ; ข้อความมีคำว่า "Area" -> `area_head`
- `area_head` (หัวหน้า Area) = มุมมองแบบ Area แต่ทุกร้านใน `rep_store_assignments` (68 ร้าน = union ของทุก Area) — ต้องเพิ่มในทุกจุดที่เช็ค role กลุ่ม Area: `auth-context.ts`, `isAreaRole()`, `/auth/bridge`, `AREA_ROLES` ใน `/api/admin/users`, badge ในหน้า admin
- `/api/me` ชื่อเดิมมาจาก `sale_reps` ผ่าน rep_code เท่านั้น -> คนที่ไม่มี rep_code ได้ name = null -> fallback `profiles.full_name`
- บัญชีที่มีอยู่แล้ว (kantinkn) อัปเดตแค่ชื่อ/เบอร์ ไม่แตะรหัสผ่าน
- ⚠️ ต้อง deploy โค้ดที่รู้จัก `area_head` ก่อนให้หัวหน้า Area login จริง ไม่งั้น production ไม่รู้จัก role -> ไม่เห็นร้าน

---

## 🔒 API ขอบเขตร้าน + เลือกร้านของ admin/Area (resolveScope)

**ช่องโหว่ที่เจอ**: 9 routes (back-margin, ba-profit-share, ba-incentive, commission-product, lhs-commission, lhs-purchase-discount, cust-sat, store-eval, sale-reps) ใช้ service role + เชื่อ `?dealerCode=` ตรง ๆ ไม่ตรวจ session -> ใครก็ดึงข้อมูลทุกร้านได้ ; routes ที่ "ตรวจแล้ว" ก็ยังเป็น `if (ctx) {...}` = ไม่มี session ปล่อยผ่าน (พฤติกรรมเดโม)
**วิธีแก้**: `src/lib/supabase/api-scope.ts` -> `resolveScope(dealerCode, repCode, { perRep })` ใช้ทุก route ที่รับ dealerCode
- ไม่มี session + `NEXT_PUBLIC_REAL_AUTH=1` -> 401 ; non-admin ไม่ระบุร้าน -> ใช้ร้านเดียวถ้ามีร้านเดียว ไม่งั้น 403 ; ร้านนอกขอบเขต -> 403
- store-eval `?submission=` -> หา dealer_code จาก store_eval_lines ก่อนตรวจสิทธิ์
- route เดิมที่เป็น `if (ctx)` เพิ่ม `if (!ctx && REAL_AUTH) 401`
**ทดสอบ**: สร้าง cookie `sb-<ref>-auth-token=base64-<base64url(session JSON)>` จาก signInWithPassword แล้วยิง API (ไม่ต้องเปลี่ยนรหัสผ่าน)

**admin "มุมมองร้านค้า" ไม่กรองหน้าย่อย**: launcher ตั้งแค่ `adminViewDealer` แต่หน้าย่อยส่วนใหญ่อ่าน `session.storeFilter` -> แก้ที่ `readSession()` ให้ `storeFilter` = ร้านของมุมมองเมื่ออยู่ในมุมมอง (แก้ที่เดียว ทุกหน้าได้ผล) + `setStoreFilter` อัปเดต adminViewDealer ในมุมมองร้าน
**Area ดูรายร้าน**: `areaViewDealer` (ต้องอยู่ใน areaStores) -> `session.dealer` ; ยังไม่เลือก -> `EMPTY_DEALER` (ห้าม fallback ร้านแรก) + AppGuard พาไป /app/stores ; เลือกจากปุ่ม "ดูข้อมูลร้าน" ในหน้าร้านที่ดูแล

---

## ⚡ ความหน่วงของแอป: ฟังก์ชัน Vercel อยู่ iad1 แต่ Supabase อยู่สิงคโปร์

- **อาการ**: API แต่ละตัวบน production ใช้ 2.5–3 วินาที ทั้งที่ RPC ในฐานข้อมูลใช้ 10–60 ms ; `/api/me` (ตรวจ session อย่างเดียว) 1.75 วินาที
- **สาเหตุ**: Vercel ค่าเริ่มต้นรัน function ที่ `iad1` (Washington DC) — ดูจาก header `x-vercel-id: sin1::iad1::...` (edge::function) ; ทุก API ต้องเรียก Supabase สิงคโปร์ 3–4 รอบ (getUser, profiles, scope, RPC) ข้ามมหาสมุทรทุกรอบ
- **แก้**: `vercel.json` → `{"regions": ["sin1"]}` (Hobby ใช้ได้ 1 region) ; ยืนยันด้วย header เป็น `sin1::sin1::`
- **ผล (หน้าหลักร้าน 17 API พร้อมกัน)**: cache เย็น 8.3 → 3.9 วินาที ; รอบถัดไป 3.1–3.3 → 1.0–1.6 วินาที ; `/api/me` 1,751 → 206 ms
- **บทเรียน**: ก่อนลดข้อมูล/ปรับ query ให้วัดก่อนว่าเวลาเสียที่ไหน (DB vs network) — การจำกัดเหลือ 2 ปีแทบไม่ช่วยเรื่องเวลา เพราะ DB เร็วอยู่แล้ว

### แสดงข้อมูลแค่ปีปัจจุบัน + ปีก่อน (ซ่อนที่หน้าจอ ไม่ลบข้อมูล)
- จุดเดียว: `yearsOf()` ใน `year-filter.tsx` กรอง `y >= minVisibleYear()` (`VISIBLE_YEARS = 2`) → ปุ่มเลือกปีทุกหน้า + PeriodBar หน้าหลัก ; `computeYearFilter` ตัดรายการปีเก่าทิ้งเสมอ
- เอาปุ่ม "ทุกปี" ใน `YearChips` ออก (ไม่งั้นรวมยอดปีเก่าที่ซ่อนไว้) ; service-sales / design-intake / product-sales: ปีที่เลือก (หรือ `?y=` เก่า) ไม่อยู่ในช่วง → กลับเป็นปีปัจจุบัน
- ข้อมูลเก่ายังอยู่ใน DB (Rudy 2021–2024 ~26k แถว) — LY ใช้ปีก่อนหน้าซึ่งยังอยู่ในช่วง
---

## 👤 หน้า "ฉัน" ของ Admin / หัวหน้า Area / Area / Coach (my-profile-screen)

- `/app/member` แยกด้วย `member-router.tsx`: admin + กลุ่ม area -> `MyProfileScreen` ; ร้านค้า/พนักงาน -> `MemberScreen` เดิม
- API `/api/me/profile` (GET ข้อมูลของฉัน + ผังทีมในขอบเขต `allowedDealerCodes` ; PATCH แก้ได้แค่ nickname/phone/phone2/lineId ของตัวเอง) + `/api/me/photo` (path มาจาก session เท่านั้น)
  - area/coach/re -> แก้แถว `sale_reps` ของ rep_code ตัวเอง ; admin/area_head (ไม่มี rep_code) -> คอลัมน์ใหม่ใน `profiles` (nickname, job_title, photo_url, line_id) — migration `profiles_self_contact_fields` แยกชื่อเล่นออกจาก full_name เดิม
- session role "area" ใช้ร่วม 4 บทบาท -> เพิ่ม `areaKind` (area | coach | re | area_head) ใน doLogin ทุกทาง (loginWithEmail, restoreSession, /auth/bridge) ; หน้า "ฉัน" ใช้ `me.kind` จาก API (ไม่พึ่ง session ที่อาจเก่า)
- ผังจัดฝั่ง client จาก stores + assignments(manager/coach) + people: Area -> กลุ่มตาม Coach ; Coach -> กลุ่มตาม Area (ถ้าดูแลหลาย Area) ; หัวหน้า Area -> Area -> Coach -> ร้าน
- ทดสอบ: Coach SR0236 (หลาย Area) login ด้วยรหัสชั่วคราวไม่ได้ = เปลี่ยนรหัสเองแล้ว **ห้ามรีเซ็ตเพื่อทดสอบ** ใช้บัญชีอื่นแทน
---

## 🧾 คำขอเพิ่มพนักงานใหม่ (Coach / Area / หัวหน้า Area -> Admin อนุมัติ)

- ตาราง `employee_requests` (RLS เปิด ไม่มี policy = service role เท่านั้น ; kind เผื่อ resign/move ภายหลัง) + `sale_reps.education/major` ; `store_roster` คืน education/major (drop + create + revoke public/anon/authenticated)
- API: `/api/employee-requests` (GET ตามขอบเขตร้าน / `mode=dupes` ; POST ส่ง ; PATCH แก้/ยกเลิกของตัวเองที่ยัง pending) · `/api/employee-requests/photo` (ชื่อไฟล์สุ่มฝั่ง server `requests/<uuid>.jpg`) · `/api/admin/employee-requests` (approve/reject)
- **อนุมัติ = จองก่อน**: update `status pending -> approved` แบบมีเงื่อนไข `.eq("status","pending")` แล้วค่อย insert sale_reps ; insert พัง -> คืน pending ; รหัส SR ชน (23505) ลองใหม่ 3 ครั้ง -> กันกดซ้ำ/admin 2 คนพร้อมกัน
- validate ที่ `employee-request-shared.ts` ใช้ทั้ง client และ server ; อีเมลบังคับ ; photoUrl รับเฉพาะ URL ใน bucket ของเรา
- เช็คซ้ำ: โหลด sale_reps ทั้งหมด (~250) เทียบชื่อ (ตัดคำนำหน้า/ช่องว่าง) + เบอร์ 9 ตัวท้าย + อีเมล ; ร้านนอกขอบเขตแสดง "ร้านอื่น" ไม่บอกชื่อ
- **บั๊กที่เจอระหว่างทำ**: AppGuard `AREA_NO_STORE_OK` ไม่มี `/app/member` -> Area ที่ยังไม่เลือกร้านกด "ฉัน" แล้วเด้งกลับ /app/stores (หน้า "ฉัน" ที่ปล่อยไปก่อนหน้าเข้าไม่ได้) — เพิ่มหน้าใหม่ที่ Area ใช้ได้โดยไม่ต้องเลือกร้าน ต้องเพิ่มใน list นี้เสมอ
- ทดสอบ end-to-end ด้วย session จริง 19 กรณี แล้วลบข้อมูลทดสอบ (คำขอ + sale_reps) ใน finally
---

## 📋 ติดตามการตรวจประเมินร้าน + แจ้งเตือน Coach รายวัน (Web Push + Vercel Cron)

- ร้านที่ต้องตรวจ = `dealers.is_active` ทั้งหมด (64) ; ผู้รับผิดชอบ = coach ใน `rep_store_assignments` ; ตรวจแทน = ชื่อต้นของ inspector ≠ ชื่อต้นของ Coach
- ตรวจซ้ำ: view `store_eval_effective` (1 แถว/ร้าน/เดือน: `is_primary` ก่อน แล้วครั้งล่าสุด) ; `store_eval_summary/month_lines/fail_summary` อ่านจาก view แล้ว ; sync ไม่แตะ `is_primary` (ไม่อยู่ใน FIELDS)
- **ระวังนับร้าน**: ต.ค. 69 มีร้านที่ตรวจ 45 ร้าน แต่เป็นร้าน active 44 (อีก 1 ร้านปิดแล้ว) — เวลาสรุปตัวเลขให้ผู้ใช้ ให้บอกว่านับเฉพาะร้านเปิดใช้งาน
- Web Push: `web-push@3.6.7` + `public/sw.js` + ตาราง `push_subscriptions` (404/410 ลบทิ้ง) ; สวิตช์ในหน้า "ฉัน" ; iPhone ต้องติดตั้งเป็นแอปก่อน (iOS 16.4+)
- Cron: `vercel.json` crons `0 2 * * *` (= 09:00 ไทย) -> `/api/cron/eval-reminders` ตรวจ `Authorization: Bearer CRON_SECRET` (Vercel ส่งให้เองเมื่อมี env) ; `reminder_log` unique ต่อวัน กันส่งซ้ำ ; `?dry=1&date=` จำลองวันโดยไม่ส่ง
- env ใหม่ (ต้องตั้งบน Vercel ด้วย): `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `CRON_SECRET` — ค่าอยู่ใน `.env` (gitignored) ; NEXT_PUBLIC_ ฝังตอน build -> ตั้งก่อน deploy
- dev server ต้อง restart หลังเพิ่ม env ใหม่ใน .env
- ESLint `react-hooks/purity`: ห้าม `Date.now()` ระหว่าง render -> ใช้วันที่จาก server (`t.today`)
### ร้านที่ขาดตรวจติดกัน (missedStreak / chronic)
- `buildTracking` คำนวณ `missedStreak` = จำนวนเดือนจากเดือนที่ตรวจล่าสุดถึงเดือนที่ดู (null = ไม่เคยถูกตรวจ) ; `chronic` = ยังไม่ตรวจเดือนนี้ และ streak ≥ `CHRONIC_MONTHS` (2) หรือไม่เคยตรวจ ; ร้าน chronic ขึ้นก่อนในรายการ Coach
- ❌ เดือนปัจจุบันยังไม่จบ แต่ streak นับเดือนนี้เป็นเดือนที่ "ขาด" แล้ว → กลางเดือน พ.ย. ร้านที่ตรวจล่าสุด ก.ย. ขึ้น "ขาดติดกัน 2 เดือน" (20 ร้าน) ทั้งที่ พ.ย. ยังเหลือ 15 วัน → ✅ เดือนที่ยังไม่จบใช้คำว่า "ค้างจากเดือนก่อน" / "ไม่ได้ตรวจตั้งแต่ <เดือนถัดจากเดือนที่ตรวจล่าสุด>" ; "ขาดติดกัน N เดือน" ใช้กับเดือนที่จบแล้วเท่านั้น
- ตัวเลขจริง: ต.ค. 69 chronic 3 ร้าน (2 ร้านไม่เคยตรวจ, 5100289 ตรวจล่าสุด เม.ย.) ; พ.ย. 69 (กลางเดือน) ค้างจากเดือนก่อน 20 ร้าน
- cron: Area ได้เตือนตั้งแต่วันที่ 15 ถ้ามีร้านค้างจากเดือนก่อน (ไม่งั้น 5 วันสุดท้าย) ; profile role `area_head` ไม่อยู่ในรายชื่อรับเตือน (ไม่มี rep_code ของ Area)
- PowerShell: คำสั่งหลายบรรทัดที่มี `*>` redirect บางครั้งบรรทัดถัดไปไม่ถูกรัน/ไม่มี output → แยกเป็นคำสั่งเดียวต่อ tool call เมื่อต้องอ่านผล
## 🧭 หน้าหลัก Area / Coach แบบการ์ดเลือกเรื่อง + มุมมองพนักงาน (`/app/area-home`)

- หน้าหลักกลุ่ม Area = `/app/area-home` (`AREA_HOME` ใน session.ts) — login/bridge/AppGuard/`useHomeHref` พามาที่นี่แทน `/app/stores` ; `/app/home` ยังเป็นหน้าข้อมูลร้าน (ต้องเลือกร้านก่อน) ; เมนูล่าง key ใหม่ `areaHome` แยกจาก `home` (หน้า hub ส่ง active="home" อยู่แล้ว)
- มุมมองพนักงานของ Area: `setAreaStaff(dealer, rep, name)` -> `areaViewRep` ; ฟิลด์รวม `session.viewRep/viewRepName` (admin staff view หรือ Area) — หน้า commission-product / ba-incentive / lhs-commission / product-sales / service-sales / home-staff ใช้ `viewRep` (เดิมหน้า Product/BA/LHS Commission ของ admin มุมมองพนักงานแสดงยอดทั้งร้าน เพราะอ่านแค่ `isSales ? repCode : null`)
- ❌ **ช่องโหว่ที่เจอ**: `resolveScope` ตรวจแค่ dealerCode — ส่ง `dealerCode=<ร้านที่ดูแล>&repCode=<พนักงานร้านอื่น>` ผ่าน และ `commission_product_summary` เมื่อมี `p_rep` **ไม่สนใจ `p_dealer`** -> เห็นยอดพนักงานร้านอื่นได้ → ✅ `repDealerIfAllowed()` (auth-context) ตรวจว่า `sale_reps.dealer_code` ของพนักงานอยู่ในร้านที่เข้าถึงได้ (และตรง dealerCode ถ้าส่งมา) ใช้ใน resolveScope(perRep) + product-sales + service-sales ; ผ่านแล้วส่ง dealer = null ให้เห็นเหมือนพนักงานดูเอง
- ทดสอบ: Area (SR0225) + Coach (SR0235) บัญชีจริง 38/38 — พนักงานร้านที่ดูแล 200 ทั้ง 5 API, พนักงานร้านอื่น 403 (ทั้งส่ง/ไม่ส่ง dealerCode), ร้านค้าดูพนักงานร้านตัวเองได้ / ร้านอื่น 403
- หน้ารายชื่อร้าน (Area): ป้ายสถานะตรวจเดือนนี้บนการ์ดร้าน, กล่อง "ปิด/ยกเลิก" -> "ตรวจแล้วเดือนนี้", ซ่อนข้อความท้ายหน้าของ Admin ; การ์ดตรวจ/แจ้งพนักงานย้ายไปหน้าหลัก (`eval-progress-card.tsx` ไม่มีใครใช้แล้ว)
- PowerShell: `Select-String -Pattern "...\"..."` (escape `\"` ใน double quote) ทำให้ Kiro parse คำสั่งไม่ได้ -> ใช้ single quote
### Production: cron ตอบ 500 (body ว่าง) หลังตั้งค่า VAPID บน Vercel
- อาการ: `/api/cron/eval-reminders?dry=1` ด้วยรหัสลับที่ถูก = 500 ไม่มี body ; บนเครื่องได้ 200 — ผ่านการตรวจ CRON_SECRET แล้ว (ถ้าผิดจะเป็น 401)
- สาเหตุ (น่าจะเป็น): `webpush.setVapidDetails()` **throw** เมื่อคีย์/subject ผิดรูปแบบ — ทดลองแล้ว: คีย์มีช่องว่างท้าย/เครื่องหมายคำพูด -> "must be a URL safe Base 64", subject ไม่มี `mailto:` -> "not a valid URL", สลับ public/private -> "should be 65 bytes" ; ค่าที่วางใน Vercel ติดช่องว่างได้ง่าย ; dry-run เรียก `pushConfigured()` จึงพังทั้ง route
- แก้: ตัดช่องว่าง/คำพูดของค่าคีย์ (server + client), เติม `mailto:` ถ้า subject เป็นแค่อีเมล, `try/catch` แล้วคืน `pushError` (ข้อความจาก web-push ไม่มีค่าคีย์) ใน dry-run แทนการ 500
- Vercel: env ใหม่ที่ขึ้นต้น `NEXT_PUBLIC_` แต่ตั้งเป็น Secret จะมีคำเตือน -> กด "Change to Config" (public key เปิดเผยได้) ; ห้ามตัด prefix
- deploy บน Vercel ครั้งนี้ใช้เวลา >10 นาที (หน้าใหม่ 404 นานกว่าปกติ) — รอและเช็ค route ใหม่ซ้ำก่อนสรุปว่า build พัง ; build บนเครื่องผ่าน- ✅ ยืนยันบน production: `pushError` = "Vapid subject is not a valid URL. ... (ขึ้นต้นด้วย mailto:)" — ผู้ใช้วางข้อความ **คอลัมน์ "ค่าหน้าตาประมาณนี้"** จากตารางคำอธิบายของผมลง Vercel ; แก้ใน Vercel + Redeploy แล้วยังเป็นค่าเดิม (แก้ผิดแถว/ยังไม่ save) → ทำให้ subject ไม่ใช่ตัวขวางการส่ง: ค่าไม่ใช่อีเมล/https -> ใช้ `https://retail-comm.vercel.app`
- **บทเรียนการเขียนคำแนะนำ**: ตารางที่มีคอลัมน์ "ตัวอย่างค่า" ถูกคัดลอกไปใช้ตรง ๆ ได้ — ให้ใส่ค่าจริง (ถ้าไม่ใช่ความลับ) หรือบอกชัดว่า "อย่าคัดลอกคอลัมน์นี้"
## 🔕 เปิด/ปิดการตรวจประเมินรายร้าน (แบบ ข: มีผลตั้งแต่เดือนที่ตั้ง)
- ตาราง `store_eval_requirements` (dealer_code, effective_period YYYY-MM, required, reason, changed_by) unique (dealer, period) ; RLS เปิดไม่มี policy (service role) ; ไม่มีแถว = ต้องตรวจ ; สถานะเดือน P = แถวล่าสุดที่ effective_period <= P
- API `/api/store-eval/requirement` (admin เท่านั้น) GET/POST — มีผลตั้งแต่เดือนปัจจุบัน (เวลาไทย) ; เปลี่ยนกลับเป็นค่าเดียวกับเดือนก่อน = ลบแถวของเดือนนี้ (ไม่เก็บแถวที่ไม่มีผล)
- `buildTracking`: ร้านที่ไม่ต้องตรวจไม่นับใน totals / Coach.total / chronic / cron (Area loop ต้องเช็ค `s.required` เอง) แต่ยังแสดงท้ายรายการ ; `missedStreak` นับเฉพาะเดือนที่ต้องตรวจ (ปิด ต.ค. เปิด พ.ย. -> พ.ย. streak 1 ไม่ใช่ 2) ; Coach ที่ทุกร้านปิด total 0 -> pct 100
- UI: ปุ่มปิด/เปิดในแถวร้านของหน้าติดตาม (admin + เดือนปัจจุบันเท่านั้น เพราะมีผลตั้งแต่เดือนนี้) + การ์ดในหน้ารายละเอียดร้าน (`eval-required-card.tsx`)
- ทดสอบ 14/14 (admin/area_head/coach จริง): non-admin 403, เดือนก่อนตัวเลขไม่เปลี่ยน, cron ไม่ใส่ร้านที่ปิด ; ลบแถวทดสอบหมดแล้ว
- dev server (control_pwsh_process) หยุดเองระหว่างทาง -> fetch ECONNREFUSED ; เช็ค list_processes แล้ว start ใหม่ก่อนรันเทส
## 🏪 เพิ่มร้านค้าใหม่จากแอป + โมเดล GT / XP
- `src/lib/commission/store-models.ts` = ที่เดียวที่กำหนดโมเดล (HE / SCG Home / GT / XP) + ผลประโยชน์ต่อโมเดล (`modelFeatures()`) + ค่าเริ่มต้นการตรวจประเมิน ; GT/XP (พ.ย. 69) มีแค่ LHS Discount และยังไม่ตรวจ ; โมเดลไม่รู้จัก = พฤติกรรมเดิมของร้านที่ไม่ใช่ HE
- เดิมเช็ค `model === "Housing Expert"` กระจายหลายไฟล์ -> home-hub / benefit-rollup / back-margin / lhs-purchase-discount ใช้ `modelFeatures` แล้ว ; ยังไม่ได้ทำ: หน้า product-sales (แยกแค่ HE/SCG Home), RPC sales_targets_compare / design_intake + sync scripts (กรอง HE/SCG Home), home-staff-hub (พนักงาน GT/XP)
- `POST /api/stores/admin` สร้างร้าน + ผูก Area/Coach + โมเดลที่ไม่ตรวจ -> แถว `store_eval_requirements` required=false ตั้งแต่เดือนนี้ ; UI `store-create-modal.tsx` ปุ่มในหน้า `/app/stores` (admin)
- ❌ **ช่องโหว่ที่เจอระหว่างทดสอบ**: `verifyAdmin()` ใน `/api/stores/admin*` คืน ok ทันทีเมื่อไม่ได้ตั้ง `NEXT_PUBLIC_REAL_AUTH` -> บนเครื่อง dev Coach ที่ล็อกอินจริงสร้างร้านได้ (production ตั้ง REAL_AUTH=1 จึงไม่โดน) → ✅ มี session จริงต้องเป็น admin เสมอ ไม่ผูกกับ flag ; ไม่มี session = REAL_AUTH ? 401 : เดโม
- ⚠ PowerShell: แทรก import ด้วย regex "บรรทัดแรกที่ขึ้นต้น import" ไปตกกลาง import หลายบรรทัด -> TS1003 ; ต้องข้ามบล็อก `import {\n ... \n} from` ก่อนแทรก
- ร้านใหม่ยังไม่ผูกกับข้อมูลยอดขาย/ผลประโยชน์อัตโนมัติ — สคริปต์ sync จับคู่ร้านด้วยรหัสในไฟล์หรือ `master_aliases`
## 🧪 บัญชีทดสอบที่ผูกกับคนจริง (profiles.is_test) — scripts/provision-test-accounts.mjs
- test.area -> Area แดง SR0229 (9 ร้าน) ; test.coach -> Coach เนม SR0239 (9 ร้าน) ; test.areahead -> area_head (ทุกร้าน) ; รหัสชั่วคราวใน `commission-app/accounts-YYYYMMDD/Test_Accounts.xlsx` (gitignored) ; รันซ้ำ = รีเซ็ตรหัส
- กันผลข้างเคียง: `/api/me/profile` PATCH + `/api/me/photo` POST ตอบ 403 เมื่อ is_test (ไม่งั้นแก้ sale_reps ของคนจริง) ; `/api/me` ติด "[ทดสอบ]" หน้าชื่อ ; คำขอพนักงานใหม่ requester_name ติด "[ทดสอบ]" ; แถบ "บัญชีทดสอบ" ใน AppGuard (แคช sessionStorage `isTestAccount` ล้างตอน login/logout) ; cron จะส่งเตือนของคนจริงไปที่บัญชีทดสอบด้วย (ถ้าเปิดแจ้งเตือน) — ตั้งใจ
- ❌ **พลาด**: `create or replace function protect_profile_privileged_columns()` โดยใส่ `security definer` ตามแบบฟังก์ชันอื่น → ใน definer `current_user` = owner ทำให้เงื่อน `current_user in ('authenticated','anon')` เป็นเท็จเสมอ = **trigger ไม่บล็อกอะไรเลย** (ผู้ใช้ยกสิทธิ์ตัวเองเป็น admin ได้) ; แก้ทันทีด้วย `alter function ... security invoker` แล้วพิสูจน์ด้วย DO block (role + is_test BLOCKED, secdef=f) ; เปิดอยู่ประมาณ 1–2 นาที
- **บทเรียน**: ก่อน `create or replace` ฟังก์ชันเดิม ให้ดู `prosecdef/proconfig` (หรือไฟล์ใน scripts/sql) แล้วคงคุณสมบัติเดิม — อย่าเติม security definer ตามความเคยชิน ; ฟังก์ชันที่ตรวจ `current_user` ต้องเป็น invoker
## 🔑 ลืมรหัสผ่าน: Area / Coach / หัวหน้า Area ส่งคำขอเองได้ (ทาง ก)
- ตาราง `password_reset_requests` เพิ่ม `kind` ('dealer'|'staff'), `profile_id`, `requested_login` ; dealer_code nullable + check ตาม kind ; unique pending ต่อ profile (staff) — dealer เดิมยังใช้ unique pending ต่อร้าน (NULL ไม่ชนกัน)
- `/auth/forgot` มีแท็บ "ร้านค้า / Area–Coach" ; staff กรอกอีเมล @scg.com หรือชื่อผู้ใช้ (`usernameToEmail` lowercase) ; API ตอบ ok เหมือนกันทุกกรณี (ไม่บอกว่ามีบัญชีไหม) ; จับคู่เฉพาะ role area/coach/re/area_head ที่ approved (admin รีเซ็ตทางนี้ไม่ได้)
- Admin เห็นคำขอในหน้า "อนุมัติผู้ใช้" พร้อมป้ายบทบาท ; กดรีเซ็ต -> รหัสชั่วคราว + must_change_password ; ตรวจบทบาทซ้ำตอนรีเซ็ต
- ทดสอบ: ส่งซ้ำ/ตัวพิมพ์ต่างกันได้ 1 แถว, อีเมลไม่มีจริงไม่สร้างแถว, admin รีเซ็ตแล้วรหัสใหม่ใช้ได้/รหัสเก่าใช้ไม่ได้, Coach เรียก API admin = 403, คำขอของร้านค้ายังใช้ได้ ; ลบแถวทดสอบแล้ว
- เทสรีเซ็ตรหัสของ test.coach จริง -> ต้องออกรหัสใหม่ให้ผู้ใช้ (`provision-test-accounts.mjs --apply --only test.coach`, เพิ่ม flag `--only` รอบนี้)- (เพิ่ม) บัญชีร้านแบบทดสอบ: test.he -> 5100895 (HE) / test.scg -> 5102653 (SCG Home) ; unique index `profiles_one_dealer_account_per_store` ยกเว้น `is_test` -> ร้านยังมีบัญชีจริงได้ 1 บัญชี ; ทุก query "บัญชีของร้าน" (`/api/admin/users` 3 จุด, `/api/admin/reset-requests` 2 จุด) ต้อง `.eq("is_test", false)` ไม่งั้น `maybeSingle()` เจอ 2 แถวแล้วพัง (รีเซ็ตรหัสร้านไม่ได้) ; `provision-accounts.mjs` กรอง is_test ออก (สคริปต์นี้ระงับบัญชีร้านเก่าอัตโนมัติ — กันไม่ให้ไประงับบัญชีทดสอบ/สับสน)
## 💬 ติดตามกลุ่ม Line ลูกค้า (`/app/line-groups`) — งาน ROOF SERVICE HE + SCG Home นับต่อลูกค้า
- แหล่ง: งาน = service_sales_lines (ROOF SERVICE, OB/NONRES) ; ลูกค้า/OP = win_contract_all.xlsx (`customer_first/last_name`, `ref_opp`) + CRM `design_intake_lines` (`rudy_id`, `home_id`) ; สถานะกลุ่ม = `*group_register*.xlsx` (job_number RD/OP คั่นจุลภาค) + `เทียบ add bot*.xlsx` (ชีต "ลงทะเบียนกลุ่ม" + "Data")
- `*group_not_register*.xlsx` ใช้จับคู่ไม่ได้ (ไม่มีเลขงาน/ร้าน — ชื่อกลุ่มอิสระ จับชื่อลูกค้าเต็มได้แค่ 4%) ; เลขใบเสนอราคา Q… ไม่มีในระบบไหน -> ไม่นับ (220 แถวในชีต Data)
- ลูกค้าเดียวกัน = union-find ด้วย `H:<home_id>` หรือ `N:<ร้าน>:<ชื่อ normalize>` (ตัดคำนำหน้า/วงเล็บ) ; สถานะลูกค้า = ดีสุดของทุกงาน ; เดือน = งานแรก ; 454 งาน -> 317 ลูกค้า (ต.ค. 69: 41 ราย ลงทะเบียน 19)
- สคริปต์ `scripts/import-line-groups.mjs` (dry-run ค่าเริ่มต้น, `--apply`) คำนวณล่วงหน้าลง `line_tracking_jobs` แบบ batch (insert batch ใหม่แล้วลบ batch เก่า ; insert พัง -> ลบ batch ใหม่ทิ้ง ข้อมูลเดิมอยู่ครบ) ; API อ่าน batch ล่าสุด ; ยังไม่อยู่ใน sync-runner -> งาน Rudy ใหม่ของวันจะขึ้นหลังรันสคริปต์ครั้งถัดไป
- API `/api/line-groups?period=` ขอบเขต: admin/area_head ทุกร้าน, area/coach ร้านที่ดูแล (ตาม customer_dealer) ; ร้านค้า 403 ; ทดสอบ 9/9 (ไม่มีบัญชี Coach ที่ใช้รหัสชั่วคราวได้แล้ว — coach ใช้เส้นทางเดียวกับ area)
- PowerShell: `*> file` ตามด้วยคำสั่งอื่นในบรรทัดเดียวกันบางครั้งไม่รอ process จบ -> "file is being used by another process" ; ใช้ `cmd /c "... > log 2>&1 & echo X=%ERRORLEVEL% >> log"` แทน- (ปรับ พ.ย. 69) ผู้ใช้ยืนยัน: นับเฉพาะ `H7 = B2C` (คอลัมน์ `B2BB2C` ใช้ไม่ได้ — ค่าเป็น None/ว่างทั้งหมด ; B2B ที่ตัด = METAL ROOF B2B 14 งาน) ; กติกาชื่อ `norm()` = ตัดวงเล็บ + คำบอกประเภทงาน (รอบบน/ล่าง, หลังที่ N, แปลง…, Truss, ค่าแรงมุง, โรงจอดรถ ฯลฯ) + คำนำหน้า แล้วต่อท้ายด้วย "ชื่อต้นเจ้าของบ้าน" จาก "คุณ…" ในวงเล็บ -> บริษัทเดียวกันหลายแปลง = รวม, บริษัทเดียวกันแต่คนละเจ้าของบ้าน = แยก ; เดิม (ตัดวงเล็บอย่างเดียว) ทั้งรวมคนละบ้านเข้ากัน และแยกบ้านเดียวกันที่มีคำต่อท้าย ; ผล 440 งาน -> 304 ลูกค้า ; `--debug` พิมพ์ชื่อที่ถูกรวมไว้ตรวจ
- ตาราง `line_tracking_jobs` ถูก production อ่านตรง -> รัน `--apply` แล้วผลขึ้นแอปทันที ไม่ต้อง deploy
### กลุ่ม Line: อัปโหลดในศูนย์ข้อมูล + คำนวณบนเซิร์ฟเวอร์ (ไม่พึ่งไฟล์ในเครื่อง)
- ย้ายตรรกะไป `src/lib/server/line-groups-compute.ts` (ไม่มี import `@/`) ใช้ทั้ง API และสคริปต์ — สคริปต์ .mjs import ไฟล์ .ts ตรง ๆ ได้ (`../src/lib/server/line-groups-compute.ts`, Node 24 strip types)
- ข้อมูลต้นทางเก็บใน DB: `rudy_job_customers` (ชื่อลูกค้า/ประเภท/จังหวัด/ref_opp/H7 ของงานกลุ่มหลังคา H3 ROOF SYSTEM/METAL ROOF ~20k งาน, sync แบบ diff + guard 30%) และ `line_group_entries` (แถวจากไฟล์กลุ่ม Line ; ชื่อไฟล์เดิม = แทนที่: insert ใหม่ก่อน แล้วลบแถวเดิมที่ id <= max ก่อน insert)
- ตรวจไฟล์จาก "หัวคอลัมน์" ไม่ใช่ชื่อไฟล์: group_name+job_number (มี Register = ชีตลงทะเบียนกลุ่ม, ไม่มี = ลงทะเบียนทั้งหมด) / Job+Add Bot+Register (Data) ; ไฟล์ที่ job_number ว่างทั้งชีต (group_not_register) = error
- API `/api/admin/uploads/line-groups` (admin): GET / preview / apply / remove / recompute ; preview คำนวณด้วยชุดใหม่ในหน่วยความจำโดยไม่เขียน ; apply เขียนผลคำนวณก่อนแล้วค่อยแทนที่แถวไฟล์ ; หน้า UI = แท็บ "กลุ่ม Line" ในศูนย์ข้อมูล
- sync-runner job `line-groups` (sharepoint, ไฟล์ win_contract_all เดียวกับ lhs, อยู่หลัง lhs) = `import-line-groups.mjs --apply --win` -> งาน Rudy ใหม่ขึ้นหน้า "ติดตามกลุ่ม Line" อัตโนมัติ ; `data_center_summary` เพิ่มแหล่ง line-groups (คงคุณสมบัติ definer/search_path/สิทธิ์ service_role เดิม — ตรวจ prosecdef ก่อนและหลัง)
- ❌ เกณฑ์ความยาวชื่อตอนเขียนใหม่ใช้ "ชื่อไม่รวมเจ้าของบ้าน ≥ 3" -> ชื่อสั้น เช่น "ธน (บ้านคุณสันติสุข)" ไม่ถูกรวม (ลูกค้า 304 -> 307) ; ✅ กลับไปใช้ "key ทั้งหมด ≥ 4" ตามเดิม (306 = +1 งานใหม่ + 1 รายที่เดิมรวมผ่าน ref_opp ของงานกลุ่มอื่น) — เวลาย้ายโค้ดให้เทียบผลลัพธ์กับของเดิมก่อนบันทึก
- ❌ `data_uploads.status` มี check (applied/cancelled/failed) — insert 'removed' ล้มเงียบ (supabase-js คืน error ไม่ throw) ; ✅ ใช้ applied + message
- ทดสอบ 11/11: preview ไม่เขียน, apply ทำให้งานเป็นลงทะเบียน, อัปโหลดชื่อซ้ำ = แทนที่, ไฟล์ not_register ถูกปฏิเสธ, ลบไฟล์แล้วกลับเป็นเดิม, recompute ได้ผลเท่าเดิม, Area 403 ; ลบ log ทดสอบใน data_uploads แล้ว
### กลุ่ม Line: เพิ่มงาน BA เป็นฐาน (พ.ย. 69)
- เลขใบเสนอราคา Q… ในไฟล์กลุ่ม Line = `ba_service_sales_lines.job_code` (236 เลข เจอใน BA 227) — ก่อนหน้านี้คิดว่า "จับคู่ไม่ได้" เพราะไม่ได้เทียบกับ BA ; บทเรียน: เลขที่ "ไม่มีในระบบ" ให้ลองเทียบทุกตารางที่มีเลขงานก่อนสรุป
- ผู้ใช้ยืนยัน: BA เฉพาะ group3 ROOF SERVICE (Roofing B2C / Roof Truss B2C / Metal Roof) + เฉพาะงานติดตั้ง `type_of_job = I` (S = สำรวจ ไม่นับ) ; ลูกค้าซ้ำ BA กับ Rudy รวมด้วยร้าน + ชื่อ ; แสดงปนกันพร้อมป้าย BA / Rudy (`line_tracking_jobs.source`)
- งานหลังคาใน BA เกือบหายไปตั้งแต่ ส.ค. 69 (ย้ายไป Rudy) -> BA ช่วยเติม มี.ค.–ก.ค.
- `normName`: ร้านมักใส่ชื่อร้านตัวเองแล้วใส่ลูกค้าจริงในวงเล็บ ("พัฒนาดีโฮมมาร์ท (บจก.ทูพีเฮ้า)") -> ถ้าวงเล็บมี บจก/บริษัท/หจก ใช้ข้อความในวงเล็บเป็นชื่อลูกค้า (ไม่งั้นงานคนละลูกค้าของร้านเดียวกันถูกรวม)
- ผล: 713 งาน (Rudy 441 + BA 272) -> 510 ลูกค้า ลงทะเบียน 110 ; ต.ค. 69 จาก 41/19 เป็น 38/17 เพราะลูกค้าที่มีงาน BA เดือนก่อนหน้าถูกนับในเดือนของงานแรก
---

## ⏱ ศูนย์ข้อมูล "statement timeout" + KPI refresh พังเงียบตั้งแต่ 12 พ.ย. 69

**อาการ**: หน้า `/app/data-center` ขึ้น "โหลดข้อมูลไม่สำเร็จ: canceling statement due to statement timeout"
**สาเหตุ**: `data_center_summary()` ใช้ 12.7s (นับ product_sales_lines ~250k แถว + heap fetch เพราะ visibility map ไม่สด) เกิน `statement_timeout` 8s ของ role authenticator (PostgREST)
**แก้**:
1. `vacuum (analyze)` ตารางใหญ่ + ตั้ง autovacuum scale factor 0.02 ; นับ DI/Odoo จาก `product_sales_monthly` ; max วันที่ใช้ `order by ... desc limit 1`
2. ตาราง `data_center_cache` (id=1) + pg_cron `refresh-data-center-cache` ทุก 5 นาที ; API อ่าน cache (~0.3s) ; `?live=1` (ปุ่มโหลดใหม่) ลองสดก่อน (~7.5s) พังแล้วใช้ cache ; ตอบ `cachedAt`
3. ไม่เพิ่ม statement_timeout (เป็นค่าระดับ role กระทบทุก request)

**บั๊กที่เจอระหว่างทาง**: `refresh_kpi_actuals` มี `delete from product_sales_monthly;` (ไม่มี WHERE) → ผ่าน PostgREST โดน pg-safeupdate "DELETE requires a WHERE clause" → ตารางสรุปยอดขายสินค้า/KPI ค้างตั้งแต่ ~12 พ.ย. (พ.ย. แสดง 60.2M จริง 98.2M) ; log sync เขียน "refresh kpi ไม่สำเร็จ" แต่ไม่มีใครเห็น → แก้เป็น `delete ... where true` + pg_cron `refresh-kpi-when-changed` ทุก 5 นาที (รันเฉพาะเมื่อ n_tup_ins+upd+del ของตารางต้นทางเปลี่ยน) เพราะเรียกผ่าน PostgREST ยังเกิน 8s

**บทเรียน**: (1) ฟังก์ชันที่เรียกผ่าน PostgREST ห้าม `DELETE`/`UPDATE` ทั้งตารางแบบไม่มี WHERE ; (2) งานหนัก (>2-3s) ให้ไปรันใน pg_cron แล้วให้ API อ่านผลที่เก็บไว้ ; (3) error ใน summary ของ sync ที่ไม่ทำให้ exit ≠ 0 ต้องมีคนเห็น — ตรวจ sync_runs เป็นระยะ ; (4) ทดสอบหน้า admin ต้องหาบัญชีที่ role = admin จริง (บัญชีแรกในไฟล์ Admin Team ได้ 403)
---

## 👤 บัญชีพนักงานขาย SE รายคน (BOQ เฟส 1, 18 พ.ย. 69)

- 61 SE (position se, active, ร้าน active 40 ร้าน) ; ชื่อผู้ใช้ = รหัสพนักงาน (SR0067 -> sr0067@retail-comm.local) ; สคริปต์ `scripts/provision-se-accounts.mjs` (ข้ามคนที่มีบัญชีแล้ว, `--reset` = ออกรหัสใหม่) ; ไฟล์แจก `commission-app/accounts-20261118/SE/Area_<ชื่อ>/<ร้าน>.xlsx`
- **ร้านของพนักงานมาจาก `sale_reps` ตอน login** (auth-context role sales) ไม่ใช่ profiles.dealer_code -> ย้ายร้านแล้วตามทันที ; พักงาน (is_active=false) = เข้าไม่ได้
- session เดิม `isSales` ต้องมี `empId` (employees เดโม) -> บัญชีจริงมีแค่ repCode ต้องรับทั้งสองแบบ ; loginWithEmail / restoreSession / bridge ต้องมีทาง sales (เรียก /api/me เอา repCode + dealerCode)
- ลืมรหัส: แท็บ "พนักงาน / Area / Coach" ใช้ชื่อผู้ใช้ SR#### ; API public/admin reset + admin users ต้องเพิ่ม "sales" ในชุด role รายคนทุกจุด
- ทดสอบด้วย `test.se` (is_test, ผูก SR0067): /api/me ได้ร้าน 5100895 ; ขอ repCode คนอื่น/ร้านอื่น ถูกบังคับเป็นของตัวเอง ; product-sales รายคนช้า 3.8-6.8 วินาที (เดิม ยังไม่แก้)
- ⚠️ ต้อง deploy โค้ดก่อนแจกรหัส — production เดิมไม่รู้จัก login พนักงานจริง
---

## 📐 BOQ DECAAR เฟส 2-3 (ฟอร์ม + Flow ห้องแบบ + ใบเสนอราคา/Win-Loss) — 18 พ.ย. 69

- ตาราง `boq_*` + `business_holidays` (SQL: `scripts/sql/boq-phase2.sql`) RLS เปิดไม่มี policy = ผ่าน API service-role เท่านั้น ; เลขที่ `boq_next_no()` = BOQ-YYMM-NNNN (atomic ด้วย counter table)
- รับงาน "คนแรกได้": `update ... where status='waiting' and designer_id is null` คำสั่งเดียว — ทดสอบกด 2 คนพร้อมกันได้ 200 + 409
- ไฟล์: bucket private `boq-files` 50MB ; client ขอ signed upload URL จาก `/api/boq/upload` แล้ว `uploadToSignedUrl` ตรงเข้า Storage (ไม่ผ่าน Vercel 4.5MB) ; ไฟล์ตอนสร้างคำขออยู่ `tmp/<userId>/` แล้ว API `move` ไป `req/<id>/<kind>/` (ย้ายไม่ได้ = ไม่ได้อัปโหลดจริง) ; เปิดไฟล์ผ่าน `/api/boq/file?id=` -> signed URL 5 นาที
- **Storage key ใช้ ASCII เท่านั้น** (ชื่อไทยเก็บใน `boq_files.name`)
- **บัญชีทดสอบแยกข้อมูล**: `boq_requests.is_test` ; ทุกบทบาทยกเว้น admin เห็นเฉพาะ is_test ตรงกับตัวเอง + แจ้งเตือนห้องแบบเฉพาะกลุ่มเดียวกัน — กันห้องแบบทดสอบรับงานจริง
- เปิดใช้: env `BOQ_ENABLED=1` (server) ; ก่อนเปิดพนักงานจริงสร้างคำขอไม่ได้/ไม่เห็นการ์ด แต่บัญชีทดสอบใช้ได้
- SLA = 17:00 ของวันทำการที่ 3/5 (BOQ / BOQ+3D) ข้ามเสาร์-อาทิตย์ + `business_holidays` (ยังว่าง รอปฏิทินวันหยุดจากผู้ใช้)
- ถ่ายภาพหน้าจอจริงด้วยบัญชีทดสอบ: Edge headless + CDP (`Network.setCookie` sb-<ref>-auth-token แล้วเปิด `/auth/bridge`) — ต้องตั้ง must_change_password=false ให้บัญชีทดสอบก่อน ไม่งั้นติดหน้าเปลี่ยนรหัส ; PowerShell ตัดเครื่องหมายคำพูดใน JSON argument -> ส่งผ่านไฟล์
- ⚠️ ก่อนเปิดจริง: ลบคำขอทดสอบ/ไฟล์ใน `req/<id>` + รีเซ็ต `boq_counters` (ทดสอบใช้เลข 0001-0003 ไปแล้ว)
### BOQ DECAAR — สถานะ go-live (18 พ.ย. 69)
- ขึ้น production แล้ว (`c690d0b`) ; ลบงานทดสอบ 3 งาน + ไฟล์ใน bucket + รีเซ็ต `boq_counters` -> คำขอจริงเริ่ม BOQ-2611-0001
- เปิดใช้ = ตั้ง `BOQ_ENABLED=1` ใน Vercel แล้ว Redeploy (ผู้ใช้ทำเอง) ; ไฟล์แจกรหัส `commission-app/accounts-20261118/SE/Area_*/` (61 SE) + `BOQ_Team.xlsx` (ห้องแบบ 3 + Marketing 1)
- รู้แล้ว: ส่ง BOQ ไม่ผ่าน validation (เช่น ไม่แนบ 3D) ทิ้งไฟล์ที่อัปโหลดแล้วค้างใน `req/<id>/` (ไม่มีแถวใน boq_files) — ควรทำงานล้างไฟล์กำพร้าภายหลัง ; ไฟล์ใน `tmp/` ที่ไม่ได้ส่งคำขอก็ค้างเช่นกัน
---

## 🔑 เปลี่ยนรหัสผ่านครั้งแรกแล้ว "ล็อกอินอยู่แต่ข้อมูลว่าง" (Area แดงเห็น "ดูแล 0 ร้าน") — 19 พ.ย. 69

**อาการ**: หลังตั้งรหัสใหม่ หน้าแรก Area ขึ้น "ดูแล 0 ร้าน" ทั้งที่ DB มี assignment 9 ร้าน
**สาเหตุ**: `/api/account/password` ใช้ `auth.admin.updateUserById(password)` -> Supabase **ยกเลิกทุก session ของผู้ใช้ (รวมเครื่องที่กำลังใช้)** ; refresh token ใช้ไม่ได้ ("Refresh Token Not Found") -> ทุก API ได้ 401 แต่ sessionStorage ยังบอกว่าล็อกอิน -> หน้าจอ render ได้ แต่ fetch ร้าน error แล้ว `catch -> setStores([])` เลยโชว์ 0 (ซ่อน error)
**แก้**: หลังเปลี่ยนรหัส server เรียก `signInWithPassword` ด้วยรหัสใหม่ทันที (cookie session ใหม่ไปกับ response) + หน้าเปลี่ยนรหัสโหลดหน้าใหม่ทั้งหน้า (`window.location.replace`) ให้ browser client อ่าน cookie ใหม่ ; ถ้า re-login ไม่ได้ -> logout ให้เข้าใหม่ ; area-home error = ไม่โชว์ 0 (ใช้จำนวนจาก session)
**กระทบ**: ทุกคนที่เปลี่ยนรหัสครั้งแรก (ร้าน/Area/Coach/SE/ห้องแบบ/Marketing) จนกว่าจะ logout แล้ว login ใหม่
**บทเรียน**: (1) admin API เปลี่ยนรหัส = logout ทุกเครื่อง ต้องออก session ใหม่ให้เครื่องปัจจุบันเสมอ ; (2) อย่า `catch -> []` เงียบ ๆ กับข้อมูลที่ใช้แสดงตัวเลข — ผู้ใช้เห็น 0 แทนที่จะรู้ว่าโหลดไม่ได้ ; (3) ทดสอบ flow เปลี่ยนรหัสด้วยการเรียก API ต่อ "ด้วย cookie เดิม" ไม่ใช่ login ใหม่
---

## 🏪 Area เลือกร้านได้ แต่หน้ารายละเอียดว่าง — RLS ของ dealers (19 พ.ย. 69)

**อาการ**: Area แดงเห็นรายชื่อร้านให้เลือก (มาจาก `/api/employees` ผ่าน service role) แต่เข้าไปดูหน้าในของร้านแล้วไม่มีข้อมูล
**สาเหตุ**: `session.dealer` สร้างจาก `dealerByCode()` ซึ่งอ่านตาราง `dealers` ที่โหลดฝั่งเบราว์เซอร์ (`dataset.ts`) — policy เดิม `is_anon_demo() or is_admin() or code = my_dealer_code()` -> บัญชี Area จริงอ่านได้ 0 ร้าน (my_dealer_code ของ Area = null) -> `session.dealer = EMPTY_DEALER` -> หน้าย่อยส่ง dealerCode ว่าง (API ตอบ 403 เพราะ Area มีหลายร้าน) และ model ว่างทำให้บางหน้า (Back Margin) เด้งกลับ ; ตอนเดโมไม่เจอเพราะใช้ session anonymous (`is_anon_demo`)
**แก้**: helper `my_area_dealer_codes()` (security definer, grant authenticated — เป็น helper ของ RLS) + เพิ่มใน policy: Area/Coach/RE = ร้านใน assignment, หัวหน้า Area = ทุกร้านที่มี Area, พนักงานขาย = ร้านจาก sale_reps (SQL `scripts/sql/dealers-read-scope.sql`) — แก้ที่ DB อย่างเดียว ไม่ต้อง deploy
**ตรวจ**: test.area อ่านได้ 9 ร้าน, test.se 1 ร้าน, designer/ไม่ login 0 ; เปิดหน้าหลัก/LHS Discount/Back Margin/ยอดขายงานบริการ ของร้าน 5100014 บน production ข้อมูลขึ้นครบ ไม่มี API error
**บทเรียน**: API ผ่าน service role ทำงานถูก แต่หน้าจอยังพึ่งตารางที่อ่านด้วย RLS ฝั่งเบราว์เซอร์ — ทดสอบบทบาทใหม่ต้องเปิดหน้าจอจริงด้วย session จริง (ไม่ใช่แค่ยิง API) และเช็ค RLS ของตารางที่ dataset.ts โหลด

---

## 💸 LHS Commission -> sync อัตโนมัติจาก SharePoint (`RSS  System - commission`) (20 พ.ย. 69)

- สคริปต์ใหม่ `scripts/sync-lhs-commission.mjs --kind he|scghome` (dry-run ค่าเริ่มต้น) แทน import-lhs-commission/import-lhs-scghome ; ไฟล์สะสมทั้งปี -> แทนที่ทั้งชุดของ kind นั้น (insert ใหม่ก่อน แล้วลบชุดเดิม) + guard ลด >30% exit 2 ; เติม rep_code ในตัว (vendor_code -> sale_reps.netsuite_id) ไม่ต้องรัน backfill
- HE (`summaryData_HousingExpert_2026.xlsx` ชีต summarry_HEcommission) ตรงกับข้อมูลเดิม 149/149 -> เพิ่มเป็น job `lhs-commission-he` ในกลุ่ม sharepoint
- SCG Home (`summaryData_SCGHome_2026.xlsx` ชีต rawData) โครงสร้างใหม่ ก.พ.-ต.ค. 179 แถว (เดิม 20 แถว) ; **W/H Tax / Payment ในไฟล์เป็นยอดรวมต่อใบสำคัญจ่าย ซ้ำทุกแถวของคนเดียวกัน ห้าม sum** -> คำนวณ 3%/97% รายแถว ; 112 แถว (ก.พ.-เม.ย., ก.ค.-ส.ค.) ไม่มี Vendor Code -> ผู้ใช้เลือกให้นับทั้งหมด (ร้านเห็นยอด, พนักงานรายคนไม่เห็น) ; เปิด job `lhs-commission-scghome` แล้ว (179 แถว ฿169,609.18) ; SO No ซ้ำได้ (คนละ Document Number = งวดต่างกัน) ไม่ใช่ข้อมูลซ้ำ
- ❌ `sale_reps` ไม่มีคอลัมน์ `id` (PK = rep_code) -> pageAll ต้อง order ด้วย rep_code

---

## 🧱 BOQ DECAAR: dropdown 18 กลุ่ม (boq_products.menu) — 20 พ.ย. 69

- Marketing ส่งรายการกลุ่มสินค้าใหม่ 18 กลุ่ม -> `boq_products.menu` + `menu_sort` ; `import-boq-products.mjs` อ่าน**ทุก sheet** (เดิมเฉพาะชื่อมี DECAAR ทำให้ไม้ผนัง NEX / เคมิว / ไม้เชิงชาย / MTO ตกหล่น) แล้วจัดกลุ่มด้วย MENUS ในสคริปต์ ; อุปกรณ์/สี และสินค้านอก 18 กลุ่ม -> is_active=false
- ผล: 276 SKU ใน 18 กลุ่ม (เพิ่มใหม่ 83 รวม MTO 25), ซ่อน 97 (Fret Work, Fence, ผนังตกแต่ง, บังใบรุ่นอื่น ฯลฯ) ; backup `bk_20261120_boq_products`
- ⚠️ ซ่อนสินค้าที่คำขอเก่าใช้อยู่ -> `validatePoints` เดิมรับเฉพาะ is_active ทำให้แก้คำขอเก่าไม่ได้ ; แก้ให้รับรหัสที่คำขอนั้นมีอยู่เดิม (keepCodes) และ picker ในหน้าแก้ไขรวมสินค้าเดิมไว้ในกลุ่ม "สินค้าเดิมของคำขอนี้"
- picker ใหม่ 2 ขั้น: เลือกกลุ่ม (select) -> เลือกรุ่น/สีในกลุ่ม (ค้นหาโผล่เมื่อ >8 รายการ)
- ไฟล์ตรวจ mapping ทุก SKU: `commission-app/แบบฟอร์มonline/Maketing/น้องเมย์ 11.2026/BOQ_Dropdown_Mapping.xlsx` (สร้างซ้ำได้ด้วย `--report <file>`)

---

## 🖥️ หน้าจอกว้าง (โน้ตบุ๊ก) — เริ่มที่ BOQ (23 พ.ย. 69)

- `src/components/commission/app-main.tsx`: `WIDE_PREFIXES` (ตอนนี้ `/app/boq`) -> จอ lg ขยายถึง 1280px + `DesktopSidebar` (fixed ซ้าย w-60) ; หน้าอื่นยัง max-w-md ; `BottomNav` ซ่อน `lg:hidden` เฉพาะหน้ากว้าง ; เพิ่มหน้าใหม่ = เพิ่ม prefix หลังปรับ layout หน้านั้นแล้ว
- รายละเอียด 2 คอลัมน์โดยไม่ทำลายลำดับบนมือถือ: parent `flex flex-col lg:grid`, คอลัมน์ซ้าย/ขวาเป็น `contents lg:flex` แล้วให้ลูกแต่ละกล่องมี `order-N lg:order-none`
- จับภาพหน้าจอแบบ login จริง: signInWithPassword (anon key) -> cookie `sb-<ref>-auth-token` = `base64-` + base64url(session) (แบ่ง `.0/.1` ถ้า >3180 ตัว) -> Edge `--remote-debugging-port` + CDP `Network.setCookie` -> `/auth/bridge` แล้วค่อยไปหน้าเป้าหมาย ; ❌ รันผ่าน `cmd /c` แล้วค้างจน timeout เพราะ Edge ลูกยังถือ stdio -> ปิดเฉพาะ process ที่ CommandLine มี `edge-shot-` ; ❌ อย่า dump แถวไฟล์บัญชีทดสอบทั้งแถว (รหัสผ่านโผล่ใน log) ให้ mask ทุกคอลัมน์ที่ไม่ใช่หัวตาราง
---

## 🧪 Mock CRM (`/mock/crm`) — สคริปต์แก้ไฟล์ด้วย PowerShell ทำไฟล์เสีย + dev server 500 (24 พ.ย. 69)

- ❌ ใช้ `[IO.File]::ReadAllText` + `.Replace("`n...", ...)` ผ่านฟังก์ชัน `Fix` เพื่อตัดบรรทัด `export` ที่เกิน -> ไฟล์ 2 ไฟล์ (`crm-views.tsx`, `crm-mock-screen.tsx`) ขึ้นบรรทัดใหม่ทั้งไฟล์ถูกแทนด้วยตัว `e` (เหลือ 1 บรรทัด) -> Turbopack `Parsing ecmascript source code failed` ทุกหน้า /mock/* ตอบ 500 ; ผล `tsc`/`eslint` ที่ "ว่างเปล่า" ก่อนหน้านั้นไม่ได้แปลว่าผ่าน (ไม่มี exit code ให้ดู)
- ✅ แก้ไฟล์ด้วย `str_replace` ทีละจุดเสมอ ห้ามใช้ string replace ที่มี backtick-n ใน PowerShell ; ถ้าเสียแล้วเขียนไฟล์ใหม่ด้วย `fs_write`
- ✅ ตรวจ tsc/eslint ต้องดู exit code จริง: `$o = & node node_modules/typescript/bin/tsc --noEmit 2>&1 | Out-String; "exit=$LASTEXITCODE"` (`cmd /c "... & echo %ERRORLEVEL% >> log"` ไม่ได้ผลในเครื่องนี้)
- ✅ ดู log dev server ด้วย `get_process_output` เมื่อหน้าตอบ 500 ; รีสตาร์ต dev ต้องหยุด process เดิม -> ลบ `.next` -> start ใหม่ผ่าน `control_pwsh_process`
- ถ่ายภาพหน้า mock (ไม่ต้อง login): `msedge --headless=new --screenshot=... --virtual-time-budget=6000` ทีละภาพ ใช้ `--user-data-dir` แยกต่อภาพ ; ภาพบางรอบไม่ออกในรอบแรก ให้รันซ้ำเฉพาะที่ขาด
### กลุ่ม Line (bot sentiment) จาก Google Drive -> sync อัตโนมัติ (23 พ.ย. 69)
- โฟลเดอร์ Drive แชร์แบบทุกคนที่มีลิงก์ -> อ่านรายชื่อไฟล์จาก `https://drive.google.com/embeddedfolderview?id=<folder>` (regex `file/d/<id>` + `flip-entry-title`) แล้วโหลดด้วย `uc?export=download&id=` (ไฟล์เล็ก ไม่มีหน้ายืนยัน) ; ตรวจ 2 ไบต์แรก `PK` ว่าเป็น xlsx จริง ; หน้า embeddedfolderview ไม่ใช่ API ทางการ ถ้า Google เปลี่ยนหน้าเว็บสคริปต์จะหยุดพร้อมข้อความ (ไม่ลบข้อมูล)
- ชื่อไฟล์ใน Drive เปลี่ยนตามช่วงวันที่ -> บันทึกเป็นชื่อคงที่ `gdrive_group_<kind>.xlsx` เพราะ `line_group_entries` แทนที่ตามชื่อไฟล์ (ใช้ชื่อเดิมจาก Drive = ชุดซ้ำสะสมทุกครั้งที่อัปเดต)
- ❌ ไฟล์ใหม่มีวันที่ `2026-11-20 04:13:46` แต่ `mdy()` อ่านแค่ `m/d/yy` -> group_created เป็น null, "ข้อมูลกลุ่มล่าสุด" ค้างที่ 14 พ.ย. -> ✅ รองรับ ISO ด้วย
- สคริปต์ `scripts/sync-line-groups-gdrive.mjs` (job `line-groups-gdrive` กลุ่ม gsheet) เทียบ sha256 เอง ไม่เปลี่ยน = ไม่นำเข้า ; env `LINE_GROUPS_GDRIVE_FOLDER_ID` ใน .env เครื่องที่รัน sync
- ⚠ ชื่อกลุ่มมีชื่อลูกค้า + โฟลเดอร์เปิดแบบลิงก์สาธารณะ -> ควรเปลี่ยนเป็น Google service account ภายหลัง (เหมือนข้อสังเกตของ Google Sheet BA)

## 🧪 Mock CRM v3 — ปรับตามโค้ดต้นแบบทีม JV + คำชี้แจงทีมขาย (24 พ.ย. 69)

- ✅ มัดจำมี 2 แบบตามโมเดล: SCG Home = คงที่ 30,000 บาท (ตรงกับ `prepDiscount` ในโค้ดต้นแบบ = ส่วนลดค่าเตรียมการในใบเสนอราคาละเอียด) ; Housing Expert = 30% ของราคา ; ลูกค้า HBD ไม่มีมัดจำ ; ค่า `depositTotal: 10000` ในโค้ดต้นแบบไม่ใช่มัดจำของสองโมเดลนี้
- ✅ SLA ติดต่อ Lead ตามช่องทาง (Walk-in 2 / Contact Center, LINE OA 4 / Home Online, Dealer Referral 24 ชม.) และกฎติดต่อไม่ได้ 3 ครั้ง = Loss ตามต้นแบบ
- ❌ **เข้าใจผิด**: เคยตีความว่า "ทีมถอดแบบ" ในต้นแบบ = ห้องแบบ แล้วสร้างการ์ดถอดแบบรายหมวดให้ห้องแบบ → ✅ ผู้ใช้แก้: ถอดแบบงาน Roof Installation เป็นงานของ **ทีมขาย** ; ห้องแบบทำเฉพาะขีดแนวอะเส + แบบทรัส + Cutting List แล้วส่งผลให้ทีมขายใช้ถอดแบบต่อ → ก่อนสร้างฟีเจอร์ตามคำตอบ "ใช่" ให้ทวนคำถามสั้น ๆ ว่าเข้าใจตรงกันหรือไม่ (คำตอบ "ใช่" กับคำถามที่มีหลายนัยอาจหมายคนละอย่าง)
- ✅ แก้ไฟล์หลายจุดด้วยสคริปต์ node ที่ตรวจ "ต้องเจอข้อความเดิมพอดี 1 จุด" ก่อนแทนที่ (และแปลง CRLF↔LF) — สคริปต์ที่ตรวจไม่ผ่านจะหยุดก่อนเขียนไฟล์ ไม่ทำให้ไฟล์เสียเหมือนการ replace ด้วย PowerShell ; ไฟล์ที่ `fs_write` สร้างบน Windows เป็น CRLF- (23 พ.ย. 69) ติดตามกลุ่ม Line เพิ่ม Roof Reno **เฉพาะงานเปลี่ยนหลังคา**: Rudy group3 Qchang + H5 `REROOF` / BA group3 Qchang + service_group `Re-Roof` (ค่าคงที่ RUDY_REROOF / BA_REROOF ใน line-groups-compute.ts) ; Roof Repair/Repaint/Top up/Renew ไม่นับ ; `import-line-groups.mjs --win` ต้องดึงลูกค้าของงาน H5 REROOF ด้วย (H3 เป็น HOME RENOVATION SYSTEM ไม่ใช่ ROOF SYSTEM) ไม่งั้นขึ้น 'ยังไม่มีข้อมูลลูกค้า' ; หน้าจอ/CSV แสดงกลุ่ม Solution ผ่าน `jobTypeText()` / `solutionLabel()`

---

## 📝 ข้อสอบ Competency SE (`/app/exam`) — นำเข้าจาก Excel + ระบบสอบ (23 พ.ย. 69)

- ไฟล์ `commission-app/ข้อสอบ Com/ชุดข้อสอบ SE New Comer_Up Level.xlsx` 18 ชีต ~240 ข้อ แต่ **แต่ละชีตจัดรูปแบบคนละแบบ** (ข้อ+ตัวเลือกบรรทัดละข้อ / ตัวเลข+ข้อความ / ก.ข.ค.ง. / A: B: C: / ตาราง 4 คอลัมน์) -> ตัวอ่าน `scripts/lib/exam-parse.mjs` แยกกลยุทธ์ตามชีต ; **เฉลย = สีพื้นเซลล์** (เขียว 70AD47 / เหลือง) ที่แถวเดียวกับตัวเลือกที่ถูก (เซลล์สีมักว่าง ต้องอ่านด้วย `cellStyles:true` และนับเซลล์ที่ไม่มีค่าด้วย) ; ชีต Proactive ไม่มีสี แต่ซ้ำข้อความตัวเลือกที่ถูกไว้ท้ายข้อ ; ชีต safety ไม่มีเฉลยเลย
- ผลนำเข้า: 240 ข้อ ใช้ได้ 220 ข้อ ; ที่ปิดไว้ (`exam_questions.is_active=false` + `problem`): Metal ข้อ 3 ไม่มีสีเฉลย, Product roof ข้อ 5-7 มีแค่ตัวเลือกที่ถูก, Roof Smart ข้อ 1-6 ตัวเลือกเป็นรูปไอคอน, safety ทั้ง 10 ข้อไม่มีเฉลย -> หัวข้อ Safety ยังไม่ถูกนับเป็นหัวข้อสอบ (ผ่านครบ = 17 หัวข้อ) ; แก้ไฟล์แล้วรัน `node scripts/import-exam-questions.mjs --apply` ใหม่ได้ **ก่อนมีคนสอบ** (มี attempt แล้วสคริปต์ปฏิเสธ เพราะคำตอบอ้าง id ตัวเลือก)
- รูปในข้อ: ผูกกับข้อด้วยแถวที่ `xdr:pic` วางอยู่ (anchor) ต้อง parse ทีละ `<xdr:twoCellAnchor>` — regex ข้าม anchor จะผูกรูปผิดแถวเมื่อมี shape ว่างปน ; อัปโหลดเข้า bucket public `exam-images` (emf แสดงบนเบราว์เซอร์ไม่ได้ ข้าม)
- ชีต "บ้านใหม่" คอลัมน์เลื่อน: แถวคำถาม = A เลขข้อ, B ข้อความ ; แถวตัวเลือก = B เลขข้อ, C ข้อความ — เลขข้อในไฟล์ซ้ำ/ข้าม (มี "8" สองครั้ง) ใช้ลำดับของเราเอง ; ครั้งแรกอ่านผิดคอลัมน์ได้ 10/25 ข้อและเฉลย "ไม่ตรงกัน" ทั้งที่ข้อมูลถูก (ตรวจ conflict ระหว่างสีกับบรรทัด "ตอบ n" ช่วยจับได้)
- แยกตัวเลือกจากข้อความ "1. xxx 2. yyy" (Roof Smart) ต้องหาตามลำดับ 1 -> 2 -> 3 และไม่ให้ชนทศนิยม (`(?<![\d.])2\.(?!\d)`) ไม่งั้น "1.50 ม." ถูกตัดเป็นข้อ
- **ห้ามส่งเฉลยไปเบราว์เซอร์**: API start ส่งเฉพาะ id/ข้อความตัวเลือก ลำดับสุ่มต่อการสอบ (เก็บใน `option_order`) ; ตรวจคะแนนที่ server (ข้อ multi ต้องเลือกครบชุดที่ถูกพอดี) ; ผลสอบส่งแค่ คะแนน/%/ผ่าน ไม่มีเฉลย (ผู้ใช้สั่ง "ไม่เห็น")
- กติกาที่ผู้ใช้กำหนด: SE ทุกคนทุกโมเดล, สอบทุกข้อ, เดดไลน์ระดับรอบ, ผ่าน 80% ต่อหัวข้อ สอบซ้ำไม่จำกัด, สรุป "จำนวนครั้งที่สอบ / จำนวนครั้งที่สอบผ่าน / ผ่านครั้งแรกที่ครั้งที่" (RPC `exam_progress` คืน jsonb ก้อนเดียว หลบลิมิต 1,000 แถวของ PostgREST) ; หลังเลยเดดไลน์ยังสอบได้จนกว่า admin ปิดรอบ (ติดป้าย "เลยกำหนด") ; หัวข้อที่ผ่านแล้วสอบซ้ำไม่ได้ (409)
- บัญชีทดสอบ: attempt ติด `is_test` และรายงานของ admin/Area ไม่นับ (ดูได้ด้วย `?includeTest=1` เฉพาะ admin) ; ก่อนตั้ง `EXAM_ENABLED=1` พนักงานขายจริงยังไม่เห็นการ์ด/ใช้ API ไม่ได้ (บัญชีทดสอบ/ผู้ดูแลใช้ได้) ; cron `/api/cron/exam-reminders` เตือน 7/3/1/0 วัน + ทุกวันจันทร์หลังเลยกำหนด ส่งเมื่อ EXAM_ENABLED=1 เท่านั้น
- ❌ `route.ts` ห้าม export ฟังก์ชันอื่นนอกจาก handler (`export async function buildAttemptView` ใน route ทำให้ Next ไม่ยอม) -> ย้ายไป `src/lib/server/exam.ts`
- ❌ แก้หลายไฟล์ด้วยฟังก์ชัน PowerShell ที่รับ array-of-pairs: `@(,@(a,b),@(c,d))` แบนเป็นคู่เดียวทำให้ pattern ผิด และบางไฟล์ "ok" แต่ไม่ถูกเขียนจริง ; ✅ ใช้ `str_replace` ทีละจุด แล้ว `Select-String` ยืนยันว่ามีบรรทัดที่เพิ่มจริงก่อนไปต่อ (และอย่าเขียน replacement ที่ตัดเนื้อหาท้ายทิ้งโดยไม่ตั้งใจ — ครั้งนี้ทำให้ JSX ใน home-hub-screen พัง ตรวจพบด้วย tsc)
- ทดสอบ API ของบัญชีทดสอบโดยไม่แตะรหัสผ่าน: `auth.admin.generateLink({type:"magiclink"})` -> `verifyOtp({token_hash})` -> cookie `sb-<ref>-auth-token=base64-<b64url(session)>` (ทดสอบ 36 กรณีผ่าน แล้วลบรอบทดสอบ)

### ข้อสอบ Competency: ตัวเลือกเป็นไอคอน (Roof Smart) + หน้าความคืบหน้ากลุ่มตามร้าน (24 พ.ย. 69)
- ชีต Roof smart: ไอคอนตัวเลือกคือ **รูปเดียว (แถบเครื่องมือ) ที่ถูกครอปด้วย `srcRect` หลายชิ้น** วางเป็น `oneCellAnchor` (ไม่ใช่ twoCellAnchor) ในคอลัมน์ C = ตัวเลือก, D = ไอคอนเฉลย ; ตำแหน่งแถวต้องคิดจาก `rowOff` ด้วย (รูปที่ rowOff เกินความสูงแถว 234,950 EMU = วางเลื่อนไปแถวถัดไป — ข้อ 6 ถูกรูปล้ำไปอยู่แถวข้อ 5 ถ้าดูแค่ `row`) ; ตัวเลือกที่ 1/2/3 = ช่วง colOff <700k / <1.5M / ที่เหลือ ; เฉลย = ไอคอนในช่องที่ตรงเลขเฉลย และต้องหน้าตาเดียวกับไอคอนในคอลัมน์ D (ตรงทั้ง 6 ข้อ) ; ไอคอนซ้อนเกิน (ข้อ 4) ใส่เป็นตัวหลอก
- ก่อนเชื่อการแกะรูป ให้สร้าง **แผ่นตรวจ (contact sheet) แล้วดูด้วยตา** — ตัวเลขอย่างเดียว (จำนวนรูปต่อแถว) บอกไม่ได้ว่าตัวไหนซ้อน/ตัวไหนเป็นเฉลย
- เก็บเป็น `exam_options.image_path` (ครอปด้วย sharp ขยาย 4 เท่าตอนนำเข้า) ; Roof Smart ใช้ได้ 14 -> 20 ข้อ
- นำเข้าซ้ำรอบแรกชน unique (question_id, sort) ที่ข้อเดียว แล้วรันซ้ำผ่าน (สาเหตุยังไม่ชัด คาดว่าลบ/เพิ่มซ้อนกัน) — ตรวจความครบหลังนำเข้าเสมอ (ทุกข้อที่เปิดใช้ต้องมี >=2 ตัวเลือกและมีเฉลย)
- หน้า `/app/exam/progress`: จัดกลุ่มตามร้าน (ร้านที่ค้างมากสุดขึ้นก่อน, ย่อไว้ก่อนเมื่อมีหลายร้าน, ค้นหาแล้วขยายอัตโนมัติ) + ตัวเลือก "รวมผลสอบบัญชีทดสอบ" (admin) ; ไฟล์ส่งเจ้าของข้อสอบ: `node scripts/export-exam-gaps.mjs` -> `commission-app/ข้อสอบ Com/ข้อสอบที่ต้องเติม.xlsx`

### ข้อสอบ: กด "สอบใหม่" แล้วโชว์ผลสอบครั้งก่อนค้าง (24 พ.ย. 69)
- **อาการ**: สอบไม่ผ่าน -> กลับหน้ารายการ -> กดหัวข้อเดิมอีกครั้ง หน้าแสดง "ผลการสอบ" ของครั้งก่อน (หัวหน้าจอเขียนครั้งที่ 2 แต่ผลเขียนครั้งที่ 1) ทำให้ดูเหมือนสอบซ้ำไม่ได้ ทั้งที่ server สร้างการสอบครั้งที่ 2 สำเร็จแล้ว (ดูจาก log: POST /api/exam/attempt 200 ติดกัน 2 ครั้ง = StrictMode ใน dev)
- **สาเหตุ**: เปิด `cacheComponents` -> Next เก็บสถานะ client component ของหน้าที่เคยเปิดไว้ แล้วใช้ซ้ำเมื่อเข้า **URL เดิม** (state `result` ของครั้งก่อนจึงค้าง) ; ทำซ้ำได้ด้วยเบราว์เซอร์จริง (CDP) ก่อนแก้
- **แก้**: ลิงก์เริ่ม/สอบใหม่ใส่ `?v=<Date.now()>` ผ่าน `router.push` และ page ใช้ `v` เป็นส่วนของ `key` -> ทุกครั้งเป็นหน้าใหม่ ; ยืนยันหลังแก้: ได้ข้อสอบใหม่ หัวเขียนครั้งที่ 2
- **บทเรียน**: หน้าที่ถือสถานะ "ผลลัพธ์ของกิจกรรมครั้งหนึ่ง" (ผลสอบ, ใบเสร็จ, ฟอร์มที่ส่งแล้ว) อย่าให้ URL เดิมถูกใช้ซ้ำข้ามครั้ง — ใส่ตัวแยกครั้ง (id/nonce) ใน URL ; การทดสอบที่ยิง API อย่างเดียวไม่เจอบั๊กชนิดนี้ ต้องคลิกผ่านหน้าจอจริงครบวงจร (ส่ง -> กลับ -> เริ่มใหม่)
- ผลข้างเคียงที่ต้องรู้: ครั้งที่ 2 ที่ถูกสร้างตอนนั้นค้างเป็น "กำลังทำ" (ว่าง) ผู้สอบกด "ทำต่อ" ได้ตามปกติ ไม่ต้องลบ

### Top Rank ข้อสอบ (admin) `/app/exam/ranking` (24 พ.ย. 69)
- ทีมงานจะใช้ดูผู้ให้ความร่วมมือเพื่อแจกของรางวัล : เฉพาะ admin (API ตอบ 403 กับ Area/Coach) ; รูปแบบเหมือนหน้าแต้มกิจกรรม (โพเดียม Top 3 + รายการ) ; ดาวน์โหลด CSV ได้
- "ครบ" = ผ่านทุกหัวข้อที่เปิดใช้ ; **เวลาที่ใช้ = เริ่มสอบครั้งแรก -> ผ่านหัวข้อสุดท้าย (วินาที, แสดงเป็น ชม./นาที/วินาที)** — รวมช่วงที่พักไว้ เพราะระบบเก็บเวลาที่ "นั่งทำจริง" ไม่ได้ (SE หยุดแล้วกลับมาทำต่อได้) ; มีตัวสลับ "ใช้เวลาน้อยที่สุด" / "ผ่านครบก่อน (ตามเวลาที่ผ่านครบ)" ; ครบแล้วแต่เคยตกก่อนก็นับเวลาจากครั้งแรก ; เวลาเท่ากันวินาทีต่อวินาที = อันดับเดียวกัน
- ข้อมูลมาจาก RPC `exam_ranking` (jsonb ก้อนเดียว หลบลิมิต 1,000 แถวของ PostgREST) ; ทดสอบด้วยรอบชั่วคราว + attempt จำลอง is_test แล้วลบรอบ (cascade ลบ attempt) — **อย่าใส่ข้อมูลจำลองในรอบทดลองที่ผู้ใช้กำลังเล่นอยู่**
- ตัวย่อชื่อไทยในวงกลม: `slice(0,2)` ตัดกลางตัวอักษร/ได้สระหน้าอย่างเดียว -> ข้ามสระหน้า (เแโใไ) แล้วใช้ `Intl.Segmenter("th")` ตัดทีละ grapheme

### ติดตามการตรวจร้าน: Coach / Area / Admin กด "ไม่ตรวจร้านนี้" + ระบุสาเหตุ (24 พ.ย. 69)
- โจทย์: ร้านที่ยังไม่ตรวจ (ยังไม่เคยตรวจ / ขาดติดกันหลายเดือน) ค้างสถานะ -> ให้ปิดการตรวจเองได้จากหน้า `/app/eval-tracking` โดยเลือกสาเหตุ ; ใช้กลไก `store_eval_requirements` เดิม (มีผลตั้งแต่เดือนที่กด, เดือนก่อนหน้านับตามเดิม, ร้านที่ปิดไม่นับในตัวเลข/chronic/cron) ไม่สร้างตารางใหม่
- สิทธิ์ที่ server (`/api/store-eval/requirement`): admin ทุกร้าน ; หัวหน้า Area / Area / Coach เฉพาะร้านใน `allowedDealerCodes` (`canAccessDealer`) ; SE และคนไม่ล็อกอิน = 403/401 ; **ปิดต้องมีสาเหตุเสมอ (>= 3 ตัวอักษร)** ทุกบทบาท
- กันพลาด 2 ข้อ: Coach/Area ปิดร้านที่ "ตรวจแล้วเดือนนี้" ไม่ได้ (409) ; Coach/Area เปิดคืนร้านที่ **Admin เป็นผู้ปิด** ไม่ได้ (403 — ดู role ของ `changed_by`)
- ตรวจสอบย้อนหลัง: tracking คืน `exemptBy` (profiles.full_name ของ changed_by) + `exemptAt` -> หน้าจอแสดง "ปิดโดย ... · วันที่" ; ยังไม่ได้แจ้ง Admin ทาง push เมื่อ Coach/Area ปิดร้าน (ข้อเสนอ ยังไม่ทำ)
- UI: แถวร้านที่ยังไม่ตรวจมีปุ่ม "ไม่ตรวจร้านนี้" (Coach/Area เห็นเฉพาะแถวที่ยังไม่ตรวจ ; Admin เห็นทุกแถว) -> เลือกสาเหตุจากชิป (ร้านปิดชั่วคราว/ปรับปรุง, ยกเลิกเป็นตัวแทน, ไม่มี SE ประจำร้าน, ร้านใหม่ยังไม่เริ่ม, อื่นๆ=พิมพ์เอง) ; การ์ดในหน้ารายละเอียดร้านของ Admin ก็บังคับสาเหตุแล้ว (ไม่งั้นกดแล้ว error จาก server)
- ทดสอบ: API 15 กรณีด้วย session จริงของ Admin/หัวหน้า Area/Area/Coach/SE + คลิกผ่านเบราว์เซอร์ครบวงจร ; ทำในข้อมูลจริงชั่วคราวแล้วลบ (เทียบจำนวนแถวตารางก่อน-หลัง)
- ❌ **tsc พังทั้งโปรเจค** หลังแพ็กชุดโค้ดข้อสอบไว้ใต้ `commission-app/exports/` : `tsconfig.json` ใช้ `include **/*.ts` กวาดไฟล์ `.ts` ในโฟลเดอร์ commission-app (gitignored) ด้วย และชุดแพ็ก import ไฟล์ที่ไม่ได้อยู่ในชุด -> ✅ เพิ่ม `"commission-app"` ใน `exclude` ของ tsconfig ; ของที่แพ็ก/ส่งออกไว้ใต้ commission-app ต้องไม่ถูก tsc/eslint/next build เห็น
- สคริปต์ทดสอบเบราว์เซอร์: `button.innerText` มีชื่อไอคอน Material Symbols นำหน้า (เช่น "do_not_disturb_on\nไม่ตรวจร้านนี้") -> จับปุ่มด้วย `endsWith`/`includes` ไม่ใช่ `===`
## 🧪 Mock CRM — ฟอร์มเปิด Opp 3 ขั้นตามใบเปิดงานต้นแบบ (24 พ.ย. 69)

- ✅ ฟอร์ม `crm-new-opp.tsx` ทำตาม Step 1–3 / 4 / 5 ของต้นแบบทีม JV: ตัวเลือกและกฎตรวจข้อมูลคัดจากโค้ดต้นแบบ (`10-views-pages.js`, `01-data.js`) ไม่เดา ; หัวข้อที่อ่านไม่ชัดในภาพ (พื้นที่ใกล้ทะเล / ภูมิประเทศ A–D) ให้เปิดโค้ดต้นแบบยืนยัน
- ✅ ไม่ถามซ้ำสิ่งที่ฟอร์มมีอยู่แล้ว: กลุ่มลูกค้ามาจาก "ประเภทลูกค้า" (HBD = Flow ปิดขายจากแบบ) ; ประเภทงาน (มุง / ทรัส+มุง / อะเส+ทรัส+มุง) มาจากหมวดที่ติ๊กส่งถอดแบบ (เลือกอะเสต้องมีโครงทรัสด้วย) ; ช่องที่ต้นแบบไม่มีมีเฉพาะ มูลค่าประมาณการ + ผู้ดูแล + โมเดล (HE/SCG Home)
- ❌ สคริปต์ทดสอบ CDP กดปุ่ม "เปิด Opp" ผิดตัว (เมนูข้างมี "เปิด Opp ใหม่" ก่อน) แล้วสรุปว่าฟอร์มไม่เติมข้อมูลจาก Lead → ✅ เลือกปุ่มให้เจาะจง (`.filter(endsWith(...)).pop()`) ; ผลทดสอบที่ค่าว่าง/undefined ให้ดีบักรายชื่อปุ่มก่อนสรุปว่าโค้ดผิด
- ❌ ปุ่มในหน้า Lead ยังเขียน "เปิด Ops" ค้างจากรอบก่อน (ส่วนอื่นเป็น "Opp") — เจอเพราะทดสอบคลิกจริง → ✅ ใช้ "Opp" ทุกจุดที่ผู้ใช้เห็น (ตัวแปรโค้ดชื่อ opsId ยังเดิม)
- ทดสอบคลิกจริงด้วย Edge headless + DevTools Protocol (`--remote-debugging-port`, `WebSocket` ในตัวของ Node 24, `Runtime.evaluate` + native value setter เพื่อให้ React รับค่า) ได้ผล: ตรวจข้อมูลผิดขึ้นสีแดง, เติมจาก SCG Family/Lead, อะเส↔ทรัสผูกกัน, สร้างงานแล้วใบเปิดงานแสดงในรายละเอียด
## 🧪 Mock CRM — ฟอร์ม Opp เป็นหน้าเต็ม + ร่าง/แก้ไข + ผูกร้านกับ Retail Comm (24 พ.ย. 69)

- ✅ เปลี่ยน drawer เป็นหน้าเต็มในพื้นที่หลัก (เมนูซ้ายคงเดิม) : state `opp` ใน `crm-mock-screen.tsx` แทน `newJob` ; กดเมนูระหว่างกรอกค้างจะถามยืนยันผ่าน `onDirty` callback (อย่าส่ง ref เป็น prop แล้วเขียน `.current` ใน child — React Compiler lint ถือว่าแก้ props)
- ✅ ผูกร้านกับแอป Retail Comm โดยเรียก `fetchStores()` เดิม (`/api/employees?mode=stores`) ไม่สร้าง API ใหม่/ไม่ฝังรายชื่อร้านลงโค้ด Mock ที่เปิดสาธารณะ ; ต้องล็อกอินจริงถึงได้รายชื่อ ไม่งั้นกลับไปใช้ร้านตัวอย่างจากต้นแบบ ; โมเดลร้าน Housing Expert / SCG Home เติมและล็อกให้ ส่วน GT / XP ยังไม่มีกติกามัดจำในแม่แบบ ต้องเลือกเอง
- ✅ บันทึกร่าง/แก้ไขใบเปิดงานตามต้นแบบ : ร่างต้องผ่าน Step 1–3 ส่วน Step 4–5 ขาดได้ ; `missingOf()` คำนวณจากข้อมูล (ไม่เก็บซ้ำ) แล้วใช้ทั้งป้ายใน job, ชิปบนการ์ด, และงานน้องเลขา `intake_missing` ; งานที่เริ่มดำเนินการเกินขั้นรับแบบแล้วล็อกประเภทลูกค้า/หมวดส่งถอดแบบ เพราะแม่แบบ PT จะเปลี่ยน
- ❌ สคริปต์แก้หลายไฟล์ในไฟล์เดียว พังกลางทางเพราะ anchor ของไฟล์ที่ 4 ผิด (เดาชื่อ `withStage` ทั้งที่ไฟล์เปลี่ยนเป็น `completeStep` แล้ว) → 3 ไฟล์แรกถูกเขียนไปแล้ว รันซ้ำไม่ได้ (anchor เดิมหายไป) → ✅ อ่านไฟล์ปลายทางก่อนเขียน anchor ; แยกสคริปต์ต่อไฟล์หรือแยกส่วนที่เขียนแล้ว/ยังไม่เขียนให้ชัด
- ❌ ตัวเลือกปุ่มทดสอบแบบ `textContent.endsWith('ถัดไป')` ไม่เจอ เพราะไอคอนอยู่ท้ายปุ่ม (ชื่อไอคอนปนใน textContent) → ผลทดสอบ "ป้ายยังอยู่" ดูเหมือนบั๊ก แต่เป็นสคริปต์ ; ปุ่มที่ไอคอนอยู่หน้า ใช้ endsWith ได้ ปุ่มที่ไอคอนอยู่หลัง ใช้ includes
- dev server ตายหลังทดลอง build ใน git worktree แยก (junction `node_modules` ทำ Turbopack panic "points out of the filesystem root" ต้อง `pnpm install` ในโฟลเดอร์นั้นแทน) — หลังทดลองเสร็จให้เช็คว่า dev server หลักยังอยู่
- 🔀 push branch สำหรับ Preview (`crm-demo`): ตรวจไฟล์ที่ branch เปลี่ยนด้วย **three-dot** `git diff --name-only origin/main...HEAD` (นับจากจุดแยก) ไม่ใช่ two-dot `origin/main..HEAD` เมื่อ main เดินหน้าไปแล้ว — two-dot โชว์ไฟล์ของคนอื่น 40+ ไฟล์ปนมา (branch ตามหลัง main 20 commit) ทำให้ดูเหมือนมีการเปลี่ยนนอกขอบเขต ; ตัวตรวจที่หยุด push เมื่อพบไฟล์นอกโฟลเดอร์ CRM ช่วยกันพลาดได้ แต่ต้องเทียบให้ถูกวิธี
- 🔀 ประวัติ `main` ในเครื่องถูกเขียนใหม่ระหว่างทาง (commit CRM ชุดเก่าโผล่ใน origin/main ด้วย hash ใหม่ — น่าจะ push main จากเครื่องมืออื่นตามหลัง rebase) → อย่าอ้าง hash เก่าข้ามรอบ ให้ใช้ `git log origin/main -- <path>` ยืนยันว่า commit ไหนอยู่บน remote ก่อนรายงาน
- 🔀 โฟลเดอร์ worktree ชั่วคราวที่ลบไม่หมด (เหลือ node_modules จาก pnpm install) ทำให้ `git worktree add` ที่พาธเดิมล้มเงียบ (stderr ถูกกลืน) → ใช้พาธใหม่ และเช็ค `git branch --show-current` ใน worktree ก่อน cherry-pick เสมอ
## ☁️ Vercel Preview ของ branch crm-demo build ล้ม: ไม่มีตัวแปร Supabase (24 พ.ย. 69)

- **อาการ**: log Vercel `Error occurred prerendering page "/api/data-freshness"` + `Missing Supabase service-role config` ทั้งที่ compile กับ TypeScript ผ่าน
- **สาเหตุ**: `createServiceClient()` throw ตอน build ถ้าไม่มี `NEXT_PUBLIC_SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY` และตัวแปรชุดนี้ตั้งไว้เฉพาะ Production → Preview ไม่มี ; Next 16 พยายาม prerender route ที่ไม่อ่าน request ตอน build
- **ทำซ้ำในเครื่อง**: worktree แยกของ branch + `pnpm install` + build โดยไม่มี `.env` = ล้มเหมือนกัน ; ใส่ค่าหลอก 3 ตัว (`https://placeholder.invalid`, `placeholder-publishable`, `placeholder-service-role`) = build ผ่านครบ 124 หน้า (ใช้เวลา ~5 นาทีบนเครื่องนี้)
- **ทางแก้**: ตั้งค่าหลอกเป็นตัวแปรของ **Preview เท่านั้น** (ไม่ติ๊ก Production) ห้ามใส่กุญแจจริงลง Preview ; ผูก branch `crm-demo` ได้ด้วย CLI `vercel env add NAME --environment preview --git-branch crm-demo` (ยืนยันจากเอกสาร Vercel) ; ต้อง Redeploy หลังเพิ่มตัวแปร เพราะไม่มีผลกับ deployment เดิม
- **ข้อควรระวังใน dialog Add Environment Variable**: ช่อง Environments เป็น multi-select ที่ติ๊ก Preview + Production ไว้ให้ตั้งแต่แรก ต้องเอา Production ออกเองก่อน Save — ถ้าไม่เอาออก ค่าหลอกจะเสี่ยงชนหรือทับค่าจริงของ Production
- **สิ่งที่ไม่ได้ยืนยัน**: ช่องเลือก branch ในหน้า Dashboard (เอกสารที่ดึงมาไม่ได้อธิบาย) ; ผลของ Deployment Protection ของโปรเจกต์นี้
- ✅ **ยืนยันแล้ว (ผู้ใช้เปิด Preview ของ `crm-demo` ได้)**: ขั้นตอนใน Dashboard ที่ได้ผลจริง — Add Environment Variable → ช่อง Environments เป็น multi-select มีเมนูย่อย "Environments" กับ "Preview Branches" ; ต้องเข้า Environments แล้ว**เอา Production ออก** (ค่าเริ่มต้นติ๊ก Production ไว้) แล้วเข้า Preview Branches ติ๊ก `crm-demo` ให้ช่องแสดงแค่ `crm-demo` ; ในรายการตัวแปรต้องขึ้น "Preview <branch>" ไม่มีคำว่า Production
- ❌ ปุ่ม Redeploy ที่เด้งหลัง Save ตัวแปร เลือก deployment ล่าสุดของ **main (Current)** เป็นค่าเริ่มต้น — ถ้ากดตรง ๆ จะ build โค้ด main ซึ่งไม่เห็นตัวแปรที่ผูก branch ; ✅ ให้ไปแท็บ Deployments → แถว branch `crm-demo` → ⋯ → Redeploy แล้วตรวจการ์ดใน dialog ว่าเป็น branch และ commit ที่ต้องการ
- ค่าหลอกใน Preview ทำให้หน้าอื่นของแอปใช้ไม่ได้ (ตั้งใจ) ; ลบตัวแปรทั้ง 3 ตัวเมื่อเลิกใช้ branch นี้

### Back Margin: เพิ่มไฟล์เดือนใหม่ (OCT) — นำเข้าเฉพาะไฟล์ (25 พ.ย. 69)
- ไฟล์ `OCT_ขออนุมัติและสรุปผลโปรแกรมจ่าย Rebate ตาม Back Margin HSE Y2026.xlsx` (28 MB, sheet `DATA OCT.26`, เดือนขาย 2026-10 เดือนเดียว) -> 1,878 แถวที่ "เข้าเงื่อนไข" / 43 ร้าน / back margin 379,675.41 บาท ; **ตรงกับบันทึกขออนุมัติในไฟล์ (43 ราย 379,675.41 บาท)** และ pivot `Summary_PIVOT` ทั้งยอดรวมและรายร้าน (เทียบด้วย `Paid_DealerCode`) ; ร้านทุกร้านมีใน `dealers`
- แถวที่ `Price_check` ว่าง (5,709) / "ไม่เข้าเงื่อนไข" (2,454) มี back margin = 0 ทั้งหมด -> การกรองเฉพาะ "เข้าเงื่อนไข" ไม่ทำให้ยอดตก
- `import-backmargin.mjs` เดิมอ่านทุกไฟล์ในโฟลเดอร์ (~170 MB) แล้วลบ+ใส่ใหม่ทุกเดือน -> เพิ่ม `--only=<คำขึ้นต้นชื่อไฟล์>` (เช่น `--only=OCT_`) นำเข้าเฉพาะไฟล์นั้น ; **ข้อควรระวัง**: ต้องระบุให้ครบทุกไฟล์ของเดือนขายเดียวกัน (เช่น FEB มี Revise + Add1 + Add2) ไม่งั้นข้อมูลไฟล์ที่ไม่ได้ระบุในเดือนนั้นจะถูกลบ (สคริปต์ลบทั้ง sales_period ก่อนใส่) ; ไฟล์เดือนใหม่ที่ยังไม่มีในฐานข้อมูลปลอดภัย (ไม่มีอะไรให้ลบ)
- ❌ การตรวจเทียบ Summary ของสคริปต์เดิมบวกแถว `Grand Total` ของ pivot ซ้ำ -> ขึ้น "✗ ต่าง" เป็น 2 เท่าของยอดจริง (อาจเป็นผลที่ทำให้ไฟล์เดือนก่อนๆ ดูเหมือนตรงเพราะ pivot ไม่มีแถวนี้) -> ✅ ข้ามแถว Grand Total แล้ว ตรวจ OCT ได้ "✓ ตรง"
- หน้า Back Margin: เดือนที่ยังไม่มียอดจ่ายจริง (`back_margin_payouts`) แสดงยอดตามไฟล์ (`line_total`) และยังไม่ติดป้าย "จ่ายแล้ว" (`paid_date` / `payout_total` = null) จนกว่าจะนำเข้าไฟล์สรุปยอดจ่ายรอบใหม่ (`data (xx).xlsx` -> `import-backmargin-payouts.mjs`, **ลบทั้งตารางแล้วใส่ใหม่ ต้องเป็นไฟล์ที่ครบทุกเดือน**) ; ข้อมูลอยู่ในฐานข้อมูลเดียวกับ production -> เห็นบนระบบจริงทันที ไม่ต้อง deploy
- dev server หลุดระหว่างรัน node ด้วย `--max-old-space-size=8192` (ไฟล์ 28 MB) -> ตรวจ `ECONNREFUSED` แล้วเปิด dev ใหม่ก่อนทดสอบ API
### Commission Product ก.ย. / ต.ค. 69 (25 พ.ย. 69)
- นำเข้าเดือนเดียวด้วย `node scripts/import-commission-product.mjs --period 2026-09 --apply` (เพิ่มใหม่: แทนที่เฉพาะเดือนนั้น เพิ่มก่อนลบ ไม่แตะ payouts) — แบบเดิมไม่ใส่ --period จะล้างแล้วนำเข้าทุกไฟล์ในโฟลเดอร์ (รวม ต.ค. ที่ยังรอตัดสินใจ)
- ❌ `backfill-rep-code.mjs` pageAll ใช้ `.range()` ไม่มี order -> ตาราง 59k แถวดึงได้แค่ ~40k (ข้าม/ซ้ำ) ก.ย. เติม rep ได้ 6,553/10,045 -> ✅ keyset `.gt("id").order("id")` ได้ครบ 9,566/10,045 (ที่เหลือ = จิตราวดี บำรุงสุข vendor 0001162357 ร้าน 5100311 ไม่มีใน sale_reps)
- `refresh_service_sales_reps` ผ่าน PostgREST timeout (8s) -> รันผ่าน SQL `set statement_timeout='120s'` ได้ (ผล 0/0 ไม่มีอะไรเปลี่ยน)
- **รอผู้ใช้ตัดสิน (ยังไม่แก้)**: ไฟล์ ก.ย./ต.ค. เริ่มมีสินค้าบริษัท เอสซีจี ลีฟวิง แอนด์ เฮาส์ซิง โซลูชัน (LHS) ซึ่ง by Vendor (ยอดโอนจริง) ตัดออก + ยอดไม่ถึง ฿100 ไม่โอน ; ก.ย. DATA 87,100.72 vs โอน 85,066.25 (LHS 1,792.25 + <100 จำนวน 6 คน 242.22) ; ต.ค. 67,042.15 vs 65,667.43 (LHS 1,297.08 + <100 1 คน 77.64) ; ตอนนี้ ก.ย. นำเข้าด้วยกติกาเดิม (นับทุกแถว) ต.ค. ยังไม่นำเข้า

### Back Margin ยอดจ่ายจริง: ไฟล์ data (22).xlsx เพิ่มชีต "backmargin" (25 พ.ย. 69)
- ชีตใหม่ `backmargin` = บัญชียอดจ่ายรวมทุกเดือน ม.ค. 2567 – ต.ค. 2569 (1,363 แถว) ; คอลัมน์ `วันที่ดึงข้อมูล` (serial = สิ้นเดือนขาย -> ใช้เป็น period) | `Region` (อังกฤษ เช่น Metro) | `Dealer Code2` (เลข) | `Dealer Name` | `Rebate Amount` | `วันที่ทำจ่าย` (serial) — คนละรูปแบบกับ `Sheet1` เดิม (Year/MonthName/"23/02/2026") ; `import-backmargin-payouts.mjs` เขียนใหม่ให้อ่านชีตนี้ (ไม่อ่าน Sheet1 แล้ว)
- ข้อมูลสกปรกที่ต้องรับมือ: ยอดเป็น "" หรือ " -   " (นับ 0), `วันที่ทำจ่าย` เป็นข้อความ "ระหว่างดำเนินการ" หรือว่าง (null) — ส่วนใหญ่อยู่ในปี 2567–2568 ; `XLSX.SSF` มีเฉพาะเมื่อ `import XLSX from "xlsx"` (default import) — `import * as XLSX` ได้ undefined (สคริปต์เดิมเขียน `XLSX.SSF ? ... : null` จึงเงียบ ๆ คืน null)
- **ปี 2567–2568 ไม่นำเข้า** (ผู้ใช้เลือกนำเข้าเฉพาะ 2569): `back_margin_summary` ใช้ FULL OUTER JOIN lines/payouts -> เดือนที่มีแต่ยอดจ่ายจะโผล่เป็นเดือนที่ไม่มีรายการให้กดดู + ปี 2568 จะโผล่ในตัวเลือกปี + `benefit-rollup-screen` ใช้ `total_payout` (รวมทุกปี) เป็นยอดรวม -> ถ้าจะนำเข้าย้อนหลังต้องแก้ส่วนนี้ก่อน ; สคริปต์มี `--from=YYYY-MM` (ค่าเริ่มต้น 2026-01)
- เปลี่ยนวิธีเขียน: เดิม "ลบทั้งตารางแล้วใส่ใหม่" (ตารางว่างช่วงสั้น ๆ บนระบบที่ใช้งานอยู่ และพลาดแล้วหายหมด) -> **upsert (period,dealer_code) ก่อน แล้วลบเฉพาะแถว >= --from ที่ไม่อยู่ในไฟล์แล้ว** ; dry-run เทียบกับ DB บอก เหมือนเดิม/แก้/เพิ่ม/จะลบ ; สำรองตาราง `bk_20261125_back_margin_payouts` (RLS เปิด, ปิดสิทธิ์ anon/authenticated) ก่อนเขียน — ตารางสำรองใหม่ต้อง `enable row level security` + `revoke` ทุกครั้ง ไม่งั้น PostgREST เปิดให้ anon อ่านได้
- ผล: ม.ค.–ก.ย. เหมือนเดิม 393/393 ; เพิ่ม ต.ค. 43 ร้าน 379,675.41 (จ่าย 24 พ.ย. 69) + ม.ค. ร้าน 5100975 7,769.50 (เดิมขาด -> ยอดจ่าย ม.ค. เป็น 524,460.08 ตรงยอดรายการขาย) ; **ทั้ง 10 เดือนยอดจ่าย = ยอดรายการขาย** ; `region`/`dealer_name` ในตารางนี้แอปไม่ได้ใช้ (ความต่างของรูปแบบชื่อภาคไม่มีผล)
- รอบถัดไป (ต.ค. -> พ.ย.): เพิ่มแถวเดือนใหม่ในชีต `backmargin` แล้วรัน `node scripts/import-backmargin-payouts.mjs` (dry-run) -> `--apply` ; เดือนขายใหม่ใช้ `import-backmargin.mjs --only=<ไฟล์>` ก่อน- ✅ (25 พ.ย. 69) ผู้ใช้ตัดสิน: ยอดอ้างอิง = `Detail Commission.xlsx` ชีต **commission_productbystaff** (ร้าน × Sales Code × เดือน, "วันที่ดึงข้อมูล" = สิ้นเดือนขาย serial, "วันที่ทำจ่าย" serial หรือ "อยู่ระหว่างดำเนินการ") ; ไม่นับสินค้าบริษัท LHS + ร้านที่ไม่มีในชีตเดือนนั้น (ยอดไม่ถึง ฿100 — ผู้ใช้เอาออกเหมือนเดือนอื่น) -> ยอด ม.ค.–ต.ค. ตรงชีตทุกเดือน (ก.ย. 85,066.25 / ต.ค. 65,667.43) ; payouts สร้างจากชีตเดียวกัน (แทน Export) ; สคริปต์หยุด exit 2 ถ้าเดือนไหนไม่ตรง
- วันที่ทำจ่ายในไฟล์อาจเป็นกำหนดโอนล่วงหน้า (ก.ย. = 2 ธ.ค. 69) -> client `mapMonth` ถือว่า paid เฉพาะ paid_date <= วันนี้ ที่เหลือเป็น `dueDate` แสดง "รอจ่าย · กำหนด …"

---

## CRM mock: Opp ชนิดสำรวจ (Smart Solution / BA)

- เพิ่ม `Work = "survey"` ใช้ StepKey เดิมเพื่อไม่ให้ Board/Home/Chat พัง: `deposit` = เก็บค่าสำรวจ (฿1,500 สมมติ หักจากค่าติดตั้ง), `survey` = ทีมสำรวจ (Party ใหม่ `SURV`), `quote2` = นำเสนอราคา ; ไม่มี `quote1`/ใบเปิดงาน/ถอดแบบ (ซ่อน IntakeCard/TakeoffCard)
- ❌ seed id `J-2611-0119` ซ้ำกับของเดิม (drawer เปิดผิดงาน) -> ✅ ตรวจ id ทั้งชุดด้วย Select-String + Group-Object ก่อนเพิ่ม seed ; งานใหม่ใช้ `101 + jobs.length` จึงต้องไม่ชนกับ seed สูงสุด
- ❌ PowerShell ตั้งชื่อฟังก์ชันว่า `R` ชนกับ alias `r` = Invoke-History ทำให้สคริปต์แทนที่ไม่ทำงานแต่ไม่ error ชัด -> ✅ เขียน patch เป็นไฟล์ .mjs ที่ assert match เท่ากับ 1 แล้วรันด้วย node
- ยอด 0 (ยังไม่มีใบเสนอราคา) ต้องแสดง "รอใบเสนอราคา" ไม่ใช่ `฿-1,500`

---

## CRM mock: Vercel Preview URL ต่อ deployment + หน้าเต็มแทนแผงข้าง

- ❌ เปิด URL ของ deployment เก่า (เช่น retail-comm-h7xpcp4bx-...) แล้วเห็นหน้าเก่า ทั้งที่ push ใหม่หลายรอบ -> ✅ Vercel สร้าง URL ใหม่ทุก deployment (URL เก่าไม่อัปเดต) ให้เปิดจากแถวบนสุดของ branch ใน Deployments หรือใช้ alias ของ branch (หัวข้อ Domains)
- ทุกหน้า "เปิดดูรายละเอียด" ของ CRM mock ใช้ `Drawer` ตัวเดียว (crm-ui.tsx) เปลี่ยนเป็นหน้าเต็มข้างเมนูซ้ายที่เดียวได้ ; `side` ใช้เฉพาะแชตน้องเลขา
- ❌ เขียนสคริปต์ node ด้วย PowerShell here-string แบบ double-quote (@"..."@) แล้วมี backtick/$ ในโค้ด TS -> PowerShell ตีความเอง ทำให้ SyntaxError -> ✅ ใช้ str_replace กับไฟล์โดยตรง หรือ here-string แบบ single-quote (@'...'@) ถ้าโค้ดไม่มีตัวแปร PowerShell

---

## PowerShell: ห้องตั้งชื่อฟังก์ชันช่วยแก้ไฟล์เป็น `R` / `Rp` (ชนกับ alias) — CRM mock (พ.ย. 69)

- **อาการ**: สคริปต์แก้ไฟล์ด้วยฟังก์ชันชื่อ `R` และ `Rp` ฟ้อง "A positional parameter cannot be found" (ไปเรียก `Invoke-History` / `Remove-ItemProperty`) แล้วฟังก์ชันที่ครอบเขียนไฟล์ทับด้วยค่า null -> `crm-chat.tsx` และ `crm-overview.tsx` เหลือ 0 ไบต์
- **สาเหตุ**: `r` = alias ของ Invoke-History, `rp` = alias ของ Remove-ItemProperty ; alias มีลำดับสูงกว่า function ที่ตั้งชื่อเดียวกัน
- **แก้**: `git checkout -- <ไฟล์>` (ไฟล์ commit แล้วจึงกู้ได้) ; ตั้งชื่อฟังก์ชันเป็นคำเต็ม (`Subst`) ; ในตัวครอบ `Edit` ให้ throw ถ้าผลลัพธ์ว่างก่อนเขียนไฟล์
- **บทเรียน**: ก่อนเขียนทับไฟล์ ตรวจผลลัพธ์ไม่ว่าง ; ไฟล์ที่ยังไม่ commit ควรสำรองก่อนแก้ด้วยสคริปต์ ; ไฟล์ CRLF ต้อง normalize เป็น LF ในหน่วยความจำก่อนจับคู่ข้อความหลายบรรทัด
---

## หน้าต่างลอย (fixed) ซ้อนในการ์ดที่มี backdrop-blur ตำแหน่งเพี้ยน — CRM mock (พ.ย. 69)

- **อาการ**: หน้าต่างขอรับชำระและหน้าต่างยืนยันปิดขาย (`fixed inset-0`) ที่เรนเดอร์อยู่ในการ์ด `glass` ไม่เต็มจอ โผล่ผิดตำแหน่งและถูกตัดตามขอบการ์ด
- **สาเหตุ**: บรรพบุรุษที่ใช้ `backdrop-filter` (`backdrop-blur`) สร้าง containing block ใหม่ให้ลูกที่เป็น `position: fixed` จึงอิงกรอบการ์ดแทนหน้าจอ
- **แก้**: เรนเดอร์หน้าต่างลอยทั้งหมดผ่าน `createPortal(..., document.body)` (ทำแล้วกับ `crm-payment.tsx` และหน้าต่างยืนยันปิดขายใน `crm-job-drawer.tsx`)
- **ทดสอบด้วยเบราว์เซอร์อัตโนมัติ**: ข้อความของปุ่มที่มีไอคอน Material จะมีชื่อไอคอนนำหน้า (เช่น `notifications_activeเตือน`) จึงจับคู่ด้วย `=== "เตือน"` ไม่เจอ ให้ใช้ `endsWith` หรือ `includes` ; ข้อมูลตัวอย่างที่ผูกกับคนหนึ่ง (เช่น เตือนถึง "บอส") จะไม่ไปโผล่ในมุมมองของอีกคน (ฝน) ต้องเลือกคนให้ตรงกันก่อนทดสอบ
---

## git: อย่า cherry-pick แบบช่วง (`A..HEAD`) ในโฟลเดอร์ worktree ที่ HEAD คนละสาย — CRM mock (พ.ย. 69)

- **อาการ**: สั่ง `git cherry-pick 5566394..HEAD` ในโฟลเดอร์ชั่วคราวของ `crm-demo` แล้วเกิด conflict กับ commit เก่า (`52c3aa0`, `crm-drawers.tsx`) เพราะ HEAD ในโฟลเดอร์นั้นคือ `crm-demo` ไม่ใช่ `main` และรหัส commit ของ `main` เปลี่ยนไปหลังมีการรวมงานล่าสุดจาก `origin/main` (rebase) ทำให้รหัสที่เคยแจ้งไว้เดิมใช้ไม่ได้
- **แก้**: `git cherry-pick --abort` แล้ว `git reset --hard origin/crm-demo` (ในโฟลเดอร์ชั่วคราวเท่านั้น ยังไม่ได้ push อะไร) ; ตรวจด้วย `git show --stat <sha>` ว่า commit ที่จะเลือกแตะเฉพาะไฟล์ CRM ; แล้ว cherry-pick **ด้วยรหัสทีละตัว** `git cherry-pick <sha1> <sha2> <sha3>`
- **บทเรียน**: ก่อน push `crm-demo` ให้ดูรหัสล่าสุดจาก `git log --oneline` ของ `main` ใหม่ทุกครั้ง (รหัสอาจเปลี่ยนเมื่อมีการ rebase) ; `git cherry -v origin/crm-demo main` จะแสดงงานอื่นของ main ที่ไม่เกี่ยวด้วย (Exam, WHT, Sales tools) ห้ามเลือกทั้งหมด ; ห้ามใช้ช่วง `..` ข้ามสาย

### CRM mock: หน้าเลื่อนไม่ได้หลังปิดหน้าเต็ม (Drawer ล็อก body.overflow)
- ❌ Drawer เก็บค่า `body.style.overflow` เดิมไว้แล้วคืนตอนปิด → เปิด 2 หน้าเต็มซ้อนกันแล้วปิดสลับลำดับ ค่าที่คืนกลายเป็น `hidden` แถบเลื่อนหาย
- ✅ ใช้ตัวนับระดับโมดูล (`lockCount`) ปลดล็อกเมื่อไม่มีหน้าเต็มเปิดอยู่เลย
- ทดสอบ: `git stash` เพื่อเทียบก่อน/หลัง ระวังมี stash เก่าของผู้ใช้อยู่แล้ว ให้ดู `git stash list` ก่อนและ pop เฉพาะของตัวเอง

---

## 📞 ติดตาม Lead Online (CRM crm_trn_lead) — ทำจริง 29 พ.ย. 69

- ตาราง `lead_tracking_lines` (มีชื่อ/เบอร์/Line ลูกค้า → RLS เปิดไม่มี policy + revoke anon/authenticated) ; sync `scripts/sync-lead-tracking.mjs` (job `lead-tracking` กลุ่ม sharepoint, ตรวจ mtime ของ crm_trn_lead.xlsx) ; API `/api/lead-tracking` ต้องมี session จริงเสมอ ; หน้า `/app/leads` + `LeadHomeCard`
- ❌ Win Contract ใน Mock ต่ำกว่า Power BI (55 Lead ฿11.3M vs ฿12.07M) เพราะใช้ **Opp แรก** ของ Lead อย่างเดียว → ✅ Lead มีได้หลาย Opp (แต่ละ Opp มี rudy_id ของตัวเอง) ต้องรวม **ทุก Opp** → ตรง Power BI 55/55 ทุกบาท
- ไฟล์ export Power BI (sheet Export) **แถวสุดท้ายคือยอดรวม** (เลข Lead ว่าง) — ต้องกรองออกก่อนเทียบ ไม่งั้นยอดเป็น 2 เท่า
- ชื่อ/เบอร์ลูกค้าอยู่ `crm_trn_account.xlsx` (first_name/last_name/primary_phone/line_id/city/district) ผูกด้วย `lead.account_id` (ครบ 6,146/6,146)
- `master_aliases` มีแค่ kind `ba_channel`/`ba_emp` **ไม่มีชื่อร้านทุกคอลัมน์ของ Master_Dealer** → สคริปต์ที่ map ร้านด้วยชื่อยังต้องอ่าน `commission-app/Master_Dealer.csv` ในเครื่อง
- ทดสอบมุมมอง admin โดยไม่มีบัญชีทดสอบ admin: เปลี่ยน role ของบัญชีทดสอบ (is_test) ชั่วคราว → ทดสอบ/ถ่ายภาพ → คืนค่าทันที (ทำทีละขั้น ไม่ขนาน)
---

## 🤖 น้องเลขา (29 พ.ย. 69)
- ESLint React 19 `react-hooks/purity`: ห้ามเรียก `Date.now()` ระหว่าง render (เช่นคำนวณ "วันนี้" ใน component) → ใช้ค่าจาก API (`today`) เก็บใน state ; เรียกใน event handler / async callback ได้
- อย่าเขียน `ref.current = ...` ระหว่าง render (กฎ refs ของ React 19) → คำนวณเป็นค่าธรรมดาใน render แล้วส่งเป็นพารามิเตอร์ให้ฟังก์ชัน async (เช่น `send(q, ctx)`)
- ส่งคำถามอัตโนมัติจาก `?q=` โดยไม่ setState ใน effect ตรง ๆ: เรียกใน `.then()` หลังโหลดข้อมูลเสร็จ (async callback ผ่านกฎ set-state-in-effect)
- cron ที่ต้องรู้สิทธิ์ผู้ใช้โดยไม่มี cookie: แยก `contextFromProfile()` ออกจาก `getAuthContext()` (logic เดียวกัน) ห้ามเขียนขอบเขตสิทธิ์ซ้ำ
- บัญชีทดสอบ (is_test) ที่ทดสอบ flow "ตอบไม่ได้" จะปนรายการคำถามของ Admin → API ไม่บันทึกคำถามของบัญชีทดสอบ
- PowerShell: แทนข้อความหลายคู่ด้วย array ซ้อน `@(@(a,b),...)` บางครั้งไม่แทนโดยไม่ error — ตรวจผลด้วย grep/tsc ทุกครั้ง หรือใช้ str_replace ทีละจุด
---

## 🧭 Timeline ลูกค้า Mock (30 พ.ย. 69)
- PowerShell: อย่าตั้งชื่อฟังก์ชัน `R` (เป็น alias ของ Invoke-History) → ข้อความไม่ถูกแทนและ error "Invoke-History positional parameter" ; ใช้ str_replace ทีละจุดแทน
- คำสั่งที่ต่อท้าย `Remove-Item <script>` ในชุดเดียวกับการรันอาจลบไฟล์ก่อนรอบถัดไปใช้ → แยกขั้นลบออกเมื่อจะรันซ้ำ
- Mock ที่ import JSON ใหญ่ (~6.5 MB) ทำให้ dev server (Turbopack) ตาย (localhost refused) → ตัดค่าว่างด้วย replacer + จำกัดจำนวนแถว (เหลือ 2.8 MB) แล้ว restart dev ; ของจริงต้องเก็บใน DB + API แบ่งหน้า
- `rudy_project_all.xlsx` (131 MB, 197k แถว) อ่านด้วย `scripts/lib/xlsx-stream.mjs` ~20 วินาที ; วันที่เป็น Excel serial ; ไม่มี H3 (มี H5/H8) → map H5->H3 จาก win_contract_all- Sheet BA (Q-Chang): 1 job_code มีแถว S (สำรวจ) และ I (ติดตั้ง) ; `win` ของแถว S = ชำระค่าสำรวจ — ห้ามใช้เป็น Win ของงาน ไม่งั้นได้ Win ก่อนวันใบเสนอราคา (เจอใน Mock Timeline)
- Rudy `project_created_name` เป็นชื่อพนักงานภาษาไทย (ไม่ใช่อีเมล) → จับคู่ sale_reps.name (ตัดคำนำหน้า + ร้านเดียวกันก่อน) ได้ ~71%
- หลังลบโฟลเดอร์ route ขณะ dev server เปิดอยู่ tsc อาจ error ใน `.next/dev/types` ชั่วคราว (routes.d.ts) → รอ dev regenerate แล้วรันใหม่
---

## 🏪 LHS Commission ฝั่งร้าน (ค่าบริการร้าน SCG Home) — summaryData_SCGHome_2026.xlsx

- ไฟล์เดียวกับของพนักงานมีคอลัมน์ฝั่งร้านด้วย: `Order_Value`, `Dealer_Fee`, `Dealer_fee Ex.Vat` (=fee/1.07), `WHT3%` (=3% ของ ex-VAT), `ยอดรวมโอน Dealer` (=fee−WHT), `ยอด_Accrued_ร้าน&SE` (=ex-VAT + commission พนักงาน) ; อัตราค่าบริการ 6% (119 แถว) / 7% (59) / 4% (1)
- เก็บในตารางแยก `lhs_store_fee_lines` (RLS เปิดไม่มี policy, RPC `lhs_store_fee_summary/month_lines` revoke จาก public/anon/authenticated) ไม่ปนกับ `lhs_commission_lines` ของพนักงาน ; ซิงก์ผ่าน `sync-lhs-commission.mjs --kind scghome` (คอลัมน์ฝั่งร้านไม่บังคับ ถ้าไม่มีจะข้ามพร้อมคำเตือน ไม่ล้มซิงก์พนักงาน) + guard ลด >30%
- **SO เดียวกันหลายแถว = แบ่งจ่ายหลายงวด ไม่ใช่ข้อมูลซ้ำ** ห้าม dedupe : ผู้ใช้ยืนยัน และตรวจกับ `win_contract_all.xlsx` (`plan_amount_incl_vat`) แล้วรวมเท่ายอดงานเต็มพอดี (3 SO ที่เคยสงสัย) ; ทั้งไฟล์ 0 SO ที่ Order_Value รวมเกินยอดงานเต็ม -> ใส่คำเตือนไม่บล็อกไว้จับข้อมูลซ้ำจริงในอนาคต ; เกือบตัดสินใจผิด: ตอนแรกจะเก็บแถวล่าสุดต่อ SO
- 5 แถว (กิจเจริญโฮม อุบลฯ ×2, บุญถาวร เมืองวัสดุ วารินชำราบ ×3) หา dealer_code ไม่เจอ -> ไม่ขึ้นร้านใด (แอปรวม 1,661,513.39 vs ไฟล์ 1,712,300.10)
- แสดงเฉพาะโมเดล SCG Home (`modelFeatures().lhsStoreFee`) + admin ; API `/api/lhs-store-fee` ตอบ 403 ให้ role sales และ Coach/Area ที่ขอร้านนอกขอบเขต
- ❌ การ์ดในหน้าหลักใช้ `monthlyValue(months, view, fm[key])` — key ใหม่ไม่มีใน `data_freshness` ทำให้ `sourceLatest` ว่าง -> เดือนที่ไฟล์ยังไม่มาแสดง ฿0 แทน "รอข้อมูล" ; ✅ ใช้เดือนล่าสุดของข้อมูลเองเป็น sourceLatest ถ้ายังไม่มีใน freshness ; เพิ่ม key ใน `MonthlySource`
- ❌ PowerShell: `Rep 'a'+$nl+'b' 'c'` (ต่อสตริงโดยไม่ใส่วงเล็บ) ถูกแยกเป็นหลาย argument ทำให้ไฟล์ .tsx เสียหลายจุด -> ✅ `git checkout` ไฟล์แล้วแก้ด้วยสคริปต์ node ที่ตรวจว่า "ต้องเจอข้อความเดิมพอดี 1 จุด" ก่อนแทน (ทำงานได้ทั้ง LF/CRLF)
- ถ่ายภาพ test.* ด้วย Edge: บัญชีทดสอบที่ `must_change_password=true` จะติดหน้าเปลี่ยนรหัสผ่านแทนหน้าที่ต้องการ -> ตั้งเป็น false ก่อนถ่าย ; dev server ที่หยุดอยู่ต้อง start ใหม่ผ่าน `control_pwsh_process` (หลังลบ `.next`)
- ESLint `set-state-in-effect` ที่ `benefit-rollup-screen.tsx:79` (`setLoading(true)`) เป็นของเดิม ไม่เกี่ยวกับงานนี้
---

## 😊 Cust Sat: ร้านชื่อซ้ำในวงเล็บ (คูย่งฮวด) map ผิดร้าน + ตัวเลข "สัดส่วนผู้ประเมิน" ของ Power BI (2 ธ.ค. 69)

- ❌ `norm()` ใน import-cust-sat / sync-cust-sat-gsheet **ตัดวงเล็บทิ้ง** -> "คูย่งฮวด (อุดรธานี)" กลายเป็น "คูย่งฮวด" แล้วไปตรงกับ "คูย่งฮวด (1995)" (สุรินทร์, 5100252) ก่อน -> 106 รีวิวของ 5100968 (คูย่งฮวด อุดรธานี) ไปอยู่ร้าน 5100252 (129 แถว ควรเป็น 23) ; ✅ เพิ่ม OVERRIDE ตรง ๆ ทั้ง 2 ร้านในสคริปต์ทั้งสอง + update ข้อมูล (สำรอง `bk_20261202_cust_sat_lines` ปิด RLS/revoke แล้ว) ; ตรวจแล้ว 23 / 106 (Power BI 23 / 100) และ sync dry-run ไม่ย้ายกลับ
- **บทเรียน**: ชื่อร้านที่ต่างกันแค่ข้อความในวงเล็บ (จังหวัด/ปีจดทะเบียน) ห้ามให้ fuzzy match ตัดวงเล็บ — ตรวจเทียบรายร้านกับรายงานต้นทางทุกครั้ง ไม่ดูแค่ยอดรวม (ยอดรวมถูกแต่ร้านผิดได้) ; ตารางสำรองที่สร้างด้วย SQL ต้อง `enable row level security` + `revoke all ... from anon, authenticated` ทันที
- Power BI Cus Sat หน้า HE (Detail Score เฉพาะ HE) ตัวตั้ง 2,393 (48 ร้าน) เทียบระบบเรา 2,453 : ต่างร้านละ 1-7 แถวเกือบทุกร้าน (เกณฑ์คัดแถวของต้นทาง Power BI ยังไม่ทราบ) ; ตัวกรอง "ความพึงพอใจรวม > 0%" ไม่เกี่ยว (DB ทุกแถว pct > 0)
- หน้า SCG Home_Cus Sat = แบบสอบถามอีกชุด (`scghome_sat_lines`) ตัวตั้ง 536 ตรงทั้งยอดรวมและรายร้าน (Power BI ย้ายร้านปิด นางรอง 6 + ทรีเค หาดใหญ่ 3 ไปบวกร้านอื่นเอง) ; ตัวหาร 25,373 ≈ จำนวนใบสั่งขาย Odoo (`sale_order`, sales>0) ของร้าน SCG Home ถึง 23 ต.ค. = 25,426 (รวมรหัสสาขา Odoo ที่ยังไม่ map 8B10/8030/8190/8210/8B20/5102738/5102651/5100983) โดยไม่รวมลูกค้าซ้ำ
- ตัวหาร HE (Power BI 8,121) ยังหาไม่ได้: Opp ทั้งหมด 10,630 / ตัด Canceled+Lost 8,664 (ลูกค้าไม่ซ้ำ `home_id` 7,986) / Material 8,770 (ลูกค้าไม่ซ้ำ 8,219) / BA type S 3,045 — ต้องขอตัวหารรายร้าน 1 ร้านจากทีม
- ไฟล์ Odoo ดิบ `odoo_hpb_vendor_sales_detail.xlsx` มี customer_code/sale_order/date (อ่านด้วย `scripts/lib/xlsx-stream.mjs`) แต่ตาราง `product_sales_*` เก็บแบบรวมเดือน/ร้าน/พนักงาน ไม่มีลูกค้า -> นับ Job ต้องอ่านไฟล์ดิบ ; ข้อมูลถึงแค่ 19 พ.ย. แม้ไฟล์อัปเดต 1 ธ.ค.
---

## 📊 สัดส่วนผู้ประเมิน (Cust Sat response rate) — การ์ดในหน้าความพึงพอใจ (2 ธ.ค. 69)

- สูตร (ทีมงานกำหนด): **HE** = ผู้ประเมิน (`cust_sat_lines`) / (Opp CRM ทั้งหมดของ HE `design_intake_lines` + งานสำรวจ BA type S) ; **SCG Home** = ผู้ประเมินแบบสอบถามสินค้าและร้าน (`scghome_sat_lines`) / Job ที่ขายสินค้าได้ใน Odoo (ลูกค้าเดียวกันซื้อซ้ำใกล้กันนับ 1)
- ตัวหาร SCG Home อยู่ในตาราง `odoo_job_counts` (เดือน × ร้าน) เขียนโดย `scripts/sync-odoo-jobs.mjs` (job `odoo-jobs` ใน sync-runner ต่อจาก product-odoo, ไฟล์เดียวกัน) : Job = ใบสั่งขายที่ยอด > 0 ; รวมลูกค้าเดียวกันที่ห่างกัน <= 3 วัน (`--window`) ; รหัสลูกค้ากลาง (ใบสั่งขาย > 150 ใบ, 34 รหัส) ไม่รวม ; รหัสร้านใช้ OVERRIDE เดียวกับ sync-product-sales (8B10/8B20 = null ข้าม)
- **ผลเทียบ Power BI (ถึงต.ค./พ.ย. 69)** : SCG Home Power BI 536 ÷ 25,373 = 2.1% (ถึง 23 ต.ค.) — ใบสั่งขาย Odoo ดิบของร้านโมเดล SCG Home ได้ 25,426 (ตรงภายใน 0.2%) แต่แอปรวมลูกค้าซ้ำใกล้กัน -> 15,718 Job (มี.ค.–ต.ค.) = 3.4% ; HE Power BI 2,393 ÷ 8,121 = 29% แต่ตามสูตรทีมได้ 2,455 ÷ 13,675 = 18.0% — **ส่วนต่างของ HE ยังอธิบายไม่ได้** (ผู้ใช้ตอบว่า BI เป็นข้อมูลที่ตัดแปะ/คัดกรองด้วยมือ ให้ใช้ตัวเลขตามหลักการของเรา) ; ต้องบอกผู้ใช้เสมอว่าตัวเลขต่างจาก BI
- แบบสอบถามสินค้าและร้าน SCG Home เก็บข้อมูล 12 มี.ค.–14 ต.ค. 69 เท่านั้น -> นับเฉพาะเดือนในช่วงนี้ (RPC คืน `range` ต่อโมเดล) ไม่งั้นเดือนก่อนเริ่ม/หลังหยุดจะขึ้น 0.0% ทั้งที่ไม่ได้เก็บ ; ตัดเดือนที่ตัวหาร 0 ออก (เช่น ธ.ค. เพิ่งขึ้นเดือน)
- RPC `eval_response_rate(p_dealer)` (security definer, revoke จาก public/anon/authenticated) -> API `/api/eval-response-rate` (ร้านเดียว = โมเดลของร้านนั้น ; ไม่ระบุร้านต้อง allowedDealerCodes = all เท่านั้น -> หัวหน้า Area ไม่เลือกร้านได้ 403 การ์ดจึงซ่อน) ; การ์ด `eval-response-card.tsx` ใน `cust-sat-screen`
- ❌ PowerShell: `Rep 'a' 'b'+"`n"+'c'` (ต่อสตริงไม่มีวงเล็บ) ทำให้บรรทัดหัวฟังก์ชันหายและตัวแปรขาด อีกครั้ง -> ตรวจ `tsc` ทุกครั้งหลังแก้ไฟล์ด้วยสคริปต์ ; แก้ไฟล์ .tsx ใช้ str_replace ตรง ๆ ดีกว่า
- ยังไม่ map: รีวิว "พร้อมพันธ์ รุ่งเรือง" 2 แถว และ "บุญทวีโฮมเซ็นเตอร์" 7 แถวเก่า (dealer_code null) ; ชื่อ "บจก.ชลรุ่งเรืองนครราชสีมา" = 5102381 (ผู้ใช้ยืนยัน)
### สัดส่วนผู้ประเมิน HE: ตัดลูกค้าซ้ำ (ทีมงานแจ้ง 2 ธ.ค. 69)
- ลูกค้า 1 ราย นับ 1 ครั้งต่อร้านต่อปี ในเดือนแรกที่ปรากฏในปีนั้น : Opp = `design_intake_lines.account_id` (เพิ่มคอลัมน์ + sync-design-intake เติม — ไฟล์ CRM มี `account_id` อยู่แล้ว ไม่ใช่ `home_id`), BA สำรวจ = ชื่อลูกค้า (ตัดช่องว่าง/ตัวพิมพ์) ; ไม่มีค่า -> ใช้ opp_id / job_code
- ผล (ม.ค.–พ.ย. 69): Opp 10,630 ใบ -> 7,070 ลูกค้า ; BA 3,045 -> 2,852 ; HE = 2,455 ÷ 9,922 = **24.7%** (ก่อนตัดซ้ำ 18.0%) ; Power BI 29% (2,393 ÷ 8,121)
- `home_id` ตัดซ้ำได้น้อยกว่ามาก (9,746) — 1 บ้านมีหลายบัญชีลูกค้า/หลาย Opp ; ใช้ account_id (6,968 ราย ทั้งปี ทุกร้าน / 7,070 ต่อร้าน)
- ข้อจำกัด: ลูกค้าที่อยู่ทั้ง Opp และ BA แยกไม่ได้ (CRM ไม่มีชื่อ/เบอร์ ; Google Sheet BA ไม่มีรหัส CRM) -> น่าจะเป็นเหตุที่ยังสูงกว่า Power BI (ส่วนต่าง ~1,800 ; ถ้าลูกค้า BA ~1,150 ราย ซ้ำกับ Opp จะเหลือใกล้ 8,121) — ถ้าทีมมีรหัสเชื่อมจะตัดได้
- BA Sheet มีสถานะงาน (`job_status`, `sale_status`) แต่ตารางเราเก็บเฉพาะ win ; "Job ที่เปิดสำรวจ BA ทั้งหมด" อาจรวมงานที่ไม่ win ด้วย — ยังไม่ได้ตรวจ
- sync-design-intake รันแบบ `--file` ต้องชี้ไฟล์ SharePoint (ค่าเริ่มต้นเป็นพาธ commission-app เก่า) ; เปลี่ยนคอลัมน์ใน FIELDS ทำให้ทุกแถวถูกแก้ครั้งเดียว (32,861) แล้วกลับเป็นปกติ
---

## 🪟 PowerShell: อาร์เรย์ของคู่ข้อความแทนที่ ห้ามใช้ + ต่อสตริงภายใน @(...)

**อาการ**: ใช้ `@( @('เก่า','ใหม่' + "`n" + 'ต่อ'), ... )` แทนที่ข้อความใน .tsx แล้วครึ่งท้ายหาย (บรรทัด admin ใน NAV และรายการฟอร์มหาย) -> tsc error `Property 'admin' is missing` / `':' expected`

**สาเหตุ**: ใน PowerShell เครื่องหมาย `,` (สร้างอาร์เรย์) ผูกแน่นกว่า `+` -> `'a','b' + 'c'` = `('a','b') + 'c'` ไม่ใช่ `'a',('b'+'c')`

**วิธีแก้**: ครอบนิพจน์ที่ต่อสตริงด้วยวงเล็บ `('b' + "`n" + 'c')` หรือแทนที่ทีละคำสั่ง `/* MOCK: หน้า "ติดตามงาน" แยกตามบทบาท — คำนวณจากข้อมูลจริงใน Supabase แล้วเขียน JSON ให้หน้า /mock/worklist
   เลือกตัวอย่างอัตโนมัติ: Area ที่ดูแลร้านมากสุด, Coach ที่ดูแลร้านซ้อนกับ Area นั้นมากสุด, ร้านใต้ Area ที่มีงานมากสุด, SE ในร้านนั้นที่มีงานมากสุด
   ใช้: node scripts/mock-worklist.mjs  -> src/components/worklist-mock/data.json */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { buildTracking } from "../src/lib/server/eval-tracking.ts";
import { loadSalesTools } from "../src/lib/server/sales-tools.ts";

const env = {};
for (const line of readFileSync(".env", "utf8").split(/\r?\n/)) {
  const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/);
  if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
async function all(table, cols, build = (q) => q) {
  const out = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await build(sb.from(table).select(cols)).range(from, from + 999);
    if (error) throw new Error(`${table}: ${error.message}`);
    out.push(...data);
    if (data.length < 1000) break;
  }
  return out;
}

/* ---------- วันที่ / เกณฑ์ ---------- */
const today = process.env.MOCK_TODAY ?? new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
const period = today.slice(0, 7);
const year = period.slice(0, 4);
const dayOfMonth = Number(today.slice(8));
const daysInMonth = new Date(Date.UTC(Number(year), Number(period.slice(5)), 0)).getUTCDate();
const daysAgo = (d) => (d ? Math.floor((Date.parse(today) - Date.parse(String(d).slice(0, 10))) / 86400000) : null);
function workDaysSince(d) {
  if (!d) return null;
  let n = 0;
  const t = new Date(today + "T00:00:00Z");
  for (let x = new Date(String(d).slice(0, 10) + "T00:00:00Z"); x < t; x.setUTCDate(x.getUTCDate() + 1)) {
    const w = x.getUTCDay();
    if (w !== 0 && w !== 6) n++;
  }
  return n;
}
/** เกณฑ์วัน (ค่าตั้งต้นที่ผู้ใช้ยอมรับ ; ระบบจริง Admin แก้ได้) */
export const SLA = [
  { key: "ase_back", label: "แจ้งขีดแนวอะเสแล้ว ยังไม่ได้แนวกลับ", days: 5, wd: true, owner: "ห้องแบบ" },
  { key: "report", label: "แจ้งสำรวจแล้ว ยังไม่มีรายงานสำรวจ", days: 3, wd: false, owner: "ทีมสำรวจ" },
  { key: "truss", label: "แบบ Truss / Cutting list ยังไม่ส่งกลับ", days: 5, wd: true, owner: "ห้องแบบ" },
  { key: "win", label: "แจ้งปิดขายแล้ว ยังไม่ Win ใน Rudy", days: 7, wd: false, owner: "ทีมขาย" },
  { key: "deliver", label: "ปิดขายแล้ว ไม่มีแผนจัดส่ง", days: 3, wd: false, owner: "SCM", pending: true },
  { key: "deliver_part", label: "มีแผนจัดส่ง แต่สินค้าไม่ครบ", days: 0, wd: false, owner: "SCM", pending: true },
];
const OPP_STALE = 14;
const LEAD_STALE = 7;
const QUIET = 60;

/* ---------- ข้อมูลกลาง ---------- */
const dealers = (await all("dealers", "code, name, model, region", (q) => q.eq("is_active", true).in("model", ["Housing Expert", "SCG Home"]))).sort((a, b) => a.code.localeCompare(b.code));
const dealerName = new Map(dealers.map((d) => [d.code, d.name]));
const codes = dealers.map((d) => d.code);
const assigns = await all("rep_store_assignments", "rep_code, dealer_code, role_in_store");
const reps = await all("sale_reps", "rep_code, name, nickname, dealer_code, position, level, is_active");
const repById = new Map(reps.map((r) => [r.rep_code, r]));
const storesOf = (rep, role) => assigns.filter((a) => a.rep_code === rep && a.role_in_store === role && dealerName.has(a.dealer_code)).map((a) => a.dealer_code);
const seOf = (code) => reps.filter((r) => r.is_active && r.dealer_code === code && !["area_mng", "coach"].includes(r.position ?? ""));

const [kpi, tg, leads, opps, tl, csat, lineRows] = await Promise.all([
  all("kpi_actuals_monthly", "kind, dealer_code, period, actual", (q) => q.eq("period", period)),
  all("sales_targets", "kind, dealer_code, period, target", (q) => q.eq("period", period)),
  all("lead_tracking_lines", "lead_id, dealer_code, rep_code, status, created_date, updated_date, customer_name, solution", (q) => q.in("status", ["New", "Follow-up"])),
  all("design_intake_lines", "opp_id, dealer_code, rep_code, stage, crm_modified_at, created_date, design_type", (q) => q.in("stage", ["Opp 0", "Opp>0"]).gte("period", `${year}-01`)),
  all("customer_timeline_jobs", "job_id, grp, dealer_code, rep_code, customer_name, next_key, last_at, cancelled", (q) => q.eq("cancelled", false).in("next_key", ["ase_back", "report", "truss", "win"])),
  all("cust_sat_lines", "dealer_code, period, eval_date, q_welcome, q_recommend, q_inform, q_ontime, q_estimate, q_refer, improve_text", (q) => q.gte("period", `${year}-01`)),
  (async () => {
    const { data: last } = await sb.from("line_tracking_jobs").select("batch").order("batch", { ascending: false }).limit(1).maybeSingle();
    return all("line_tracking_jobs", "customer_id, customer_name, customer_period, customer_dealer, dealer_code, rep_code, customer_status, amount", (q) => q.eq("batch", last.batch));
  })(),
]);
const intakeMonth = await all("design_intake_lines", "dealer_code, rep_code", (q) => q.eq("period", period).not("design_type", "is", null));
const eval_ = await buildTracking(sb, period, null);
const evalStores = new Map(eval_.coaches.flatMap((c) => c.stores).map((s) => [s.code, s]));

/* ---------- ตัวชี้วัดตามขอบเขต ---------- */
const KINDS = [
  { kind: "service_sales", label: "ยอดขายงานบริการ", unit: "฿" },
  { kind: "product_sales", label: "ยอดขายสินค้า", unit: "฿" },
  { kind: "design_intake", label: "แบบรับเข้า", unit: "แบบ" },
];
const sumBy = (rows, f) => rows.reduce((s, r) => s + Number(f(r) ?? 0), 0);

function targetsOf(scope) {
  const set = new Set(scope);
  return KINDS.map((k) => {
    const t = sumBy(tg.filter((r) => r.kind === k.kind && set.has(r.dealer_code)), (r) => r.target);
    const a = sumBy(kpi.filter((r) => r.kind === k.kind && set.has(r.dealer_code)), (r) => r.actual);
    return { ...k, target: Math.round(t), actual: Math.round(a), pct: t > 0 ? Math.round((a / t) * 100) : null };
  });
}
async function repTargets(rep, code) {
  const nSe = Math.max(1, seOf(code).length);
  const store = targetsOf([code]);
  const [svc, prod] = await Promise.all([
    all("service_sales_union", "amount", (q) => q.eq("rep_code", rep).eq("period", period)),
    all("product_sales_lines", "amount", (q) => q.eq("rep_code", rep).eq("period", period)),
  ]);
  const act = { service_sales: sumBy(svc, (r) => r.amount), product_sales: sumBy(prod, (r) => r.amount), design_intake: intakeMonth.filter((r) => r.rep_code === rep).length };
  return { nSe, rows: store.map((s) => { const t = s.target / nSe; const a = act[s.kind]; return { ...s, target: Math.round(t), actual: Math.round(a), pct: t > 0 ? Math.round((a / t) * 100) : null }; }) };
}
function leadsOf(f) {
  const rows = leads.filter(f);
  const stale = rows.filter((l) => (daysAgo(l.updated_date ?? l.created_date) ?? 0) > LEAD_STALE);
  const newLate = rows.filter((l) => l.status === "New" && (daysAgo(l.created_date) ?? 0) > 4);
  return {
    open: rows.length, new: rows.filter((l) => l.status === "New").length, follow: rows.filter((l) => l.status === "Follow-up").length,
    urgent: stale.length, newLate: newLate.length,
    top: stale.sort((a, b) => String(b.updated_date ?? b.created_date).localeCompare(String(a.updated_date ?? a.created_date))).slice(0, 4)
      .map((l) => ({ id: l.lead_id, name: l.customer_name, store: dealerName.get(l.dealer_code) ?? null, status: l.status, days: daysAgo(l.updated_date ?? l.created_date), solution: l.solution })),
  };
}
function oppsOf(f) {
  const rows = opps.filter(f);
  const stale = rows.filter((o) => (daysAgo(o.crm_modified_at ?? o.created_date) ?? 0) > OPP_STALE);
  return { open: rows.length, stale: stale.length, staleOver60: stale.filter((o) => (daysAgo(o.crm_modified_at ?? o.created_date) ?? 0) > 60).length };
}
function slaOf(f) {
  const rows = tl.filter(f).map((j) => {
    const rule = SLA.find((s) => s.key === j.next_key);
    const age = rule.wd ? workDaysSince(j.last_at) : daysAgo(j.last_at);
    return { ...j, age, rule, quiet: (daysAgo(j.last_at) ?? 0) > QUIET };
  }).filter((j) => !j.quiet && j.age !== null && j.age > j.rule.days);
  return SLA.map((s) => {
    const hit = rows.filter((j) => j.rule.key === s.key).sort((a, b) => b.age - a.age);
    return { key: s.key, label: s.label, days: s.days, wd: s.wd, owner: s.owner, pending: !!s.pending, n: s.pending ? null : hit.length,
      top: hit.slice(0, 3).map((j) => ({ id: j.job_id, name: j.customer_name, store: dealerName.get(j.dealer_code) ?? null, age: j.age })) };
  });
}
function lineOf(f) {
  const byCust = new Map();
  for (const r of lineRows.filter(f)) if (!byCust.has(r.customer_id)) byCust.set(r.customer_id, r);
  const cust = [...byCust.values()].filter((c) => c.customer_period >= `${year}-01`);
  const month = cust.filter((c) => c.customer_period === period);
  const notOpen = (c) => c.customer_status !== "register";
  return { total: cust.length, missing: cust.filter(notOpen).length, month: month.length, monthMissing: month.filter(notOpen).length,
    top: cust.filter(notOpen).sort((a, b) => b.customer_period.localeCompare(a.customer_period)).slice(0, 3).map((c) => ({ name: c.customer_name, store: dealerName.get(c.customer_dealer ?? c.dealer_code) ?? null, period: c.customer_period, status: c.customer_status ?? "none" })) };
}
function csatOf(scope) {
  const set = new Set(scope);
  const lowOf = (r) => Math.min(...["q_welcome", "q_recommend", "q_inform", "q_ontime", "q_estimate", "q_refer"].map((k) => r[k]).filter((v) => v !== null && v !== undefined).map(Number));
  const rows = csat.filter((r) => set.has(r.dealer_code));
  const neg = rows.filter((r) => lowOf(r) < 7).sort((a, b) => String(b.eval_date).localeCompare(String(a.eval_date)));
  const recent = neg.filter((r) => (daysAgo(r.eval_date) ?? 999) <= 30);
  return { reviews: rows.length, negative: neg.length, recent: recent.length, top: neg.slice(0, 3).map((r) => ({ date: r.eval_date, store: dealerName.get(r.dealer_code) ?? null, text: (r.improve_text ?? "").slice(0, 120) || null, low: lowOf(r) })) };
}
function evalOf(scope) {
  const st = scope.map((c) => evalStores.get(c)).filter((s) => s && s.required);
  return { total: st.length, done: st.filter((s) => s.status === "done").length, missing: st.filter((s) => s.status === "missing").map((s) => ({ code: s.code, name: s.name, streak: s.missedStreak, chronic: s.chronic, coach: repById.get(s.coachRep)?.nickname ?? null })) };
}
function storeTable(scope) {
  return scope.map((c) => {
    const t = targetsOf([c]);
    const svc = t[0], prod = t[1];
    const tgt = svc.target + prod.target, act = svc.actual + prod.actual;
    return { code: c, name: dealerName.get(c), pct: tgt > 0 ? Math.round((act / tgt) * 100) : null, target: tgt, actual: act,
      leads: leadsOf((l) => l.dealer_code === c).urgent, opps: oppsOf((o) => o.dealer_code === c).stale, eval: evalStores.get(c)?.status ?? null };
  }).sort((a, b) => (a.pct ?? 999) - (b.pct ?? 999));
}
const inScope = (scope) => { const s = new Set(scope); return (r) => s.has(r.dealer_code); };

/* ---------- เลือกตัวอย่าง ---------- */
const areaRep = [...new Set(assigns.filter((a) => a.role_in_store === "manager").map((a) => a.rep_code))].sort((a, b) => storesOf(b, "manager").length - storesOf(a, "manager").length)[0];
const areaStores = storesOf(areaRep, "manager");
const coachRep = [...new Set(assigns.filter((a) => a.role_in_store === "coach").map((a) => a.rep_code))]
  .sort((a, b) => storesOf(b, "coach").filter((c) => areaStores.includes(c)).length - storesOf(a, "coach").filter((c) => areaStores.includes(c)).length)[0];
const coachStores = storesOf(coachRep, "coach");
const busy = (c) => leads.filter((l) => l.dealer_code === c).length + opps.filter((o) => o.dealer_code === c).length / 5 + tl.filter((j) => j.dealer_code === c).length;
const dealerCode = [...areaStores].sort((a, b) => busy(b) - busy(a))[0];
const seRep = seOf(dealerCode).map((r) => r.rep_code).sort((a, b) =>
  (leads.filter((l) => l.rep_code === b).length + opps.filter((o) => o.rep_code === b).length + tl.filter((j) => j.rep_code === b).length) -
  (leads.filter((l) => l.rep_code === a).length + opps.filter((o) => o.rep_code === a).length + tl.filter((j) => j.rep_code === a).length))[0];
const person = (rep) => ({ rep, name: repById.get(rep)?.name ?? rep, nickname: repById.get(rep)?.nickname ?? null, level: repById.get(rep)?.level ?? null });

function bundle(scope, repFilter) {
  const f = repFilter ? (r) => r.rep_code === repFilter : inScope(scope);
  return { leads: leadsOf(f), opps: oppsOf(f), sla: slaOf(f), line: lineOf(repFilter ? f : (r) => scope.includes(r.customer_dealer ?? r.dealer_code)) };
}

const out = {
  generatedAt: new Date().toISOString(), today, period, dayOfMonth, daysInMonth,
  rules: { sla: SLA, oppStale: OPP_STALE, leadStale: LEAD_STALE, quiet: QUIET },
  dealer: { code: dealerCode, name: dealerName.get(dealerCode), seCount: seOf(dealerCode).length, targets: targetsOf([dealerCode]), csat: csatOf([dealerCode]), eval: evalOf([dealerCode]), ...bundle([dealerCode]),
    team: seOf(dealerCode).map((r) => ({ rep: r.rep_code, name: r.nickname ?? r.name, level: r.level, leads: leadsOf((l) => l.rep_code === r.rep_code).urgent, opps: oppsOf((o) => o.rep_code === r.rep_code).stale })) },
  sales: { ...person(seRep), dealer: dealerName.get(dealerCode), ...(await repTargets(seRep, dealerCode)), csat: csatOf([dealerCode]), ...bundle([dealerCode], seRep),
    intake: intakeMonth.filter((r) => r.rep_code === seRep).length },
  area: { ...person(areaRep), storeCount: areaStores.length, targets: targetsOf(areaStores), stores: storeTable(areaStores), eval: evalOf(areaStores), ...bundle(areaStores) },
  coach: { ...person(coachRep), storeCount: coachStores.length, eval: evalOf(coachStores), stores: storeTable(coachStores), ...bundle(coachStores) },
  admin: { storeCount: codes.length, targets: targetsOf(codes), stores: storeTable(codes), eval: evalOf(codes), csat: csatOf(codes), ...bundle(codes) },
};
/* หัวหน้า Area: ทุกร้านที่มี Area ดูแล + เทียบ Area ต่อ Area */
const managers = [...new Set(assigns.filter((a) => a.role_in_store === "manager").map((a) => a.rep_code))];
const headStores = [...new Set(managers.flatMap((m) => storesOf(m, "manager")))];
function areaRow(rep) {
  const sc = storesOf(rep, "manager");
  const t = targetsOf(sc);
  const tgt = t[0].target + t[1].target, act = t[0].actual + t[1].actual;
  const tbl = storeTable(sc);
  const ev = evalOf(sc);
  const b = bundle(sc);
  return { rep, name: repById.get(rep)?.nickname ?? repById.get(rep)?.name ?? rep, storeCount: sc.length, pct: tgt > 0 ? Math.round((act / tgt) * 100) : null,
    actual: act, target: tgt, behind: tbl.filter((s) => s.pct !== null && s.pct < Math.round((dayOfMonth / daysInMonth) * 100) * 0.8).length,
    leads: b.leads.urgent, sla: b.sla.reduce((n, x) => n + (x.n ?? 0), 0), evalDone: ev.done, evalTotal: ev.total, lineMissing: b.line.monthMissing };
}
out.areaHead = { storeCount: headStores.length, areaCount: managers.filter((m) => storesOf(m, "manager").length > 0).length, targets: targetsOf(headStores), stores: storeTable(headStores), eval: evalOf(headStores), csat: csatOf(headStores), ...bundle(headStores),
  areas: managers.filter((m) => storesOf(m, "manager").length > 0).map(areaRow).sort((a, b) => (a.pct ?? 999) - (b.pct ?? 999)) };
const st = await loadSalesTools().catch(() => ({ items: [] }));
out.salesTools = st.items.map((t) => ({ title: t.title, category: t.category, kind: t.kind, hasUrl: !!t.url, desc: t.description[0] ?? null }));
/* MOCK_PUBLIC=1: หน้า Mock เปิดได้โดยไม่ login -> เปลี่ยนชื่อคน (ลูกค้า / พนักงาน / Area / Coach) และข้อความรีวิวเป็นตัวอย่าง */
if (process.env.MOCK_PUBLIC === "1") {
  let n = 0;
  const cust = () => `ลูกค้าตัวอย่าง ${++n}`;
  for (const k of ["dealer", "sales", "area", "coach", "admin", "areaHead"]) {
    const b = out[k];
    b.leads.top.forEach((x) => { x.name = cust(); });
    b.sla.forEach((s) => s.top.forEach((x) => { x.name = cust(); }));
    b.line.top.forEach((x) => { x.name = cust(); });
    if (b.csat) b.csat.top.forEach((x) => { x.text = x.text ? "(ตัวอย่างความเห็นลูกค้า)" : null; });
    if (b.eval) b.eval.missing.forEach((x) => { if (x.coach) x.coach = "Bob"; });
  }
  out.areaHead.areas.forEach((a, i) => { a.name = a.rep === areaRep ? "John" : `Area ${String.fromCharCode(65 + i)}`; });
  Object.assign(out.sales, { name: "Alice Brown", nickname: "Alice" });
  Object.assign(out.area, { name: "John Smith", nickname: "John" });
  Object.assign(out.coach, { name: "Bob Lee", nickname: "Bob" });
  out.dealer.team.forEach((t, i) => { t.name = i === 0 ? "Alice" : `พนักงาน ${String.fromCharCode(65 + i)}`; });
}
mkdirSync("src/components/worklist-mock", { recursive: true });
writeFileSync("src/components/worklist-mock/data.json", JSON.stringify(out, null, 1));
const brief = (k) => ({ leads: out[k].leads.urgent, opps: out[k].opps.stale, sla: out[k].sla.map((s) => s.n), line: out[k].line.missing });
console.log(JSON.stringify({ dealer: out.dealer.name, se: out.sales.name, area: out.area.name, coach: out.coach.name, d: brief("dealer"), s: brief("sales"), a: brief("area"), c: brief("coach"), adm: brief("admin"), evalA: out.area.eval.total + "/" + out.area.eval.done }, null, 1));
=/* MOCK: หน้า "ติดตามงาน" แยกตามบทบาท — คำนวณจากข้อมูลจริงใน Supabase แล้วเขียน JSON ให้หน้า /mock/worklist
   เลือกตัวอย่างอัตโนมัติ: Area ที่ดูแลร้านมากสุด, Coach ที่ดูแลร้านซ้อนกับ Area นั้นมากสุด, ร้านใต้ Area ที่มีงานมากสุด, SE ในร้านนั้นที่มีงานมากสุด
   ใช้: node scripts/mock-worklist.mjs  -> src/components/worklist-mock/data.json */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { buildTracking } from "../src/lib/server/eval-tracking.ts";
import { loadSalesTools } from "../src/lib/server/sales-tools.ts";

const env = {};
for (const line of readFileSync(".env", "utf8").split(/\r?\n/)) {
  const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/);
  if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
async function all(table, cols, build = (q) => q) {
  const out = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await build(sb.from(table).select(cols)).range(from, from + 999);
    if (error) throw new Error(`${table}: ${error.message}`);
    out.push(...data);
    if (data.length < 1000) break;
  }
  return out;
}

/* ---------- วันที่ / เกณฑ์ ---------- */
const today = process.env.MOCK_TODAY ?? new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
const period = today.slice(0, 7);
const year = period.slice(0, 4);
const dayOfMonth = Number(today.slice(8));
const daysInMonth = new Date(Date.UTC(Number(year), Number(period.slice(5)), 0)).getUTCDate();
const daysAgo = (d) => (d ? Math.floor((Date.parse(today) - Date.parse(String(d).slice(0, 10))) / 86400000) : null);
function workDaysSince(d) {
  if (!d) return null;
  let n = 0;
  const t = new Date(today + "T00:00:00Z");
  for (let x = new Date(String(d).slice(0, 10) + "T00:00:00Z"); x < t; x.setUTCDate(x.getUTCDate() + 1)) {
    const w = x.getUTCDay();
    if (w !== 0 && w !== 6) n++;
  }
  return n;
}
/** เกณฑ์วัน (ค่าตั้งต้นที่ผู้ใช้ยอมรับ ; ระบบจริง Admin แก้ได้) */
export const SLA = [
  { key: "ase_back", label: "แจ้งขีดแนวอะเสแล้ว ยังไม่ได้แนวกลับ", days: 5, wd: true, owner: "ห้องแบบ" },
  { key: "report", label: "แจ้งสำรวจแล้ว ยังไม่มีรายงานสำรวจ", days: 3, wd: false, owner: "ทีมสำรวจ" },
  { key: "truss", label: "แบบ Truss / Cutting list ยังไม่ส่งกลับ", days: 5, wd: true, owner: "ห้องแบบ" },
  { key: "win", label: "แจ้งปิดขายแล้ว ยังไม่ Win ใน Rudy", days: 7, wd: false, owner: "ทีมขาย" },
  { key: "deliver", label: "ปิดขายแล้ว ไม่มีแผนจัดส่ง", days: 3, wd: false, owner: "SCM", pending: true },
  { key: "deliver_part", label: "มีแผนจัดส่ง แต่สินค้าไม่ครบ", days: 0, wd: false, owner: "SCM", pending: true },
];
const OPP_STALE = 14;
const LEAD_STALE = 7;
const QUIET = 60;

/* ---------- ข้อมูลกลาง ---------- */
const dealers = (await all("dealers", "code, name, model, region", (q) => q.eq("is_active", true).in("model", ["Housing Expert", "SCG Home"]))).sort((a, b) => a.code.localeCompare(b.code));
const dealerName = new Map(dealers.map((d) => [d.code, d.name]));
const codes = dealers.map((d) => d.code);
const assigns = await all("rep_store_assignments", "rep_code, dealer_code, role_in_store");
const reps = await all("sale_reps", "rep_code, name, nickname, dealer_code, position, level, is_active");
const repById = new Map(reps.map((r) => [r.rep_code, r]));
const storesOf = (rep, role) => assigns.filter((a) => a.rep_code === rep && a.role_in_store === role && dealerName.has(a.dealer_code)).map((a) => a.dealer_code);
const seOf = (code) => reps.filter((r) => r.is_active && r.dealer_code === code && !["area_mng", "coach"].includes(r.position ?? ""));

const [kpi, tg, leads, opps, tl, csat, lineRows] = await Promise.all([
  all("kpi_actuals_monthly", "kind, dealer_code, period, actual", (q) => q.eq("period", period)),
  all("sales_targets", "kind, dealer_code, period, target", (q) => q.eq("period", period)),
  all("lead_tracking_lines", "lead_id, dealer_code, rep_code, status, created_date, updated_date, customer_name, solution", (q) => q.in("status", ["New", "Follow-up"])),
  all("design_intake_lines", "opp_id, dealer_code, rep_code, stage, crm_modified_at, created_date, design_type", (q) => q.in("stage", ["Opp 0", "Opp>0"]).gte("period", `${year}-01`)),
  all("customer_timeline_jobs", "job_id, grp, dealer_code, rep_code, customer_name, next_key, last_at, cancelled", (q) => q.eq("cancelled", false).in("next_key", ["ase_back", "report", "truss", "win"])),
  all("cust_sat_lines", "dealer_code, period, eval_date, q_welcome, q_recommend, q_inform, q_ontime, q_estimate, q_refer, improve_text", (q) => q.gte("period", `${year}-01`)),
  (async () => {
    const { data: last } = await sb.from("line_tracking_jobs").select("batch").order("batch", { ascending: false }).limit(1).maybeSingle();
    return all("line_tracking_jobs", "customer_id, customer_name, customer_period, customer_dealer, dealer_code, rep_code, customer_status, amount", (q) => q.eq("batch", last.batch));
  })(),
]);
const intakeMonth = await all("design_intake_lines", "dealer_code, rep_code", (q) => q.eq("period", period).not("design_type", "is", null));
const eval_ = await buildTracking(sb, period, null);
const evalStores = new Map(eval_.coaches.flatMap((c) => c.stores).map((s) => [s.code, s]));

/* ---------- ตัวชี้วัดตามขอบเขต ---------- */
const KINDS = [
  { kind: "service_sales", label: "ยอดขายงานบริการ", unit: "฿" },
  { kind: "product_sales", label: "ยอดขายสินค้า", unit: "฿" },
  { kind: "design_intake", label: "แบบรับเข้า", unit: "แบบ" },
];
const sumBy = (rows, f) => rows.reduce((s, r) => s + Number(f(r) ?? 0), 0);

function targetsOf(scope) {
  const set = new Set(scope);
  return KINDS.map((k) => {
    const t = sumBy(tg.filter((r) => r.kind === k.kind && set.has(r.dealer_code)), (r) => r.target);
    const a = sumBy(kpi.filter((r) => r.kind === k.kind && set.has(r.dealer_code)), (r) => r.actual);
    return { ...k, target: Math.round(t), actual: Math.round(a), pct: t > 0 ? Math.round((a / t) * 100) : null };
  });
}
async function repTargets(rep, code) {
  const nSe = Math.max(1, seOf(code).length);
  const store = targetsOf([code]);
  const [svc, prod] = await Promise.all([
    all("service_sales_union", "amount", (q) => q.eq("rep_code", rep).eq("period", period)),
    all("product_sales_lines", "amount", (q) => q.eq("rep_code", rep).eq("period", period)),
  ]);
  const act = { service_sales: sumBy(svc, (r) => r.amount), product_sales: sumBy(prod, (r) => r.amount), design_intake: intakeMonth.filter((r) => r.rep_code === rep).length };
  return { nSe, rows: store.map((s) => { const t = s.target / nSe; const a = act[s.kind]; return { ...s, target: Math.round(t), actual: Math.round(a), pct: t > 0 ? Math.round((a / t) * 100) : null }; }) };
}
function leadsOf(f) {
  const rows = leads.filter(f);
  const stale = rows.filter((l) => (daysAgo(l.updated_date ?? l.created_date) ?? 0) > LEAD_STALE);
  const newLate = rows.filter((l) => l.status === "New" && (daysAgo(l.created_date) ?? 0) > 4);
  return {
    open: rows.length, new: rows.filter((l) => l.status === "New").length, follow: rows.filter((l) => l.status === "Follow-up").length,
    urgent: stale.length, newLate: newLate.length,
    top: stale.sort((a, b) => String(b.updated_date ?? b.created_date).localeCompare(String(a.updated_date ?? a.created_date))).slice(0, 4)
      .map((l) => ({ id: l.lead_id, name: l.customer_name, store: dealerName.get(l.dealer_code) ?? null, status: l.status, days: daysAgo(l.updated_date ?? l.created_date), solution: l.solution })),
  };
}
function oppsOf(f) {
  const rows = opps.filter(f);
  const stale = rows.filter((o) => (daysAgo(o.crm_modified_at ?? o.created_date) ?? 0) > OPP_STALE);
  return { open: rows.length, stale: stale.length, staleOver60: stale.filter((o) => (daysAgo(o.crm_modified_at ?? o.created_date) ?? 0) > 60).length };
}
function slaOf(f) {
  const rows = tl.filter(f).map((j) => {
    const rule = SLA.find((s) => s.key === j.next_key);
    const age = rule.wd ? workDaysSince(j.last_at) : daysAgo(j.last_at);
    return { ...j, age, rule, quiet: (daysAgo(j.last_at) ?? 0) > QUIET };
  }).filter((j) => !j.quiet && j.age !== null && j.age > j.rule.days);
  return SLA.map((s) => {
    const hit = rows.filter((j) => j.rule.key === s.key).sort((a, b) => b.age - a.age);
    return { key: s.key, label: s.label, days: s.days, wd: s.wd, owner: s.owner, pending: !!s.pending, n: s.pending ? null : hit.length,
      top: hit.slice(0, 3).map((j) => ({ id: j.job_id, name: j.customer_name, store: dealerName.get(j.dealer_code) ?? null, age: j.age })) };
  });
}
function lineOf(f) {
  const byCust = new Map();
  for (const r of lineRows.filter(f)) if (!byCust.has(r.customer_id)) byCust.set(r.customer_id, r);
  const cust = [...byCust.values()].filter((c) => c.customer_period >= `${year}-01`);
  const month = cust.filter((c) => c.customer_period === period);
  const notOpen = (c) => c.customer_status !== "register";
  return { total: cust.length, missing: cust.filter(notOpen).length, month: month.length, monthMissing: month.filter(notOpen).length,
    top: cust.filter(notOpen).sort((a, b) => b.customer_period.localeCompare(a.customer_period)).slice(0, 3).map((c) => ({ name: c.customer_name, store: dealerName.get(c.customer_dealer ?? c.dealer_code) ?? null, period: c.customer_period, status: c.customer_status ?? "none" })) };
}
function csatOf(scope) {
  const set = new Set(scope);
  const lowOf = (r) => Math.min(...["q_welcome", "q_recommend", "q_inform", "q_ontime", "q_estimate", "q_refer"].map((k) => r[k]).filter((v) => v !== null && v !== undefined).map(Number));
  const rows = csat.filter((r) => set.has(r.dealer_code));
  const neg = rows.filter((r) => lowOf(r) < 7).sort((a, b) => String(b.eval_date).localeCompare(String(a.eval_date)));
  const recent = neg.filter((r) => (daysAgo(r.eval_date) ?? 999) <= 30);
  return { reviews: rows.length, negative: neg.length, recent: recent.length, top: neg.slice(0, 3).map((r) => ({ date: r.eval_date, store: dealerName.get(r.dealer_code) ?? null, text: (r.improve_text ?? "").slice(0, 120) || null, low: lowOf(r) })) };
}
function evalOf(scope) {
  const st = scope.map((c) => evalStores.get(c)).filter((s) => s && s.required);
  return { total: st.length, done: st.filter((s) => s.status === "done").length, missing: st.filter((s) => s.status === "missing").map((s) => ({ code: s.code, name: s.name, streak: s.missedStreak, chronic: s.chronic, coach: repById.get(s.coachRep)?.nickname ?? null })) };
}
function storeTable(scope) {
  return scope.map((c) => {
    const t = targetsOf([c]);
    const svc = t[0], prod = t[1];
    const tgt = svc.target + prod.target, act = svc.actual + prod.actual;
    return { code: c, name: dealerName.get(c), pct: tgt > 0 ? Math.round((act / tgt) * 100) : null, target: tgt, actual: act,
      leads: leadsOf((l) => l.dealer_code === c).urgent, opps: oppsOf((o) => o.dealer_code === c).stale, eval: evalStores.get(c)?.status ?? null };
  }).sort((a, b) => (a.pct ?? 999) - (b.pct ?? 999));
}
const inScope = (scope) => { const s = new Set(scope); return (r) => s.has(r.dealer_code); };

/* ---------- เลือกตัวอย่าง ---------- */
const areaRep = [...new Set(assigns.filter((a) => a.role_in_store === "manager").map((a) => a.rep_code))].sort((a, b) => storesOf(b, "manager").length - storesOf(a, "manager").length)[0];
const areaStores = storesOf(areaRep, "manager");
const coachRep = [...new Set(assigns.filter((a) => a.role_in_store === "coach").map((a) => a.rep_code))]
  .sort((a, b) => storesOf(b, "coach").filter((c) => areaStores.includes(c)).length - storesOf(a, "coach").filter((c) => areaStores.includes(c)).length)[0];
const coachStores = storesOf(coachRep, "coach");
const busy = (c) => leads.filter((l) => l.dealer_code === c).length + opps.filter((o) => o.dealer_code === c).length / 5 + tl.filter((j) => j.dealer_code === c).length;
const dealerCode = [...areaStores].sort((a, b) => busy(b) - busy(a))[0];
const seRep = seOf(dealerCode).map((r) => r.rep_code).sort((a, b) =>
  (leads.filter((l) => l.rep_code === b).length + opps.filter((o) => o.rep_code === b).length + tl.filter((j) => j.rep_code === b).length) -
  (leads.filter((l) => l.rep_code === a).length + opps.filter((o) => o.rep_code === a).length + tl.filter((j) => j.rep_code === a).length))[0];
const person = (rep) => ({ rep, name: repById.get(rep)?.name ?? rep, nickname: repById.get(rep)?.nickname ?? null, level: repById.get(rep)?.level ?? null });

function bundle(scope, repFilter) {
  const f = repFilter ? (r) => r.rep_code === repFilter : inScope(scope);
  return { leads: leadsOf(f), opps: oppsOf(f), sla: slaOf(f), line: lineOf(repFilter ? f : (r) => scope.includes(r.customer_dealer ?? r.dealer_code)) };
}

const out = {
  generatedAt: new Date().toISOString(), today, period, dayOfMonth, daysInMonth,
  rules: { sla: SLA, oppStale: OPP_STALE, leadStale: LEAD_STALE, quiet: QUIET },
  dealer: { code: dealerCode, name: dealerName.get(dealerCode), seCount: seOf(dealerCode).length, targets: targetsOf([dealerCode]), csat: csatOf([dealerCode]), eval: evalOf([dealerCode]), ...bundle([dealerCode]),
    team: seOf(dealerCode).map((r) => ({ rep: r.rep_code, name: r.nickname ?? r.name, level: r.level, leads: leadsOf((l) => l.rep_code === r.rep_code).urgent, opps: oppsOf((o) => o.rep_code === r.rep_code).stale })) },
  sales: { ...person(seRep), dealer: dealerName.get(dealerCode), ...(await repTargets(seRep, dealerCode)), csat: csatOf([dealerCode]), ...bundle([dealerCode], seRep),
    intake: intakeMonth.filter((r) => r.rep_code === seRep).length },
  area: { ...person(areaRep), storeCount: areaStores.length, targets: targetsOf(areaStores), stores: storeTable(areaStores), eval: evalOf(areaStores), ...bundle(areaStores) },
  coach: { ...person(coachRep), storeCount: coachStores.length, eval: evalOf(coachStores), stores: storeTable(coachStores), ...bundle(coachStores) },
  admin: { storeCount: codes.length, targets: targetsOf(codes), stores: storeTable(codes), eval: evalOf(codes), csat: csatOf(codes), ...bundle(codes) },
};
/* หัวหน้า Area: ทุกร้านที่มี Area ดูแล + เทียบ Area ต่อ Area */
const managers = [...new Set(assigns.filter((a) => a.role_in_store === "manager").map((a) => a.rep_code))];
const headStores = [...new Set(managers.flatMap((m) => storesOf(m, "manager")))];
function areaRow(rep) {
  const sc = storesOf(rep, "manager");
  const t = targetsOf(sc);
  const tgt = t[0].target + t[1].target, act = t[0].actual + t[1].actual;
  const tbl = storeTable(sc);
  const ev = evalOf(sc);
  const b = bundle(sc);
  return { rep, name: repById.get(rep)?.nickname ?? repById.get(rep)?.name ?? rep, storeCount: sc.length, pct: tgt > 0 ? Math.round((act / tgt) * 100) : null,
    actual: act, target: tgt, behind: tbl.filter((s) => s.pct !== null && s.pct < Math.round((dayOfMonth / daysInMonth) * 100) * 0.8).length,
    leads: b.leads.urgent, sla: b.sla.reduce((n, x) => n + (x.n ?? 0), 0), evalDone: ev.done, evalTotal: ev.total, lineMissing: b.line.monthMissing };
}
out.areaHead = { storeCount: headStores.length, areaCount: managers.filter((m) => storesOf(m, "manager").length > 0).length, targets: targetsOf(headStores), stores: storeTable(headStores), eval: evalOf(headStores), csat: csatOf(headStores), ...bundle(headStores),
  areas: managers.filter((m) => storesOf(m, "manager").length > 0).map(areaRow).sort((a, b) => (a.pct ?? 999) - (b.pct ?? 999)) };
const st = await loadSalesTools().catch(() => ({ items: [] }));
out.salesTools = st.items.map((t) => ({ title: t.title, category: t.category, kind: t.kind, hasUrl: !!t.url, desc: t.description[0] ?? null }));
/* MOCK_PUBLIC=1: หน้า Mock เปิดได้โดยไม่ login -> เปลี่ยนชื่อคน (ลูกค้า / พนักงาน / Area / Coach) และข้อความรีวิวเป็นตัวอย่าง */
if (process.env.MOCK_PUBLIC === "1") {
  let n = 0;
  const cust = () => `ลูกค้าตัวอย่าง ${++n}`;
  for (const k of ["dealer", "sales", "area", "coach", "admin", "areaHead"]) {
    const b = out[k];
    b.leads.top.forEach((x) => { x.name = cust(); });
    b.sla.forEach((s) => s.top.forEach((x) => { x.name = cust(); }));
    b.line.top.forEach((x) => { x.name = cust(); });
    if (b.csat) b.csat.top.forEach((x) => { x.text = x.text ? "(ตัวอย่างความเห็นลูกค้า)" : null; });
    if (b.eval) b.eval.missing.forEach((x) => { if (x.coach) x.coach = "Bob"; });
  }
  out.areaHead.areas.forEach((a, i) => { a.name = a.rep === areaRep ? "John" : `Area ${String.fromCharCode(65 + i)}`; });
  Object.assign(out.sales, { name: "Alice Brown", nickname: "Alice" });
  Object.assign(out.area, { name: "John Smith", nickname: "John" });
  Object.assign(out.coach, { name: "Bob Lee", nickname: "Bob" });
  out.dealer.team.forEach((t, i) => { t.name = i === 0 ? "Alice" : `พนักงาน ${String.fromCharCode(65 + i)}`; });
}
mkdirSync("src/components/worklist-mock", { recursive: true });
writeFileSync("src/components/worklist-mock/data.json", JSON.stringify(out, null, 1));
const brief = (k) => ({ leads: out[k].leads.urgent, opps: out[k].opps.stale, sla: out[k].sla.map((s) => s.n), line: out[k].line.missing });
console.log(JSON.stringify({ dealer: out.dealer.name, se: out.sales.name, area: out.area.name, coach: out.coach.name, d: brief("dealer"), s: brief("sales"), a: brief("area"), c: brief("coach"), adm: brief("admin"), evalA: out.area.eval.total + "/" + out.area.eval.done }, null, 1));
.Replace(...)` ; หลังแทนที่ให้นับจำนวน match + รัน tsc เสมอ

- (ปรับ 2 ธ.ค. 69) ทีมงานยืนยันให้รวมลูกค้า Odoo ซ้ำ **เฉพาะวันเดียวกัน** (`sync-odoo-jobs.mjs` ค่าเริ่มต้น `--window 0`, เดิม 3 วัน) : SCG Home มี.ค.–ต.ค. = 527 ÷ 17,718 = **3.0%** (window 3 วัน = 3.4%) ; HE 24.7% คงเดิม ; ใบสั่งขายดิบถึง 23 ต.ค. 25,426 vs Power BI 25,373 ; รวมวันเดียวกัน ≈ 24,566 (ห่าง BI 3%) ; ยืนยันให้การ์ดแสดงทุกบทบาทที่เข้าถึงร้านนั้นได้ และยอมรับว่าตัวเลขต่างจาก Power BI
---

## 🛠 Timeline ลูกค้า: ขั้นติดตั้ง/ส่งมอบจาก NEO Report (1 ธ.ค. 69)

- ไฟล์ `RSS  System - rawdata_neo/NEO Report.xlsx` (79k แถว ; 1 Rudy No = หลายแถวตามประเภทงานติดตั้ง) เชื่อมกับ Timeline ด้วย `Rudy No` = `job_id` เท่านั้น (`CRM Site ID` / `Quotation No` ไม่ตรงเลย) ; ใช้ได้กับงานปี 2026 ที่ Rudy No เป็น `RD` + 12 หลัก (~825 งานในขอบเขต)
- Rudy No ผิดรูปแบบปี 2026 = 16,134 แถว (89%) เป็นรหัส `ERD2026…` / `NEO2569…` = งานโครงการ B2B ของ NEO เอง (มี DEVELOPER + RFQ) ไม่ใช่ข้อมูลผิด — ยังไม่นำเข้า รอผู้ใช้ตัดสินว่าจะเป็นกลุ่มที่ 4 หรือไม่
- งาน RD2569 ที่ไม่อยู่ใน Timeline 423 งาน: หลังคา 163 งาน ที่ช่องทางไม่ใช่ร้าน HE/SCG Home (SEKISUI, Online, ตัวแทนอื่น) หรือ H5 ว่าง = ถูกคัดออกตามกติกา ไม่ใช่บั๊ก ; ที่เหลือเป็น AAQ/Home Automation/After sales/Door Lock
- ขั้นใหม่ `install` (ติดตั้งหน้างาน) + `handover` (ส่งมอบงาน) แทน handover เดิมที่ว่าง ; install เสร็จเมื่อทุกแถวที่ไม่ยกเลิกมีวันที่ติดตั้งจบ ; ส่งมอบเสร็จเมื่อทุกแถวเป็น "ส่งงานสำเร็จ" ; ไฟล์ = ลิงก์ใบส่งงาน/ใบรับประกัน (src "neo") ; job ใหม่ `customer-timeline-neo` ใน sync-runner (ตรวจ mtime ไฟล์ NEO)
- ❌ Google Sheet File log ตอบ 0 แถวชั่วคราวใน dry-run แรก (รอบถัดไปได้ 10,389) — ถ้า apply ตอนนั้นขั้นแนวอะเส/ไฟล์ห้องแบบจะหายทุกงานโดย guard 30% ไม่จับ → ✅ เพิ่มเช็ค: ASE/Survey/File log/Sheet BA ใดได้ 0 แถว = exit 2 ไม่เขียน
- ⚠ `tsc` มี error `ViewAsCard` ใน admin-home-screen.tsx (ไฟล์ที่แก้ค้างอยู่ในเครื่อง ไม่ใช่งานนี้)
---

## 🔧 env ของ dev server: ตั้ง $env:X ในคำสั่ง start ไม่ถึง Next

**อาการ**: start dev ด้วย `$env:VIEW_AS_EMAILS='...'; corepack pnpm dev` แล้ว API ยังอ่านค่าเริ่มต้น (allowed=false)

**วิธีแก้**: ใส่ค่าชั่วคราวใน `.env.development.local` (gitignored) แล้วรีสตาร์ท dev ; ลบไฟล์ทันทีหลังทดสอบ

**อื่นๆ (view-as)**: แถบเตือนบนสุดต้อง `lg:pl-60` ให้พ้น sidebar (fixed w-60) ; ตรวจ banner ด้วย aria-label เฉพาะ เพราะ TestAccountBanner ก็ใช้ role=status

---

## 🐱 โลโก้น้องเลขา (มาสคอตแมว) แทนไอคอนประกาย (2 ธ.ค. 69)

- ไฟล์ต้นฉบับ `commission-app/รูปร้านค้าและพนักงาน/Chibi Cat Secretary in a Navy Suit.png` (1254px, พื้นขาวทึบ ไม่โปร่งใส, มีเงาใต้เท้า + ประกาย/สามเหลี่ยมข้างตัว) -> ลบพื้นหลังด้วย flood-fill จากขอบ (ขาว > 232) + ลบเงาที่ y > 1160 + ล้างประกายซ้าย/ขวาเฉพาะรูปหน้า ; ผล `public/assistant/cat-head.png` (192px, 22 KB) + `cat-full.png` (420px, 50 KB)
- ใช้ผ่าน `Icon name="@assistant"` (icon.tsx) ที่เดียว -> เมนูซ้าย (desktop-sidebar) + เมนูล่าง (bottom-nav) ; `fill` (เมนูที่เลือก) = กรอบแดง ; หัวหน้าและรูปข้างฟองแชตใช้ `AssistantAvatar` (assistant-avatar.tsx, shape tile/circle)
- ภาพเต็มตัวยังไม่ได้ใช้ในแอป (เสนอใช้กับหน้าว่าง/ข้อความต้อนรับภายหลัง)
- ตรวจหน้าจอจริงด้วยบัญชีทดสอบ (magiclink -> cookie sb-<ref>-auth-token -> Edge CDP) ทั้งโน้ตบุ๊กและมือถือ : หน้าแมวอ่านออกที่ 22-44 px
- ผู้ใช้ต้องยืนยันสิทธิ์การใช้รูปมาสคอตเอง (ไม่ทราบที่มาของไฟล์)
---

## 🔎 ตัวกรอง Timeline ลูกค้า (โมเดล / ภาค / ผู้ดูแล / ร้าน) — 2 ธ.ค. 69

- `/api/customer-timeline` รับ `model`, `region`, `store`, `sup` (rep_code ของ Area/Coach) และ**กรองงานก่อนนับทุกตัวเลข** (กลุ่ม, กล่องขั้นตอน, รายการ, หัวหน้า) เพื่อให้ตรงกัน ; ส่ง `filters` กลับ (stores พร้อมจำนวนงาน/โมเดล/ภาค/ผู้ดูแล + รายชื่อ sups) สร้างจากงานใน**ขอบเขตสิทธิ์ของผู้ใช้เท่านั้น** (admin ทุกร้าน, Area/Coach ร้านที่ดูแล) — พนักงานขาย/ร้านเดียวได้ `filters: null` ไม่แสดงแถบกรอง ; mode=card ไม่สร้างตัวกรอง (ประหยัด query)
- ทดสอบ session จริง: จำนวนหลังกรองตรงผลรวมของตัวเลือก (HE 10,971 + SCG Home 2,906 = 13,877), ร้านนอกขอบเขตของ Area/Coach ได้ 0 งาน, ค่าตัวกรองแปลกปลอม (ไม่ผ่าน `^[A-Za-z0-9_\-ก-๙ ]{1,60}$`) ถูกเมินไม่ error
- ตัวเลือกกรองต่อกัน (cascade) ทำฝั่ง client ใน `timeline-filters.tsx` (`applySel` เคลียร์ตัวที่เลือกไม่ได้หลังเปลี่ยน) ; ตัวเลือกที่มีทางเดียวซ่อนเอง ; ภาคว่างใช้ค่า `-` แสดงเป็น "ไม่ระบุภาค" ; ค่าที่เลือกเก็บใน URL (`?model=&region=&store=&sup=`) ด้วย `history.replaceState`
- เวลาโหลด admin ไม่กรอง ~2 วินาที (ครั้งแรกหลังเปิดเซิร์ฟเวอร์ ~5.7 วินาที) เพราะอ่านงานทั้งหมดในขอบเขตมานับ — ตัวกรองไม่ทำให้ช้าลง
- ❌ ซ้ำอีกครั้ง: PowerShell `Rep '...' 'a'+"`n"+'b'` ทำให้โค้ดหาย -> งานรอบนี้ใช้ `str_replace` ตรง ๆ ทั้งหมด (ได้ผลดี) ; ไฟล์อื่นที่ถูกแก้ค้างอยู่ในเครื่องจากงานอื่น (auth/session/proxy) ไม่ได้ commit ร่วม
---

## 🔢 supabase-js อ่านเป็นหน้า (.range) ต้องมี .order() เสมอ

**อาการ**: สคริปต์เทียบ Power BI ได้ยอด ม.ค.–ส.ค. เป็น 2 เท่าพอดี และ ก.ย.–พ.ย. เป็น 0 ทั้งที่ตารางปกติ (เช็คด้วย SQL sum ตรง)

**สาเหตุ**: `.in(...).range(from, from+999)` โดยไม่มี `order` -> Postgres คืนลำดับไม่คงที่ข้ามหน้า บางแถวซ้ำ บางแถวหาย

**วิธีแก้**: ทุก helper `all()` ต้อง `.order(<คีย์ไม่ซ้ำ>)` ก่อน `.range` (mock-hse / mock-worklist ใช้ตาราง ORDER ต่อ table) ; ถ้าผลรวมดูผิดแบบ 2 เท่า/0 ให้สงสัยการแบ่งหน้าก่อนสงสัยข้อมูล


---

## 📦 Excel จาก API บน Vercel: เกิน ~4.5 MB ส่งตรงไม่ได้ (HSE Rewarding)

- ไฟล์ Excel ชุดตรวจสอบ HSE ทุกร้าน (9 sheet มีรายการแบบรับเข้า/งานบริการ) ~4.0 MB แม้บีบอัดแล้ว -> ใกล้ลิมิต response ของ Vercel Function (~4.5 MB)
- ✅ สร้างไฟล์ฝั่ง server ด้วย `XLSX.write(..., { compression: true })` ; ถ้าเกิน 3 MB อัปโหลดลง bucket private `data-uploads` (`hse/<รอบ>/...`) แล้ว 302 ไป signed URL อายุ 5 นาที ; ไม่ถึงก็ส่งตรง
- ผลคำนวณ HSE ไม่ได้คำนวณตอนเปิดหน้า (ใช้ ~4 วินาที) -> เก็บใน `hse_results` + job `hse-recompute` ใน sync-runner ทุกชั่วโมง (เฉพาะรอบ draft/review ; รอบที่ล็อกแล้วไม่ถูกเขียนทับ)
---

## 💥 junction node_modules เข้า worktree ชั่วคราว แล้ว pnpm install = node_modules ของ repo หลักพัง

- ❌ ทำ `mklink /J node_modules <repo หลัก>\node_modules` ใน worktree เพื่อรัน tsc -> Turbopack build ไม่ยอม (symlink ออกนอก root) -> สั่ง `rmdir` แล้ว `pnpm install` แต่ junction ยังไม่หลุดทัน pnpm เลยเขียนลิงก์ลง node_modules ของ repo หลักให้ชี้ไป `.pnpm` ใน worktree -> ลบ worktree แล้ว repo หลักหา `xlsx`/`next` ไม่เจอ
- ✅ กู้: หยุด dev server (ไฟล์ถูกล็อก Access denied) แล้ว `corepack pnpm install --frozen-lockfile --prefer-offline` ใน repo หลัก (5 วินาที)
- ✅ ป้องกัน: ตรวจ tsc ใน worktree ใช้ junction ได้ แต่ห้าม pnpm install ขณะมี junction ; ถ้าจะ build ใน worktree ให้ `pnpm install --prefer-offline` ใน worktree ตั้งแต่แรก (ไม่ทำ junction) ; ระหว่างที่ node_modules พัง sync อัตโนมัติรอบนั้นอาจล้ม (รอบถัดไปปกติ)
---

## 🗺️ แผนที่ร้าน: ลดจุดเส้นเขตจังหวัดด้วย Douglas-Peucker บนวงปิด = วงหายหมด

- ❌ วงปิด (จุดแรก = จุดสุดท้าย) ระยะเส้นฐานเป็น 0 -> ทุกจุดได้ระยะ 0 -> เหลือ 2 จุด -> ทุกจังหวัดถูกทิ้ง (ผล "0 จุด, 5 KB")
- ✅ ตัดจุดสุดท้ายแล้วแบ่งวงเป็น 2 ท่อนก่อนลดจุด (`scripts/build-thailand-map.mjs`) ได้ 77 จังหวัด 8,123 จุด 93 KB
- ✅ eslint `react-hooks/static-components`: ห้ามประกาศ component ย่อย (`const Metric = () => ...`) ภายใน component อื่น ให้ย้ายออกไประดับไฟล์
- ข้อมูลไฟล์ SAP: `rept_gp_channelmodel.xlsx` มี Latitude/Longitude อยู่แล้ว (ไม่ต้อง geocode) แต่ 7 ร้าน active หมุดผิดจังหวัด/อำเภอ -> sync ตั้ง `geo_warn` ให้ Admin ตั้งหมุดเอง (`geo_source='manual'` sync ไม่ทับ)

---

## 📊 ยอดขายและเป้า (/app/sales-overview) — ตัวแปรระดับโมดูลใน component
- ❌ คัดลอก Mock ที่อ่าน const D ระดับโมดูลแล้วเขียน `D = data` ระหว่าง render -> ESLint `react-hooks/globals` (Cannot reassign variables declared outside of the component)
- ✅ กำหนดค่าใน callback ของ promise ที่โหลดข้อมูล (`pending.then((d) => { if (d.ok) D = d; })`) ก่อน `setState` -> render ครั้งถัดไปเห็นค่าแล้ว ไม่ผิดกฎ
- ทดสอบ API ด้วย cookie จาก magic link (ไม่ต้องรู้รหัสผ่าน): ไม่ login 401 / sales+ร้าน 403 / Area เห็นเฉพาะร้านที่ดูแล + เจาะร้านนอกขอบเขต 403 / ยอดรายงานตรงการ์ด 18/18 (3 ร้าน × 3 KPI × 2 ปี)

---

## 🏢 ออฟฟิศคืนเงิน (`/app/refund/office`) — ตัวการ์ตูนเรียลไทม์

- 1 คำขอ = 1 ตัวละครถือแฟ้ม ยืนหน้าโต๊ะตามสถานะ (`SPOT_OF` ใน `refund-office-screen.tsx`) ; poll `/api/refund` ทุก 15 วินาที (ข้ามเมื่อแท็บถูกซ่อน) ; เมื่อสถานะเปลี่ยนตัวละครเดินด้วย CSS transition `left/top` 1.8 วินาที ไม่เพิ่ม dependency (ไม่ใช้ framer-motion) ; ข้อมูลตามสิทธิ์ของ API เดิม ไม่มีตารางใหม่ ; ยกเลิก/ไม่อนุมัติไม่แสดง, ปิดงานแสดง 7 วัน
- ❌ ESLint `react-hooks/purity`: `Date.now()` ใน `useMemo` ตอน render -> ✅ ใช้เวลาจากรอบโหลดล่าสุด (state `updated`)
- ทดสอบหน้าจอโดยไม่แตะ DB: `scripts/_office-shots.mjs` ฉีด `window.fetch` ปลอมผ่าน `Page.addScriptToEvaluateOnNewDocument` แล้วเปลี่ยน `window.__phase` ให้สถานะเปลี่ยนในรอบ poll ถัดไป (ผ่านบัญชี test.finance) ; ❌ รอบแรก error "Cannot set properties of undefined" มาจากสคริปต์ทดสอบเอง (ต่อสตริง `fn.toString()` ผิด) ไม่ใช่โค้ดหน้า
- tool ที่รัน `tsc`/`eslint` ตรง ๆ บางครั้งคืน exit -1 ไม่มี output -> ใช้ `Start-Process node ... -RedirectStandardOutput <ไฟล์> -Wait -PassThru` แล้วอ่านไฟล์
---

## ⚠️ อ่าน localStorage ใน useState initializer = hydration mismatch (Mock กระดาน 10 ธ.ค. 69)
- ❌ `useState(() => typeof window !== "undefined" && localStorage.getItem(...))` -> server render เป็นค่าเริ่มต้น แต่ browser render อีกค่า -> Next dev ขึ้น "1 Issue" (hydration error) เมื่อผู้ใช้เคยเลือกมุมมองกระดานไว้
- ✅ ใช้ `useSyncExternalStore(subscribe, readLocal, () => ค่าเริ่มต้น)` แล้วตอนเปลี่ยนค่า เขียน localStorage + เรียก listeners เอง (เหมือนกฎ sessionStorage ด้านบน)
- หัวคอลัมน์ flex ที่มีคำอธิบายยาวทำให้ชื่อภาษาไทยตัดบรรทัดกลางคำ -> ชื่อ `shrink-0 whitespace-nowrap` + คำอธิบาย `min-w-0 truncate`
- (รอบ 2) เพิ่มเส้นทาง Flow ①–⑤ + ป้าย SLA, เส้นตีกลับสีแดงประ, กดตัวละคร = เส้นทางที่ผ่านเป็นสีเขียว + โต๊ะปัจจุบันวงกะพริบ + แผงขั้นตอน/ไทม์ไลน์ (ดึง `/api/refund/[id]` เฉพาะตอนกด) ; ธีม อัตโนมัติ/กลางวัน/เย็น/กลางคืน (`localStorage` ผ่าน `useSyncExternalStore`) ; ป้ายนาฬิกาแดงเมื่อเลย `dueAt` ; พลุ/เหรียญตอนโอนเงิน/ปิดงาน ; กองแฟ้มบนโต๊ะ ; ตัวกรอง งานของฉัน / เกิน SLA / กลุ่มงาน
- ❌ สคริปต์ทดสอบ: regex `/\/api\/refund\/\d+/` ใน template literal ที่ส่งเข้า `addScriptToEvaluateOnNewDocument` -> `\/` หายกลายเป็น `//` (คอมเมนต์) สคริปต์ฉีดพังเงียบ หน้าโหลดข้อมูลจริงแทน ; ✅ ใช้ `String.includes` แทน regex ในโค้ดที่ฉีด
- Edge headless ค้างรอบที่ 2 บางครั้ง (exit 13 unsettled await) -> ปิด process ที่ CommandLine มี `edge-shot-office` แล้วรันใหม่
- (BOQ) Mock `/mock/boq-office` + `/mock/boq-board` ใช้ฉาก/ธีม/ตัวละครเดินจาก `refund-office-screen.tsx` (export `THEMES`, `Courier`, `Decor`, `Stack`, theme store) ; โต๊ะ: พนักงานขาย (need_info/submitted/boq_ok) -> ห้องแบบ (waiting/working/revise) -> ลูกค้า (quoted) -> Win/Loss ; ห้องแบบยังไม่มีภาพตัวละคร (วาด SVG ชั่วคราว) ; คิวแฟ้มของโต๊ะที่มีเส้นทางผ่านด้านล่างให้วางด้านข้าง ไม่งั้นทับป้ายเส้นทาง
- ภาพตัวละคร: `scripts/build-refund-characters.mjs` (flood fill พื้นขาวจากขอบ + ลบช่องขาวที่ถูกล้อมเฉพาะช่วงขา 25% ล่าง — ถ้าเกณฑ์สูงไป ลายเสื้อขาว/บัตรพนักงานหาย) ; `sharp` ลิงก์ที่ root ของ node_modules หา `@img/colour` ไม่เจอ -> โหลดจาก `node_modules/.pnpm/sharp@*/node_modules/sharp` ด้วย createRequire ; ชื่อไฟล์ การเงิน/บัญชี ของผู้ใช้สลับกับภาพตัวอย่าง -> ผู้ใช้ให้ยึดภาพตัวอย่าง (Finance = ผู้ชายถือเครื่องคิดเลข)
- (กระดานคืนเงินหน้าจริง `/app/refund/board`) อายุงาน + เกิน SLA คำนวณที่ server: `refundStageInfo()` ใน `src/lib/server/refund.ts` (เวลาเริ่มขั้น = เหตุการณ์เปลี่ยนขั้นล่าสุดใน `refund_events` ไม่นับ parcel / docs_received ; วันทำการด้วย `businessDaysBetween` + `business_holidays`) ; `/api/refund` คืน `stageAt / ageDays / overdue` เพิ่ม (อ่าน events แบบ keyset ทีละ 1,000) ; ตรวจแล้ว stageAt ตรงกับ DB และ ageDays 11 = 13 วันธรรมดา − วันหยุด 2 วัน
- ❌ ESLint `react-hooks/preserve-manual-memoization`: หลังเปลี่ยนเงื่อนไขใน `useMemo` เป็นการเรียกฟังก์ชันระดับโมดูล (`lateOf(j, nowMs)`) React Compiler ไม่ยอมเก็บ useMemo เดิม → ✅ เอา useMemo ออก (Compiler memo ให้เอง)
- ❌ ผลทดสอบกระพริบ (ตัวกรอง "เฉพาะเกิน SLA" ได้ 0 ครั้งหนึ่ง 4 อีกครั้ง): แก้ไฟล์แล้วรันทดสอบทันที Fast Refresh ของ dev server โหลดหน้าใหม่กลางการทดสอบ state หาย → ✅ รอให้ dev compile เสร็จก่อนรันทดสอบ / รันซ้ำก่อนสรุปว่าบั๊ก
- ❌ selector ทดสอบ `[role=tab]` ไปเจอปุ่มสลับมุมมอง (ใช้ role=tab เหมือนกัน) → ✅ เจาะจง tablist ด้วย `aria-label`
- ข้อมูลจริง ณ 10 ธ.ค. 69: `refund_requests` มีแค่ 1 แถว (คำขอทดสอบ) — ยังไม่มีคำขอจริงหลังเปิดใช้ 23 พ.ย.
- (กระดาน/ออฟฟิศ BOQ หน้าจริง `/app/boq/board`, `/app/boq/office`) ปุ่มสลับมุมมองกลาง `view-switch.tsx` ใช้ร่วมกับคืนเงิน (จำมุมมองใน localStorage `boqView`) ; ซ่อนสำหรับพนักงานขาย ; `boqStageInfo()` ใน `src/lib/server/boq.ts` นับอายุขั้นจาก `BOQ_STAGE_EVENTS` เท่านั้น ; เกิน SLA เฉพาะ waiting/working/revise ตาม `due_at` (need_info หยุด SLA) ; ออฟฟิศแยกเลนตามห้องแบบที่มีงาน (สูงสุด 4) จับภาพ/สีด้วยชื่อเล่นในวงเล็บของ `full_name` (`boq-people.ts`)
- ❌ ESLint `react-hooks/refs` ใน `board-mobile.tsx` (อ่าน ref ตอน render) → ✅ ใช้ `useId` + `getElementById` / `data-col` ใน event handler

- (คืนเงิน 11 ธ.ค. 69) ❌ ปุ่มขั้นถัดไปกดไม่ได้หลังทำขั้นก่อนสำเร็จ: `ActionPanel` ใช้ key = status+round+parcel ; action ที่ไม่เปลี่ยนสถานะ (เช่น docs_received) ไม่ remount แผง และ `run()` คืน saving=false เฉพาะตอน error → ✅ `finally { setSaving(false) }` (แก้ทั้งคืนเงินและ BOQ) ; ลิงก์ติดตามพัสดุตรวจด้วย Edge headless: Kerry (`th.kex-express.com/th/track/?track=`) และ Flash (`flashexpress.co.th/fle/tracking?se=`) ใส่เลขให้เอง ; J&T ไม่รับเลขจากลิงก์ ; ไปรษณีย์ไทยติดหน้า cookie ยืนยันไม่ได้ → สองเจ้านี้คัดลอกเลขให้ก่อนเปิดหน้า

- (Project Timeline 14 ธ.ค. 69) ทดสอบสิทธิ์ผู้แก้ด้วยบัญชีทดสอบ: ตั้ง `ROADMAP_EDITORS` ใน `.env.development.local` ชั่วคราว + เปลี่ยน role บัญชีทดสอบเป็น admin ชั่วคราว (คืนค่าใน finally) แล้วลบไฟล์ env + restart dev ; รูปจาก Canvas ตัดบรรทัดภาษาไทยด้วย `Intl.Segmenter('th', { granularity: 'word' })` ไม่งั้นคำขาดกลางคำ ; Canvas 2D ใช้ฟอนต์เว็บของหน้าได้ (ต่างจาก SVG ใน <img>) ต้อง `document.fonts.load` ก่อนวาด

- (Project Timeline วันที่จริง 14 ธ.ค. 69) แถบ Gantt ที่สั้นกว่าความกว้างขั้นต่ำ ต้องจัดแถวตามตำแหน่งบนจอ (px รวมความกว้างขั้นต่ำ) ไม่ใช่ตามวันที่ ไม่งั้นงาน 1-3 วันที่อยู่ติดกันทับกัน ; `[IO.File]::ReadAllText('scripts\x')` ใช้ current directory ของ .NET ไม่ใช่ cwd ของ PowerShell (เคยไปอ่านโฟลเดอร์ worktree เก่า) -> ใช้ path เต็มเสมอ ; production ปฏิเสธสคริปต์ทดสอบที่เขียนข้อมูล/เปลี่ยน role -> บน production ตรวจแบบ GET อย่างเดียว
- ❌ `git commit ... | Out-Null` ซ่อน error ของ commit แรก (ไม่ได้ commit) แล้วคำสั่งถัดไป `git commit --amend` ไปแก้ merge commit ของ main แทน -> ✅ ห้ามใช้ --amend ต่อจาก commit ที่ไม่ได้ดูผล ; ตรวจ `git log --format='%h %p %s' -1` ก่อน amend ; แก้ด้วย `git reset --soft <main>` แล้ว commit ใหม่ (ทำได้เพราะยังไม่ push)

---

## 💬 Pop up ขอความเห็นจากผู้ใช้ (`/app/feedback`) — 25 ธ.ค. 69

- ตาราง `feedback_rounds` / `feedback_responses` / `feedback_prompts` (RLS เปิดไม่มี policy, SQL `scripts/sql/user-feedback.sql`) ; ผู้ใช้เห็น pop up ก็ต่อเมื่อ Admin กด "เปิดรอบ" เอง (deploy โค้ดอย่างเดียวไม่ทำให้ใครเห็น) ; รอบซ้อม (`audience = test`) เห็นเฉพาะบัญชีทดสอบ ไว้ลองกับของจริงโดยไม่กระทบผู้ใช้จริง
- รอบจริง: ไม่ถามและไม่นับบัญชีทดสอบ ; ไม่ถามเมื่อ Admin ดูในฐานะผู้ใช้ (`ctx.viewAs`) หรือยังไม่เปลี่ยนรหัสผ่านครั้งแรก ; ตอบได้ 1 ครั้งต่อรอบ (unique round+user) ; `ไว้ทีหลัง` = ถามอีกใน 3 วัน, `ไม่ต้องถามอีก` = เงียบจนจบรอบ
- ปิดวงจร: Admin เปลี่ยนสถานะเป็น ทำแล้ว / ไม่ทำ -> `pushToUser` (บันทึกลงกระดิ่งด้วย) ; ไม่ทำ ต้องมีเหตุผล (server ตรวจ)
- ที่เจอระหว่างทำ: (1) `worktree` ชั่วคราวใน `%TEMP%` ถูกลบไปเอง (git ขึ้น `prunable`) งานที่ยังไม่ commit ใน worktree นั้นหาย — อย่าเก็บงานค้างไว้ใน worktree ใต้ Temp ; (2) Kiro ไม่ยอมให้สคริปต์อ่าน `.env` เพื่อเอา service key -> ใช้ MCP `execute_sql` / `apply_migration` แทน ; (3) ผลของ `tsc`/`eslint` ผ่านท่อ (`| Out-String`) บางครั้งหายเมื่อสั่งหลายคำสั่งในครั้งเดียว -> เขียนลงไฟล์แล้วอ่านกลับ (`> file 2>&1; Get-Content file`) และดู `$LASTEXITCODE` ทันทีหลังคำสั่ง ; (4) สลับ dev server ของ worktree ต้องใช้พอร์ตอื่น (`pnpm exec next dev -p 3001`) และคัดลอก `.env` ไปไว้ใน worktree (gitignored)
---

## 📝 แบบประเมินความพึงพอใจบริการ (สร้างในแอป) เฟส 1 — 29 ธ.ค. 69

- ลิงก์/QR ต่อร้าน + ต่อพนักงาน (`survey_links`, โค้ดสุ่ม 7 ตัว ตัดตัวสับสน 0 O 1 I L) หน้าสาธารณะ `/r/<โค้ด>` (ไม่ใช้ `/s/` เพราะเป็นลิงก์ดูอย่างเดียวของ BOQ) ; ฟอร์ม 3 ขั้น คำถามคงตาม Google Form เดิม ; หน้าจัดการ `/app/survey` (การ์ดในเครื่องมือของร้าน/พนักงาน/Area + admin) ; SQL `scripts/sql/survey-phase1.sql`
- **สเกลคะแนน**: ข้อมูลเดิมใน `cust_sat_lines` ทั้งหมดเป็นสเกล 10 (ตรวจจากข้อมูลจริง: ต่ำสุด 4 สูงสุด 10) แต่ฟอร์มใหม่ให้ 1-5 -> **แปลง x2 ตอนเขียน** (5->10, 4->8, 3->6 ; `pct = overall/10`) เพื่อให้รายงาน/เกณฑ์ "ต่ำกว่า 7" ใช้ต่อได้ ; ข้อ "แนะนำต่อ" เป็น 1-10 เก็บตรง ๆ ; คำตอบดิบเก็บใน `survey_responses.answers`
- **HSE KPI2 รอบถัดไป**: Top 2 Box ใช้ overall 9-10 (สเกล 10) -> คำตอบ 4 ดาว (=8) จะไม่นับ ถ้าจะนับ 4-5 ดาวต้องปรับ `hse.ts` ก่อนใช้กับรอบที่มีคำตอบจากแอป (H2-2026 ไม่กระทบ)
- ❌ **sync-cust-sat-gsheet ลบแถวที่ไม่มีใน Sheet ทุกแถว eval_date >= 1 ต.ค.** -> คำตอบจากแอปจะถูกลบทุกชั่วโมง ; ✅ แถวจากแอปใช้ `source_sheet = 'APP_SURVEY'` และ sync/import กรองออก (`.or("source_sheet.is.null,source_sheet.neq.APP_SURVEY")`) ; พิสูจน์ด้วย dry-run ก่อน/หลัง (สคริปต์เก่าแสดง ลบ 1 สคริปต์ใหม่ ลบ 0) ; **sync-runner รันสคริปต์จาก repo หลัก -> หลัง merge ต้องคัดลอก `scripts/sync-cust-sat-gsheet.mjs` และ `import-cust-sat.mjs` ที่แก้แล้วไปไว้ใน repo หลัก**
- ป้องกันสแปมบนหน้าสาธารณะ: ช่องหลอกบอท (honeypot), กรอกเร็วกว่า 6 วินาที = ปฏิเสธ, จำกัดต่อ IP (hash) 15 ครั้ง/10 นาที (ร้านใช้ Wi-Fi เดียวกันได้ จึงไม่ตั้งต่ำ), เบอร์เดียวกันในร้านเดียวกันซ้ำใน 24 ชม. = 409 ; ชื่อ-เบอร์เก็บเฉพาะเมื่อลูกค้ายินยอม (ตาราง `survey_responses` RLS ไม่มี policy)
- โลโก้: SCG Home = HSE + SCG Home คู่กัน ; Housing Expert และ GT = HSE อย่างเดียว (`logosFor()` ; ไฟล์ใน `public/brand/` ย้ายมาจาก `commission-app/logo model`)
- ทดสอบ API 31 กรณีผ่าน (สิทธิ์/สเกล/ตรวจคำตอบ/ซ้ำ/สแปม) แล้วลบข้อมูลทดสอบทั้งหมด ; บัญชีทดสอบผูกร้านจริง ห้ามทิ้ง `survey_links`/คำตอบทดสอบไว้ (ลิงก์ที่หน้าเปิดสร้างอัตโนมัติ = ลบทิ้งหลังทดสอบ)
- เพิ่ม dependency `qrcode` (+ `@types/qrcode`) ; `/app/survey` ต้องอยู่ใน `AREA_NO_STORE_OK` ของ app-guard
