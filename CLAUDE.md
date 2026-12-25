# CLAUDE.md — คู่มือสำหรับ Claude Code (และคนในทีม)

ไฟล์นี้ Claude Code อ่านอัตโนมัติทุกครั้งที่เปิดโปรเจกต์ ใส่เฉพาะสิ่งที่ต้องรู้ก่อนแก้โค้ด
รายละเอียดการใช้งาน/ตั้งค่าอยู่ใน [README.md](README.md) · แผนงานและการตัดสินใจของทีมอยู่ใน [PLAN.md](PLAN.md)

## โปรเจกต์นี้คืออะไร

**HERB Center** — เว็บค้นหารหัสยาสมุนไพร/ยาแผนไทย (Next.js 15 + SQLite) ของทีม DTAM
- รวม **รหัสยาแผนไทย 24 หลัก** (กรมการแพทย์แผนไทยฯ) กับ **TTMT Master** (สมสท.) → TTMTID, Drug Group, อัตราเบิกต่อ course
- **มูลค่ายาสมุนไพรในสิทธิ UC** (เมนู "มูลค่ายาสมุนไพร" path `/kpi` — เดิมเรียก "ตัวชี้วัด") เทียบ 2 ปีงบประมาณล่าสุด หรือปีที่ผู้ใช้เลือกเอง (cookie `kpi_years`) ระดับประเทศ/เขต/จังหวัด/อำเภอ/หน่วยบริการ จากข้อมูล opendata.moph.go.th (ดึงอัตโนมัติทุกวัน 22:00)
- **รายงานยาสมุนไพร GMP** (path `/gmp`): สัดส่วนรายการยาที่มาจากผู้ผลิตมาตรฐาน GMP ทุกระดับพื้นที่ (ผู้ผลิต = 5 หลักท้ายรหัส 24 หลัก → ไฟล์รหัสผู้ผลิต GMP)
- **ความถูกต้องของรหัสยา** (`/accuracy`): % รายการยาที่รหัสพบในไฟล์ 24 หลัก · **ยาสมุนไพร ≥ 10 รายการ** (`/herb10`): % หน่วยบริการที่มียาสมุนไพรรหัสถูกต้อง (รหัส 24 หลักไม่ซ้ำ) ไม่น้อยกว่า 10 รายการ (≥ 10) — ทุกระดับพื้นที่เหมือน /gmp
- **วิเคราะห์รหัสยา** (ต้อง login): แบ่งยาเป็น 3 กลุ่มการเบิกจ่าย — เบิกไม่ได้แต่รู้ยอดเงิน / เบิกไม่ได้ไม่รู้ยอดเงิน / เบิกได้ — พร้อมกราฟความเสียหายและรายชื่อผู้ผลิตที่ควรติดต่อ
- เปิดให้ AI/ระบบอื่นใช้: REST API `/api/v1` (ข้อมูลยา + มูลค่ายาสมุนไพร), MCP server `/api/mcp` (**เฉพาะข้อมูลยา**) · แชท "ถาม AI" เอาออกแล้วเพราะมีค่าใช้จ่าย — อย่าเพิ่มกลับโดยไม่ถามเจ้าของโปรเจกต์
- เว็บจริง: https://herb.thaipadi.com (Cloudflare Tunnel → systemd service `herbcenter` = `npm start` พอร์ต 4000 บนเครื่องผู้ดูแลโปรเจกต์)
- repo: github.com/arofatsabuding/data_herb — **public** (เปิดให้คณะกรรมการ DTAM Digital Hackathon 2026 ดู source code) ทุกอย่างที่ commit ทุกคนเห็นได้ ห้ามมีค่าลับ ข้อมูลส่วนบุคคล หรือไฟล์ข้อมูลจริงใน repo · โฟลเดอร์ `Hackaton/` (เอกสารส่งประกวด) ไม่ขึ้น git
- ผู้ใช้และทีมสื่อสารเป็น **ภาษาไทย** — ตอบเป็นภาษาไทย ข้อความบนหน้าเว็บเป็นภาษาไทย คอมเมนต์ในโค้ดเป็นภาษาไทย

## กติกาโค้ด (ต้องทำตาม)

