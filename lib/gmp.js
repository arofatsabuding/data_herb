// รายงานยาสมุนไพร GMP — นับรายการยา (หน่วยบริการ × รหัสยา) แยกตามมาตรฐานการผลิตของผู้ผลิต
// ผู้ผลิต = รหัสผู้ผลิต 5 หลักท้ายรหัส 24 หลัก → มาตรฐานจากไฟล์รหัสผู้ผลิต GMP (ตาราง manufacturer_gmp ใน kpi.db)
// GMP = ISGMP 1 ในไฟล์ (รวมผู้ผลิตที่ได้รับยกเว้น) · ไม่ใช่ GMP = ISGMP 0 · ไม่มีในไฟล์ GMP = รหัสผู้ผลิตไม่อยู่ในไฟล์ (แยกกลุ่ม)
// ไม่นับรหัสที่ไม่พบในไฟล์รหัส 24 หลัก (รหัสผิด — ไม่รู้ผู้ผลิต) เลย
import { getKpiDb } from './db';
import { VIEWS, childLabel, dsWhere, getAreaInfo, mergeByYear, scopeWhere } from './kpi';

// ลำดับ = ลำดับคอลัมน์ในตาราง · tone = สีของแถบ/ป้าย (Tailwind)
export const GMP_CATS = [
  { key: 'gmp', label: 'GMP', desc: 'ISGMP = 1 (รวมผู้ผลิตที่ได้รับยกเว้น)', bar: 'bg-emerald-500', badge: 'bg-emerald-100 text-emerald-700' },
  { key: 'none', label: 'ไม่ใช่ GMP', desc: 'ISGMP = 0 ในไฟล์ GMP', bar: 'bg-amber-400', badge: 'bg-amber-100 text-amber-800' },
  { key: 'missing', label: 'ไม่มีในไฟล์ GMP', desc: 'รหัสผู้ผลิตไม่อยู่ในไฟล์รหัสผู้ผลิต GMP', bar: 'bg-gray-400', badge: 'bg-gray-100 text-gray-600' },
];
export const GMP_KEYS = GMP_CATS.map((c) => c.key);
export const gmpCat = (key) => GMP_CATS.find((c) => c.key === key) || GMP_CATS[2];

const CAT_SQL = `CASE WHEN g.is_gmp = 1 THEN 'gmp' WHEN g.is_gmp = 0 THEN 'none' ELSE 'missing' END`;
const COUNTS = `COUNT(*) rows, ${GMP_KEYS.map((k) => `SUM(${CAT_SQL} = '${k}') ${k}`).join(', ')}`;
const FROM = `FROM sttm4 s
  JOIN kpi_hosp h ON h.ds = s.ds AND h.hospcode = s.hospcode
  JOIN dtam24 d ON d.code24 = s.did_clean
  LEFT JOIN manufacturer_gmp g ON g.code = substr(d.code24, 20, 5)`;

// มีตาราง manufacturer_gmp (พร้อมคอลัมน์ is_gmp) แล้วหรือยัง — kpi.db รุ่นเก่า = ยังไม่มี จนกว่าจะนำเข้าตารางอ้างอิงใหม่
// (npm run import:kpi -- --references หรืออัปโหลดไฟล์อ้างอิงที่หน้าผู้ดูแลระบบ)
export function gmpAvailable() {
  const db = getKpiDb();
  return Boolean(db?.prepare("SELECT 1 FROM pragma_table_info('manufacturer_gmp') WHERE name = 'is_gmp'").get());
}

/**
 * รายงาน GMP ของพื้นที่ที่เลือก
 * → { area, totals: { ปี: { rows, gmp, none, missing } }, children, manufacturers, drugs } หรือ null (ไม่พบพื้นที่)
 * children = แถวย่อย (เขต / จังหวัด / อำเภอ / หน่วยบริการ) · drugs = รายการยาของหน่วยบริการ (เฉพาะระดับหน่วยบริการ)
 * nonGmp = รายการยา (หน่วยบริการ × รหัสยา) ปีล่าสุดที่ไม่ใช่ GMP หรือไม่มีในไฟล์ GMP
 * manufacturers = ผู้ผลิตในพื้นที่ นับรายการยา + จำนวนหน่วยบริการ · ทุกส่วนนับเฉพาะรหัสที่พบในไฟล์รหัส 24 หลัก
 */
// เปลี่ยนเลขนี้ทุกครั้งที่รูปแบบผลลัพธ์ของ getGmpReport เปลี่ยน — กัน cache รุ่นเก่า (npm run dev เก็บ globalThis ข้าม hot reload)
const REPORT_VERSION = 3;