- **JavaScript ไม่ใช้ TypeScript** — ไฟล์ที่มี JSX ใช้ `.jsx` (หน้า/คอมโพเนนต์), ไฟล์ที่ไม่มี JSX ใช้ `.js` (`lib/`, `route.js`, `scripts/`)
- **SQLite** ผ่าน `better-sqlite3` (sync) — เขียน SQL ปกติแบบ parameterized (`@name`) ห้ามต่อสตริงจากค่าที่ผู้ใช้ส่งมา
- คำบนหน้าเว็บใช้ **"มูลค่ายา" / "มูลค่ายาสมุนไพร" ไม่ใช้คำว่า "ตัวชี้วัด"** (เช่น "นับมูลค่ายา", ป้าย "มูลค่ายา ✓/✗") — ชื่อตัวแปร/ไฟล์ในโค้ดยังเป็น `kpi` ได้
- Tailwind CSS v3 + ฟอนต์ Sarabun · **โทนสว่าง**: พื้นขาว/`slate-50`, หัวหน้า (hero) ไล่สี `emerald-50 → teal-50`, ตัวเน้น emerald/teal ไล่สี · สีทอง amber สำหรับเมนูที่ต้อง login (สรุป/วิเคราะห์รหัสยา/ผู้ดูแลระบบ), สีฟ้า sky เส้นประสำหรับเมนูผู้พัฒนา, สีแดง rose สำหรับส่วน "รหัสยาที่ผิดพลาด"
- Server Component เป็นค่าเริ่มต้น ใส่ `'use client'` เฉพาะคอมโพเนนต์ที่ต้องใช้ state/event
- อย่า import ค่าที่ไม่ใช่คอมโพเนนต์ (เช่น array) จากไฟล์ `'use client'` เข้า Server Component — ให้ย้ายไปไว้ใน `lib/` (ดู `lib/nav.js`)
- ไฟล์ดาวน์โหลดทุกจุดเป็น **Excel (.xlsx) ไม่ใช่ CSV** — ใช้ `components/ExcelButton.jsx` (ฝั่งเบราว์เซอร์) หรือ `lib/excel.js` (`xlsxResponse` ฝั่งเซิร์ฟเวอร์) ทุกตารางใหม่ต้องมีปุ่ม Excel
- ตารางที่แสดงตัวเลขต้องมี **แถวรวม** ท้ายตาราง
- **ฟอร์ม GET (ค้นหา/เลือกพื้นที่) ใช้ `components/SoftForm.jsx`** (`<SoftForm action>` หรือ `useSoftSubmit`) — client navigation ไม่โหลดทั้งหน้าใหม่ ระหว่างรอเนื้อหาหลังฟอร์มจาง (`<html data-soft-loading>` ใน `globals.css`) + แถบโหลด (NavProgress) · ใช้แล้วที่ KpiFilter, SearchForm, ฟอร์มเปรียบเทียบ 2 ช่วงเวลา (/kpi)
- **ทุกตารางกดหัวคอลัมน์เรียงได้เอง** (`components/TableSort.jsx` ใส่ใน `app/layout.jsx` — ย้ายแถวใน DOM, ใช้ค่า `data-sort` → `data-excel` → บรรทัดแรกของข้อความ) ตารางใหม่ต้องมี `<thead>`/`<tbody>` · ค่าที่ต้องเรียงไม่ตรงกับข้อความ ใส่ `data-sort` · ไม่ให้เรียง ใส่ `data-nosort` ที่ `<table>` · แถวรายละเอียดที่กางใต้แถว (เซลล์เดียว colSpan เต็มแถว) ย้ายตามแถวด้านบน
- เขียนให้เหมือนโค้ดรอบ ๆ (ชื่อ, ความหนาแน่นของคอมเมนต์, สไตล์) — รัน `npm run check` ก่อน commit (`.editorconfig` กำหนด 2 ช่องว่าง, LF, UTF-8)

## คำสั่ง

```bash
npm install
npm run import          # Excel ใน publicfiles/ → data/herb.db (ปิดเซิร์ฟเวอร์ก่อน: Windows ล็อกไฟล์)
npm run import:kpi      # opendata-<ปี>/*.xlsx → data/kpi.db (ไม่ต้องปิดเซิร์ฟเวอร์)
npm run fetch:opendata  # ดึงข้อมูลจาก opendata.moph.go.th → publicfiles/opendata-<ปี>/ → kpi.db
npm run dev             # http://localhost:3000 (เครื่องทีม) — build ไว้ที่ .next-dev
npm run build && npm start   # http://localhost:4000 (เซิร์ฟเวอร์จริง) — build ไว้ที่ .next · หลาย process (1 ต่อ CPU core)
npm run check           # lint + build (ต้องผ่านก่อนเปิด PR — CI รันแบบเดียวกัน)
npm run test:smoke      # ตรวจหน้าเว็บ/API/MCP ของเว็บที่รันอยู่ (ค่าเริ่มต้น :3000, ใส่ -- http://localhost:4000 ได้)
```

- `npm run dev` (`.next-dev`) กับ `npm start` (`.next`) แยกโฟลเดอร์กันแล้ว รัน dev บนเครื่องเซิร์ฟเวอร์จริงได้ แต่ **ห้ามรัน `npm run build` ตอน `npm start` รันอยู่** (ทับ `.next` → หน้าเว็บไม่มีสไตล์)
- บนเซิร์ฟเวอร์จริง: `systemctl stop herbcenter && npm run check && systemctl start herbcenter` → `npm run test:smoke -- http://localhost:4000`
- **เก็บผลรายงานในหน่วยความจำ** (`lib/memo.js`, เฉพาะ `npm start` — dev ปิดเพื่อไม่ให้ได้ผลจากโค้ดรุ่นเก่า, บังคับ `MEMO=on|off`): ฟังก์ชัน query หนักใน `lib/kpi.js`, `lib/drugs.js`, `lib/area-report.js` ห่อด้วย `memo(name, db, key, compute)` ล้างเองเมื่อ `PRAGMA data_version` เปลี่ยน (สคริปต์นำเข้าเขียน DB) หรือสลับ herb.db · ผลที่เก็บใช้ร่วมกันทุกคน **ห้ามแก้ object ที่ได้มา** (sort/push ให้ copy ก่อน) · `lib/warm.js` คำนวณรอไว้ (ประเทศ 2 แบบ + ทุกเขต + ทุกจังหวัด ทุกเมนู ~25 วินาที) ตอนเปิดเซิร์ฟเวอร์ (`instrumentation.js`) และหลังงานนำเข้าใน `lib/scheduler.js` สำเร็จ (ปิด `WARM_CACHE=off`) · ฟังก์ชัน query ใหม่ที่ช้า → ห่อ memo และเพิ่มใน warm
- ดึงข้อมูล 22:00 อัตโนมัติ **เฉพาะ `npm start`** — `npm run dev` ไม่ดึง (บังคับได้ด้วย `OPENDATA_CRON=on|off`)
- **`npm start` = หลาย process** (`scripts/cluster.js`, node:cluster — 1 worker ต่อ CPU core ใช้พอร์ต 4000 ร่วมกัน, `WEB_WORKERS` กำหนดจำนวน, `npm run start:single` = process เดียวแบบเดิม) · **worker 1 = worker งาน** ที่เดียวที่มีคิวงาน/ตั้งเวลาดึงข้อมูล (`lib/scheduler.js`) — ฟังก์ชันที่ export จาก scheduler เป็น **async** (worker อื่นส่งไปทำที่ worker 1 ผ่าน `lib/cluster.js`) ต้อง `await` · นำเข้าเสร็จ / สลับ herb.db → `broadcast` ให้ worker อื่นคำนวณรายงานรอไว้ใหม่ / เปิด herb.db ใหม่ · **สถานะในหน่วยความจำ (globalThis) แยกต่อ worker** — อะไรที่ต้องใช้ร่วมกันให้เก็บในไฟล์/DB หรือส่งผ่าน `lib/cluster.js`

## แผนที่โค้ด