export function getGmpReport(q, sets) {
  // ผลเดิมใช้ซ้ำได้จนกว่าไฟล์ข้อมูล (dataset) หรือตารางผู้ผลิต GMP จะเปลี่ยน — ระดับประเทศใช้เวลาหลายวินาที
  const db = getKpiDb();
  const stamp = JSON.stringify([
    REPORT_VERSION,
    db.prepare(`SELECT COUNT(*) n, GROUP_CONCAT(code || COALESCE(is_gmp, '')) s FROM manufacturer_gmp`).get(),
    db.prepare(`SELECT GROUP_CONCAT(imported_at) t FROM datasets WHERE id IN (${sets.map((x) => Number(x.ds)).join(',')})`).get().t,
  ]);
  const cache = globalThis.__gmpReport?.db === db && globalThis.__gmpReport.stamp === stamp ? globalThis.__gmpReport : (globalThis.__gmpReport = { db, stamp, map: new Map() });
  const key = JSON.stringify([q.view, q.zone, q.province, q.district, q.hosp, q.type, sets.map((x) => x.ds)]);
  if (!cache.map.has(key)) {
    if (cache.map.size >= 30) cache.map.delete(cache.map.keys().next().value);
    cache.map.set(key, buildGmpReport(db, q, sets));
  }
  return cache.map.get(key);
}

function buildGmpReport(db, q, sets) {
  const area = getAreaInfo(q);
  if (!area) return null;
  const scope = scopeWhere(q, 'h');
  const dsw = dsWhere(sets, 's.ds');
  const params = { ...scope.params, ...dsw.params };
  const where = `WHERE ${scope.sql} AND ${dsw.sql}`;
  const yearOf = Object.fromEntries(sets.map((s) => [s.ds, s.year]));

  const V = VIEWS[q.view];
  const childRows = V.child
    ? db
        .prepare(`SELECT s.ds, h.${V.key} key, MAX(h.${V.name}) name, MAX(h.health_zone) zone, ${COUNTS} ${FROM} ${where} GROUP BY s.ds, h.${V.key}`)
        .all(params)
    : [];
  const children = mergeByYear(childRows, (r) => r.key ?? '', sets).map((c) => ({ ...c, label: childLabel(q, c) }));

  // ยอดรวม = ผลรวมของแถวย่อย (ไม่ต้องอ่านข้อมูลซ้ำ) · ระดับหน่วยบริการไม่มีแถวย่อย → query เอง
  const totals = {};
  const fields = ['rows', ...GMP_KEYS];
  for (const r of V.child ? childRows : db.prepare(`SELECT s.ds, ${COUNTS} ${FROM} ${where} GROUP BY s.ds`).all(params)) {
    const t = (totals[yearOf[r.ds]] ??= Object.fromEntries(fields.map((f) => [f, 0])));
    for (const f of fields) t[f] += Number(r[f] || 0);
  }

  const manufacturers = mergeByYear(
    db
      .prepare(
        `SELECT s.ds, substr(d.code24, 20, 5) key, MAX(g.name) name, MAX(${CAT_SQL}) cat,
                COUNT(*) rows, COUNT(DISTINCT s.hospcode) hosp_count
           ${FROM} ${where}
          GROUP BY s.ds, substr(d.code24, 20, 5)`
      )
      .all(params),
    (r) => r.key,
    sets
  );

  const drugs =
    q.view === 'hosp'
      ? mergeByYear(
          db
            .prepare(
              `SELECT s.ds, COALESCE(s.did_clean, '') key, MAX(s.didstd) didstd, MAX(d.drug_name) drug_name,
                      MAX(g.code) mcode, MAX(g.name) manufacturer, MAX(${CAT_SQL}) cat, SUM(s.vs_uc) vs_uc
                 ${FROM} ${where}
                GROUP BY s.ds, s.did_clean`
            )
            .all(params),
          (r) => r.key,
          sets
        )
      : [];

  const last = sets[sets.length - 1].ds;
  const nonGmp = db
    .prepare(
      `SELECT s.hospcode, MAX(h.name) hosp_name, MAX(h.district) district, MAX(h.province) province,
              COALESCE(s.did_clean, '') code24, MAX(s.didstd) didstd, MAX(d.drug_name) drug_name,
              MAX(g.code) mcode, MAX(g.name) manufacturer, MAX(${CAT_SQL}) cat, SUM(s.vs_uc) vs_uc
         ${FROM} ${where} AND s.ds = @last AND (g.is_gmp IS NULL OR g.is_gmp <> 1)
        GROUP BY s.hospcode, s.did_clean
        ORDER BY cat DESC, SUM(s.vs_uc) DESC`
    )
    .all({ ...params, last });

  return { area, totals, children, manufacturers, drugs, nonGmp };
}