| ที่ | ทำอะไร |
|---|---|
| `app/search`, `app/drug/[id]` | เมนู **ข้อมูลยา** (ค้นหา + รายละเอียด + dropdown เลือก Drug Group พร้อมอัตราเบิก) · `app/groups` เหลือแค่ redirect ไป `/search` (เอาเมนู Drug Group ออกแล้ว) |
| `app/kpi` (+ `actions.js`) | เมนู **มูลค่ายาสมุนไพร** (เดิมชื่อ "ตัวชี้วัด") — เลือกระดับพื้นที่ (`VIEWS`: ประเทศแยกเขตสุขภาพ `country` / ประเทศแยกจังหวัด `country_province` / เขต / จังหวัด / อำเภอ / หน่วยบริการ), เลือกปีที่เทียบ (cookie `kpi_years`), เลือกไฟล์ข้อมูลแต่ละปี (cookie `kpi_files`), ปุ่มดึงรายงาน (`ACCESS.fetch` = ผู้ดูแลขึ้นไป), เปรียบเทียบ 2 ช่วงเวลาในปีเดียวกัน (`resolveSnapshots`, `getSnapshotCompare`) |
| `app/gmp`, `app/accuracy`, `app/herb10` (+ `lib/area-report.js`, `components/AreaReportPage.jsx`, `app/api/area-report/[report]/[list]`) | เมนู **รายงานยาสมุนไพร GMP** (ไม่ต้อง login) — นับรายการยา (หน่วยบริการ × รหัสยา) ในรายงานมูลค่ายาสมุนไพร แยก GMP (ISGMP = 1 รวมยกเว้น) / ไม่ใช่ GMP (ISGMP = 0) / ไม่มีในไฟล์ GMP — ไม่นับรหัสที่ไม่พบในไฟล์รหัส 24 หลัก (ผู้ผลิต = รหัสผู้ผลิต 5 หลักท้ายรหัส 24 หลัก → ไฟล์รหัสผู้ผลิต GMP) · ทุกระดับพื้นที่เหมือนเมนูมูลค่ายาสมุนไพร (ใช้ปี/ไฟล์ที่เลือกในเมนูนั้น) · % GMP เทียบปีก่อน (จุดร้อยละ) + ตารางแยกพื้นที่ย่อย + รายการยาของหน่วยบริการ + ตารางรายการยาที่ไม่ใช่ GMP และตารางรายการยาที่ไม่มีในไฟล์ GMP แยกกัน (หน่วยบริการ × รหัสยา ปีล่าสุด) + ผู้ผลิตในพื้นที่ · **/accuracy** = % รหัสยาไม่ซ้ำในพื้นที่ที่พบในไฟล์ 24 หลัก + อัตรารหัสยาที่ผิดพลาด (`KpiCodeErrors` + modal) + รหัส 24 หลักที่ไม่พบข้อมูล (`components/NotFound24.jsx`) — 2 ส่วนนี้ย้ายมาจาก /kpi ส่งผ่าน prop `extra` ของ `AreaReportPage` · **/herb10** = % หน่วยบริการที่มียาสมุนไพรรหัสถูกต้อง (รหัส 24 หลักไม่ซ้ำ) ≥ 10 รายการ — ไม่มีตารางรายชื่อหน่วยบริการแยก: กดแถวในตารางแยกพื้นที่ (`REPORTS.herb10.areaModal`) → modal หน่วยบริการในเขต/จังหวัด/อำเภอนั้น + จำนวนและชื่อยา กดหน่วยบริการเพื่อกางรายการยาเต็ม (`components/AreaHospsRow.jsx`, `getHerb10Hosps`) — Excel ของหน้าต่างนี้ `/api/herb10/area-hosps` (sheet หน่วยบริการ + sheet รายการยาของแต่ละหน่วยบริการ `getHerb10HospDrugs`) · ระดับอำเภอกดหน่วยบริการ → modal รายการยา (`components/HospDrugsRow.jsx`) · server action `app/herb10/actions.js` · ทั้ง 3 เมนูกำหนดใน `REPORTS` (กลุ่ม, SQL ฐาน 1 แถว = 1 หน่วยนับ, ตารางรายการ) ใช้หน้า `AreaReportPage` ร่วมกัน · ตารางรายการแสดงบนหน้า `LIST_LIMIT` (200) แถว Excel ครบจาก `/api/area-report/<report>/<list>` · Excel ทุกตาราง · `getAreaReport` (เก็บผลด้วย `lib/memo.js`) · ใช้ `KpiFilter` (`action` = path ของเมนู) และ `parseKpiQuery`/`scopeWhere` ร่วมกับ /kpi |
| `app/drugcat` (+ `actions.js`, `lib/drugcat.js`, `components/DrugcatChecker.jsx`) | เมนู **วิเคราะห์ DrugCat** (ไม่ต้อง login) — อัปโหลด Drug Catalogue ของหน่วยบริการ อ่านในเบราว์เซอร์ (ไม่เก็บไฟล์) → PRODUCTCAT = 3, HOSPDRUGCODE เลือก DATEEFFECTIVE ล่าสุด (ไม่นับอนาคต) → TMTID หา Drug Group / ED ใน `ttmt_master` + อัตราเบิก `drug_group_rates` + รหัส 24 หลักที่ TTMTID ตรงกันใน `drug_codes` (คอลัมน์ "รหัส 24 หลัก (ระบบ)" — 1 TTMTID มีได้หลายรหัส) (server action `lookupDrugcat`) · ถูกต้อง = มี Drug Group · ท้ายหน้า `components/DrugcatKpiCompare.jsx` กรอกรหัสหน่วยบริการ → เทียบ TMTID กับรหัสยาที่หน่วยบริการจ่ายในรายงานมูลค่ายา ปีล่าสุดที่เลือก (`kpiDrugsOfHosp` → `hospKpiDrugs`: รหัส 24 หลัก → TTMTID จาก `drug_codes`) ตารางเดียว คอลัมน์หมายเหตุ = ตรงกัน / มีเฉพาะใน DrugCat / มีเฉพาะในมูลค่ายา |
| `app/analysis` (+ `app/api/analysis/drug-usage`) | เมนู **วิเคราะห์รหัสยา** (ต้อง login) — ยาที่ใช้มาก แบ่ง 3 กลุ่มการเบิกจ่าย (`CLAIM_GROUPS`) + กราฟความเสียหาย (`components/UsageCharts.jsx`) + ผู้ผลิต (`getDrugUsage`, `usageByManufacturer` ใน `lib/kpi.js`, cache ในหน่วยความจำ) |
| `app/stats` | เมนู **สรุป** (ต้อง login) — สรุปมูลค่ายาสมุนไพรระดับประเทศ + สถิติฐานข้อมูลยา |
| `app/admin` | **ผู้ดูแลระบบ** — อัปโหลดไฟล์อ้างอิง, ดาวน์โหลดไฟล์ระบบ, อนุมัติ/ไม่อนุมัติค่าเป้าหมาย (ต้อง login · อนุมัติ = `ACCESS.approve` ผู้ดูแลขึ้นไป) |
| `app/targets` (+ `lib/targets.js`, `components/TargetForm.jsx`, `TargetTable.jsx`) | **ค่าเป้าหมาย** ระดับเขตสุขภาพ / จังหวัด / อำเภอ / หน่วยบริการ แยกกัน (`TARGET_LEVELS` — ไม่รวมจากระดับล่าง) (ต้อง login ด้วย ThaiD) — กรอกเป้า 3/6/9/12 เดือน (ยอดสะสมจาก 1 ต.ค.) → รออนุมัติที่ /admin → ค่าที่อนุมัติล่าสุดใช้คำนวณ % ในตาราง `KpiTargets` หน้า /kpi (`getAreaValues`) · แก้ไข = `/targets?edit=<id>` (`editableTarget`) ฟอร์มเติมค่าเดิม · `submitTarget` คำขอ pending ของผู้ส่งเดิม + พื้นที่เดิม = UPDATE ไม่สร้างแถวใหม่ · `listPendingTargets` แนบ `prev` (ค่าที่อนุมัติอยู่) · สถานะ replaced เก็บเป็นประวัติ ไม่แสดงบนหน้าเว็บ · ตาราง `KpiTargets` หน้า /kpi (สาธารณะ) แสดงผู้แก้ไขล่าสุด + วันที่ขอแก้ — ผู้ชมไม่ได้ login ได้ชื่อจาก `maskName` (ปิดตั้งแต่ฝั่งเซิร์ฟเวอร์ ห้ามส่งชื่อเต็มไปในแถวข้อมูล) |
| `app/login`, `app/api/auth/*`, `middleware.js` | **เข้าสู่ระบบด้วย ThaiD อย่างเดียว** (บัญชีทดสอบเอาออกแล้ว 2026-12-21 · `THAID_FULL_ACCESS=on` = ทุกบัญชี ThaiD เข้าทุกเมนูชั่วคราว) — `lib/auth.js` (session, `ACCESS` สิทธิ์ขั้นต่ำของแต่ละส่วน, dev = `THAID_DEV_CIDS`), `lib/auth-db.js` (data/auth.db: ผู้ใช้ + ประวัติเข้าใช้) |
| `app/privacy`, `app/terms` (+ `components/LegalPage.jsx`, `lib/site.js`) | นโยบายความเป็นส่วนตัว / ข้อกำหนดการใช้งาน — **แก้สิ่งที่ระบบเก็บ (ข้อมูลผู้ใช้, cookie, log) ต้องแก้ /privacy ในงานเดียวกัน** |
| `app/dev` | **ผู้พัฒนา** — รายชื่อผู้ใช้, ตั้ง role (user/admin), ประวัติเข้าใช้ (เฉพาะ dev) |
| `app/api/v1/[[...path]]`, `app/api/mcp` | REST API / MCP — เรียกเครื่องมือชุดเดียวกันใน `lib/agent-tools.js` (MCP ใช้เฉพาะ `MCP_TOOLS` = group `drug`) |
| `app/api/export`, `app/api/kpi/not-found-24` | ดาวน์โหลด Excel ข้อมูลทั้งหมด (เกินที่แสดงบนหน้า) |
| `app/llms.txt`, `app/api-docs` | บอก AI/คนว่ามี API อะไร · `app/api-docs/swagger` = Swagger UI (`components/SwaggerUI.jsx`, swagger-ui-dist) อ่าน `/api/v1/openapi.json` — ค่าตัวอย่างตั้งที่ `example`/`body` ใน `lib/openapi.js` |
| `lib/drugs.js` | query ข้อมูลยา (`drug_lookup` ใน herb.db) |
| `lib/drug-check.js` | ตรวจรายการยาที่ HIS ส่งมา (`POST /api/v1/drugs/check`, MCP `check_drug_list`) — กติกาเดียวกับการคำนวณมูลค่ายา |
| `lib/kpi.js` | query มูลค่ายาสมุนไพร (kpi.db) — `resolveSets`, `getCompareReport`, `getCodeErrors` + `getCodeErrorDetail` (กดแถวในตารางรหัสผิด → modal แยกตามหน่วยบริการ `components/CodeErrorDetail.jsx` — ไม่ลิงก์ไปหน้าพื้นที่), `resolveSnapshots`/`getSnapshotCompare`, `getDrugUsage` + `USAGE_CATS` (4 ประเภทการใช้) → `CLAIM_GROUPS` (3 กลุ่มการเบิกจ่าย), `EXCLUDED_ZONES` |
| `lib/agent-tools.js` | เครื่องมือ 9 ตัวสำหรับ AI (drug 6 · kpi 3) (`search_drugs`, `get_drug_by_code24`, `check_drug_list`, `kpi_report`, `kpi_find_area`, …) — **แก้ที่นี่ที่เดียว** REST/MCP ได้ผลพร้อมกัน · ทุกตัวต้องมี `group: 'drug' | 'kpi'` (kpi ไม่ออก MCP); `lib/openapi.js` สร้างเอกสารจาก schema ของเครื่องมือ |
| `lib/scheduler.js` + `instrumentation.js` (+ `scripts/cluster.js`, `lib/cluster.js`) | ตั้งเวลาดึง opendata 22:00 (เฉพาะ `npm start`, ทำที่ worker 1), retry 5 ครั้ง, ล็อก `data/fetch.lock` |
| `scripts/smoke-test.js`, `.github/` | smoke test 28 รายการ (หน้าเว็บ, เข้าสู่ระบบ, REST, MCP), CI (GitHub Actions), PR template |
| `lib/nav.js`, `components/SiteNav.jsx` | เมนูหลักแบบ **sidebar** ติดซ้าย (จอ `lg` ขึ้นไป · กดโลโก้เพื่อย่อเหลือไอคอน/ขยาย จำใน localStorage + `<html data-sidebar>` ตั้งก่อนแสดงผลใน `app/layout.jsx`, ระยะเนื้อหา `.app-shell` ใน `globals.css`) · จอเล็ก = แถบบน + ลิ้นชักจากซ้าย · เมนูหลัก + กลุ่มสำหรับเจ้าหน้าที่ (ต้อง login, ทอง) · ลิงก์ API อยู่ที่ footer · ไอคอน + คำอธิบายสั้นตั้งที่ `NAV` |
| `scripts/import.js` + `schema.sql` | สร้าง herb.db; `scripts/kpi-lib.js` + `import-kpi.js` สร้าง kpi.db; `scripts/reference-files.js` ไฟล์อ้างอิง (`publicfiles/<ชื่อไฟล์>/` เก็บทุกรุ่น ใช้รุ่นใหม่สุด) + ตรวจรูปแบบไฟล์ที่อัปโหลด |

ฐานข้อมูล (ไม่อยู่ใน git — สร้างจากสคริปต์):
- `data/herb.db`: `drug_codes`, `ttmt_master`, `drug_group_rates`, `gmp_manufacturers` (รหัสผู้ผลิต GMP — ไฟล์ไม่บังคับ, `manufacturer_code` 5 หลัก ↔ `drug_codes.manufacturer_code`, ใช้ในเมนู /gmp ผ่าน `manufacturer_gmp` ใน kpi.db), `meta`, view `drug_lookup`
- `data/auth.db`: `users` (cid_hash, cid_masked, name, role), `login_log` — สร้างเองตอน login ครั้งแรก · `area_targets` (ค่าเป้าหมาย: level zone/province/district/hosp + code, status pending/approved/rejected/replaced — ตาราง `hosp_targets` รุ่นแรกย้ายเข้าเองอัตโนมัติ) — สร้างเองตอนใช้ครั้งแรก
- `data/kpi.db`: `datasets` (1 ไฟล์ = 1 dataset), `sttm4` (หน่วยบริการ × รหัสยา), `kpi_hosp` (สรุปรายหน่วยบริการ — ดัชนี `health_zone`/`province_code`/`district_code` + `ds`, สคริปต์นำเข้ารัน `ANALYZE` ท้ายทุกครั้ง), `dtam24`, `herbal_drug_master_11`, `manufacturer_gmp` (ผู้ผลิตทุกรายจาก `drug_codes` + `is_gmp` (ISGMP) และมาตรฐานจาก `gmp_manufacturers` — รหัสซ้ำ: มีแถวใด ISGMP 1 = 1), `health_office`, `health_office_type`

## กติกาข้อมูล (อย่าเปลี่ยนโดยไม่ถามเจ้าของโปรเจกต์)

- ไฟล์รหัส 24 หลัก: ใช้เฉพาะ sheet **เดี่ยว + ตำรับ** (ไม่ใช้ sheet ยกเลิก) · 1 แถวใน Excel = 1 แถวในฐานข้อมูล (รหัส 24 หลักซ้ำได้ — TTMTID ต่างกัน)
- เชื่อม `TTMTID` ↔ `TTMTCode` ใน Master · ไม่พบใน Master หรือ `Drug_Group_Nhso` ว่าง → แสดง **"ไม่มี Drug Group"**
- มูลค่ายาสมุนไพร: มูลค่า = `vs_uc` × `price` ของกลุ่มยา 11 หลัก (`herbal_drug_master_11`) · กลุ่มที่ไม่พบ = 0 บาท และแสดงเป็น **"ไม่พบรายการยาหรือรายการยาถูกยกเลิกรหัส"**
- **ไม่นับเขตสุขภาพที่ 13** และหน่วยบริการที่ไม่พบเขต (`EXCLUDED_ZONES`)
- อัตรารหัสยาที่ผิดพลาด = รหัส (หลังล้าง) ที่ไม่พบในไฟล์รหัส 24 หลัก ÷ ทั้งหมด นับตาม **รายการยา (หน่วยบริการ × รหัสยา)** · คอลัมน์ "เปลี่ยนแปลง" แสดงเป็น **%**
- **เมนูความถูกต้องของรหัสยา (/accuracy) นับรหัสยาไม่ซ้ำในพื้นที่** (รหัสเดียวกันจากหลายหน่วยบริการนับ 1 — เจ้าของโปรเจกต์ขอ 2026-12-24): `REPORTS.accuracy.distinct`, `KpiCodeErrors byCode` · แถวรวมนับใหม่ทั้งพื้นที่ (ไม่ใช่ผลรวมแถวย่อย) · /stats, API `code_error_rate_pct`, `check_drug_list` ยังนับตามรายการยา (หน่วยบริการ × รหัสยา)
- เทียบได้เฉพาะ **ปีงบประมาณ 2569 กับ 2570** (ไม่แสดงปี 2568 — `FIRST_YEAR` ใน `lib/kpi.js`) (opendata มีข้อมูลปี 2570 จริงตั้งแต่ 17 พ.ย. 2569) · ไฟล์บันทึกในโฟลเดอร์ของปีที่ดึงได้จริงเสมอ (`fetchYear` ใน manifest ตรงกับโฟลเดอร์) · ปี 2569 ใช้ไฟล์ ณ 16 พ.ย. 2569 ไฟล์เดียว ไฟล์อื่นของปีนั้นซ่อน (`PINNED_FILES` ใน `scripts/kpi-lib.js`) · ไม่แสดงคำเตือนว่าปี 2570 ยังไม่ครบปี (เจ้าของโปรเจกต์ขอเอาออก 2026-11-23)
- กลุ่มการเบิกจ่าย (`CLAIM_GROUPS`): นับมูลค่ายาแต่ไม่มี Drug Group = เบิกไม่ได้แต่รู้ยอดเงิน · ไม่พบรหัส 24 หลัก หรือไม่นับมูลค่ายาและไม่มี Drug Group = เบิกไม่ได้ไม่รู้ยอดเงิน · มี Drug Group = เบิกได้
- ข้อมูลยาและมูลค่ายาสมุนไพรเปิดให้ทุกคนอ่าน (API/MCP ไม่ใช้ key) — ตัดสินใจแล้ว

## ขั้นตอนทำงานร่วมกัน (git ปกติ)

1. `git checkout main && git pull` แล้วแตก branch (`feat/...`, `fix/...`, `docs/...`) — push ตรงเข้า `main` ไม่ได้ (branch protection: ต้องผ่าน PR + CI)
2. แก้โค้ด → `npm run check` ผ่าน → `npm run dev` แล้วเปิดหน้าที่แก้ (`npm run test:smoke` ช่วยตรวจรวม)
3. commit ข้อความภาษาอังกฤษสั้น ๆ → push branch → เปิด PR — CI (`.github/workflows/ci.yml`) ตรวจ lint + build + smoke test ให้อัตโนมัติ
4. CI ผ่าน → merge เข้า `main` · แตะกติกาข้อมูล (หัวข้อด้านบน) ให้ถามเจ้าของโปรเจกต์ก่อน
5. deploy บนเครื่องเซิร์ฟเวอร์จริง: `git pull` → `systemctl stop herbcenter` → `npm ci` (ถ้า package-lock เปลี่ยน) → `npm run check` → `systemctl start herbcenter` → `npm run test:smoke -- http://localhost:4000`
   - merge แบบ squash (ข้อความ commit มี `(#เลข PR)`) · หลัง merge ที่ต้องส่งประกวด ให้สร้าง ZIP ใหม่ด้วย `git archive --format=zip --prefix=data_herb/ -o Hackaton/04_SourceCode/ControlAlternateAI_SourceCode_Round1.zip main`
6. เปลี่ยนพฤติกรรม/การตั้งค่า → อัปเดต README.md หรือ PLAN.md ในงานเดียวกัน

## สิ่งที่ห้าม / ต้องระวัง

- ห้าม commit `.env`, `data/*.db`, `logs/`, `publicfiles/opendata-*/*.xlsx` ที่ยังไม่อยู่ใน git (อยู่ใน `.gitignore` แล้ว) และห้ามใส่รหัสผ่าน/API key ลงในโค้ดหรือเอกสาร
- ค่าลับอยู่ใน `.env`: `THAID_CLIENT_ID`, `THAID_CLIENT_SECRET`, `THAID_DEV_CIDS` (repo เป็น public — ห้ามเขียนค่าเหล่านี้ในโค้ด/เอกสาร) — ถามเจ้าของโปรเจกต์ ส่งกันทางช่องทางส่วนตัว ห้ามโพสต์ใน issue/PR/แชทกลุ่ม · เครื่องทีมไม่มีค่าเหล่านี้ก็พัฒนาได้ (แค่เข้าสู่ระบบไม่ได้)
- ห้ามเก็บเลขบัตรประชาชนเต็มลงฐานข้อมูลหรือ log — `data/auth.db` เก็บ sha256 + เลขที่ปิดบางส่วนเท่านั้น
- PowerShell 5.1 `Set-Content -Encoding utf8` ใส่ BOM หน้าไฟล์ — ใช้เครื่องมือแก้ไฟล์ของ Claude หรือ Bash แทน
- ไฟล์ใช้ LF (`.gitattributes`) — คำเตือน CRLF ตอน `git add` บน Windows เป็นเรื่องปกติ
- `instrumentation.js` ต้องคงรูปแบบ `if (process.env.NEXT_RUNTIME === 'nodejs') { await import(...) }` — ถ้าเขียนแบบ early return, `npm run dev` จะ bundle `lib/scheduler` (fs/path) ให้ edge runtime แล้วทุกหน้าตอบ 500
- push ไฟล์ใน `.github/workflows/` ต้องมีสิทธิ์ `workflow` ใน token ของ gh — ถ้าถูกปฏิเสธ รัน `gh auth refresh -h github.com -s workflow`
