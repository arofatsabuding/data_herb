// รายงานแยกกลุ่มทุกระดับพื้นที่ (หน่วยบริการ → ประเทศ) ที่หน้าตาเหมือนกัน — ใช้กับเมนู
//   /gmp       ยาสมุนไพร GMP            นับรายการยา แยกตามมาตรฐานผู้ผลิต
//   /accuracy  ความถูกต้องของรหัสยา      นับรายการยา แยกรหัสถูก / ผิด
//   /herb10    ยาสมุนไพรมากกว่า 10 รายการ นับหน่วยบริการ แยกผ่าน / ไม่ผ่าน
// แต่ละรายงาน = REPORTS[key] กำหนด: กลุ่ม (cats), ตารางฐาน (base: 1 แถว = 1 หน่วยนับ มี ds, hospcode, cat)
// และตารางรายการ (lists — ปีล่าสุด แสดงบนหน้าไม่เกิน LIST_LIMIT แถว ดาวน์โหลด Excel ครบที่ /api/area-report/<key>)
// หน้าเว็บ: components/AreaReportPage.jsx
import { getKpiDb } from './db';
import { NOT_IN_GROUP, VIEWS, childLabel, dsWhere, getAreaInfo, mergeByYear, scopeWhere } from './kpi';

export const LIST_LIMIT = 200;

// เปลี่ยนเลขนี้ทุกครั้งที่รูปแบบผลลัพธ์เปลี่ยน — กัน cache รุ่นเก่า (npm run dev เก็บ globalThis ข้าม hot reload)
const REPORT_VERSION = 1;

// สีของกลุ่ม (Tailwind — tailwind.config.js อ่าน lib/ ด้วย)
const TONE = {
  good: { bar: 'bg-emerald-500', badge: 'bg-emerald-100 text-emerald-700' },
  warn: { bar: 'bg-amber-400', badge: 'bg-amber-100 text-amber-800' },
  gray: { bar: 'bg-gray-400', badge: 'bg-gray-100 text-gray-600' },
  bad: { bar: 'bg-rose-400', badge: 'bg-rose-100 text-rose-700' },
};

// แถวรายการยา: sttm4 × หน่วยบริการ (+ รหัส 24 หลัก, ผู้ผลิต GMP)
const ITEM_FROM = `FROM sttm4 s
  JOIN kpi_hosp h ON h.ds = s.ds AND h.hospcode = s.hospcode`;
const GMP_JOIN = `JOIN dtam24 d ON d.code24 = s.did_clean
  LEFT JOIN manufacturer_gmp g ON g.code = substr(d.code24, 20, 5)`;
const GMP_CAT = `CASE WHEN g.is_gmp = 1 THEN 'gmp' WHEN g.is_gmp = 0 THEN 'none' ELSE 'missing' END`;
const HOSP_COLS = `s.hospcode, MAX(h.name) hosp_name, MAX(h.district) district, MAX(h.province) province`;
const CODE_COLS = `COALESCE(s.did_clean, '') code24, MAX(s.didstd) didstd`;

// คอลัมน์ของตารางรายการ: type = hosp (ลิงก์ไปหน่วยบริการ) / code / text / mfr (ผู้ผลิต + รหัส) / badge (กลุ่ม) / num (มีผลรวมท้ายตาราง)
const C = {
  hosp: { key: 'hosp', label: 'หน่วยบริการ', type: 'hosp' },
  code: { key: 'code', label: 'รหัสยา 24 หลัก', type: 'code' },
  sent: { key: 'code', label: 'รหัสที่ส่งมา', type: 'code' },
  drug: { key: 'drug_name', label: 'ชื่อยา', type: 'text' },
  mfr: { key: 'manufacturer', label: 'ผู้ผลิต', type: 'mfr' },
  vs: { key: 'vs_uc', label: 'ครั้งที่จ่าย UC', type: 'num' },
};

export const REPORTS = {
  gmp: {
    key: 'gmp',
    path: '/gmp',
    menu: 'ยาสมุนไพร GMP',
    title: 'ยาสมุนไพรจากผู้ผลิตมาตรฐาน GMP',
    unit: 'รายการยา',
    shareLabel: 'สัดส่วนรายการยา GMP',
    goodLabel: '% GMP',
    note: 'นับตาม รายการยา (หน่วยบริการ × รหัสยา) ในรายงานมูลค่ายาสมุนไพร · ผู้ผลิต = รหัสผู้ผลิต 5 หลักท้ายรหัส 24 หลัก เทียบกับไฟล์รหัสผู้ผลิต GMP — ISGMP 1 = GMP (รวมยกเว้น), ISGMP 0 = ไม่ใช่ GMP, รหัสผู้ผลิตไม่อยู่ในไฟล์ = ไม่มีในไฟล์ GMP · ไม่นับรหัสยาที่ไม่พบในไฟล์รหัส 24 หลัก',
    summaryTitle: 'สรุปรายการยาแยกตามมาตรฐานผู้ผลิต',
    good: 'gmp',
    cats: [
      { key: 'gmp', label: 'GMP', desc: 'ISGMP = 1 (รวมผู้ผลิตที่ได้รับยกเว้น)', ...TONE.good },
      { key: 'none', label: 'ไม่ใช่ GMP', desc: 'ISGMP = 0 ในไฟล์ GMP', ...TONE.warn },
      { key: 'missing', label: 'ไม่มีในไฟล์ GMP', desc: 'รหัสผู้ผลิตไม่อยู่ในไฟล์รหัสผู้ผลิต GMP', ...TONE.gray },
    ],
    // kpi.db รุ่นเก่าที่ยังไม่มี manufacturer_gmp.is_gmp → ยังใช้ไม่ได้
    available: (db) => Boolean(db.prepare("SELECT 1 FROM pragma_table_info('manufacturer_gmp') WHERE name = 'is_gmp'").get()),
    unavailable: 'ยังไม่มีข้อมูลผู้ผลิต GMP — ผู้ดูแลระบบอัปโหลดไฟล์รหัสผู้ผลิต GMP ที่หน้าผู้ดูแลระบบ หรือรัน npm run import:kpi',
    stamp: (db) => db.prepare(`SELECT COUNT(*) n, GROUP_CONCAT(code || COALESCE(is_gmp, '')) s FROM manufacturer_gmp`).get(),
    base: (ds) => `SELECT s.ds, s.hospcode, ${GMP_CAT} cat FROM sttm4 s ${GMP_JOIN} WHERE ${ds('s.ds')}`,
    lists: [
      {
        id: 'drugs',
        views: ['hosp'],
        title: 'รายการยาของหน่วยบริการ',
        desc: 'เรียงตามมาตรฐานผู้ผลิต แล้วตามจำนวนครั้งที่จ่าย UC',
        columns: [C.code, C.drug, C.mfr, { key: 'cat', label: 'มาตรฐาน', type: 'badge' }, C.vs],
        sql: (w) => `SELECT ${CODE_COLS}, MAX(d.drug_name) drug_name, MAX(g.code) mcode, MAX(g.name) manufacturer, MAX(${GMP_CAT}) cat, SUM(s.vs_uc) vs_uc
          ${ITEM_FROM} ${GMP_JOIN} WHERE ${w} GROUP BY s.did_clean
          ORDER BY CASE MAX(${GMP_CAT}) WHEN 'gmp' THEN 1 WHEN 'none' THEN 2 ELSE 3 END, SUM(s.vs_uc) DESC`,
      },
      {
        id: 'non_gmp',
        tone: 'amber',
        title: 'รายการยาที่ไม่ใช่ GMP',
        desc: 'ไม่ใช่ GMP และไม่มีในไฟล์ GMP · นับตามหน่วยบริการ × รหัสยา · เรียงตามกลุ่ม แล้วตามครั้งที่จ่าย UC',
        empty: 'ไม่มีรายการยาที่ไม่ใช่ GMP ในพื้นที่นี้',
        columns: [C.hosp, C.code, C.drug, C.mfr, { key: 'cat', label: 'มาตรฐาน', type: 'badge' }, C.vs],
        sql: (w) => `SELECT ${HOSP_COLS}, ${CODE_COLS}, MAX(d.drug_name) drug_name, MAX(g.code) mcode, MAX(g.name) manufacturer, MAX(${GMP_CAT}) cat, SUM(s.vs_uc) vs_uc
          ${ITEM_FROM} ${GMP_JOIN} WHERE ${w} AND (g.is_gmp IS NULL OR g.is_gmp <> 1)
          GROUP BY s.hospcode, s.did_clean ORDER BY MAX(${GMP_CAT}) DESC, SUM(s.vs_uc) DESC`,
      },
      {
        id: 'manufacturers',
        title: 'ผู้ผลิตในพื้นที่',
        desc: 'เรียงจากจำนวนรายการยามากไปน้อย',
        columns: [
          { key: 'name', label: 'ผู้ผลิต', type: 'text' },
          { key: 'mcode', label: 'รหัสผู้ผลิต', type: 'code' },
          { key: 'cat', label: 'มาตรฐาน', type: 'badge' },
          { key: 'rows', label: 'รายการยา', type: 'num' },
          { key: 'hosp_count', label: 'หน่วยบริการ', type: 'num', noSum: true },
        ],
        sql: (w) => `SELECT substr(d.code24, 20, 5) mcode, MAX(g.name) name, MAX(${GMP_CAT}) cat, COUNT(*) rows, COUNT(DISTINCT s.hospcode) hosp_count
          ${ITEM_FROM} ${GMP_JOIN} WHERE ${w} GROUP BY substr(d.code24, 20, 5) ORDER BY COUNT(*) DESC, mcode`,
      },
    ],
  },

  accuracy: {
    key: 'accuracy',
    path: '/accuracy',
    menu: 'ความถูกต้องของรหัสยา',
    title: 'ความถูกต้องของรหัสยาสมุนไพร',
    unit: 'รายการยา',
    shareLabel: 'สัดส่วนรายการยาที่รหัสถูกต้อง',
    goodLabel: '% ถูกต้อง',
    note: 'นับตาม รายการยา (หน่วยบริการ × รหัสยา) ในรายงานมูลค่ายาสมุนไพร · ถูกต้อง = รหัสที่ส่งมา (หลังล้างอักขระ) พบในไฟล์รหัสยาแผนไทย 24 หลัก · ผิด = ไม่พบ รวมรหัสว่างหรือไม่ครบหลัก',
    summaryTitle: 'สรุปรายการยาแยกตามความถูกต้องของรหัส',
    good: 'ok',
    cats: [
      { key: 'ok', label: 'รหัสถูกต้อง', desc: 'พบในไฟล์รหัสยาแผนไทย 24 หลัก', ...TONE.good },
      { key: 'bad', label: 'รหัสผิด', desc: 'ไม่พบในไฟล์รหัส 24 หลัก (รวมรหัสว่าง / ไม่ครบหลัก)', ...TONE.bad },
    ],
    base: (ds) =>
      `SELECT s.ds, s.hospcode, CASE WHEN d.code24 IS NULL THEN 'bad' ELSE 'ok' END cat
         FROM sttm4 s LEFT JOIN dtam24 d ON d.code24 = s.did_clean WHERE ${ds('s.ds')}`,
    lists: [
      {
        id: 'drugs',
        views: ['hosp'],
        title: 'รายการยาของหน่วยบริการ',
        desc: 'รหัสผิดขึ้นก่อน แล้วเรียงตามจำนวนครั้งที่จ่าย UC',
        columns: [C.sent, C.drug, { key: 'group11', label: 'กลุ่มยา 11 หลัก', type: 'text' }, { key: 'cat', label: 'ผลตรวจ', type: 'badge' }, C.vs],
        sql: (w) => `SELECT ${CODE_COLS}, MAX(d.drug_name) drug_name, MAX(COALESCE(m.full_name, '${NOT_IN_GROUP}')) group11,
            MAX(CASE WHEN d.code24 IS NULL THEN 'bad' ELSE 'ok' END) cat, SUM(s.vs_uc) vs_uc
          ${ITEM_FROM} LEFT JOIN dtam24 d ON d.code24 = s.did_clean LEFT JOIN herbal_drug_master_11 m ON m.code11 = s.code11
          WHERE ${w} GROUP BY s.did_clean ORDER BY MAX(d.code24 IS NULL) DESC, SUM(s.vs_uc) DESC`,
      },
      {
        id: 'bad_codes',
        tone: 'rose',
        title: 'รายการยาที่รหัสผิด',
        desc: 'รหัสที่ส่งมาไม่พบในไฟล์รหัส 24 หลัก · นับตามหน่วยบริการ × รหัสยา · เรียงตามครั้งที่จ่าย UC',
        empty: 'ไม่มีรหัสยาที่ผิดในพื้นที่นี้',
        columns: [C.hosp, C.sent, { key: 'code11', label: 'กลุ่มยา 11 หลัก', type: 'code' }, { key: 'group11', label: 'ชื่อกลุ่มยา', type: 'text' }, C.vs],
        sql: (w) => `SELECT ${HOSP_COLS}, ${CODE_COLS}, MAX(s.code11) code11, MAX(COALESCE(m.full_name, '${NOT_IN_GROUP}')) group11, SUM(s.vs_uc) vs_uc
          ${ITEM_FROM} LEFT JOIN dtam24 d ON d.code24 = s.did_clean LEFT JOIN herbal_drug_master_11 m ON m.code11 = s.code11
          WHERE ${w} AND d.code24 IS NULL GROUP BY s.hospcode, s.did_clean ORDER BY SUM(s.vs_uc) DESC`,
      },
    ],
  },

  herb10: {
    key: 'herb10',
    path: '/herb10',
    menu: 'ยาสมุนไพร > 10 รายการ',
    title: 'หน่วยบริการที่มียาสมุนไพรมากกว่า 10 รายการ',
    unit: 'หน่วยบริการ',
    shareLabel: 'สัดส่วนหน่วยบริการที่มียาสมุนไพรมากกว่า 10 รายการ',
    goodLabel: '% ผ่าน',
    note: 'นับตาม หน่วยบริการ ในรายงานมูลค่ายาสมุนไพร · 1 รายการ = รหัสยา 24 หลักไม่ซ้ำ ที่พบในไฟล์รหัสยาแผนไทย 24 หลัก (รหัสผิดไม่นับ) · ผ่าน = มากกว่า 10 รายการ (11 รายการขึ้นไป) ในปีงบประมาณนั้น',
    summaryTitle: 'สรุปหน่วยบริการตามจำนวนยาสมุนไพรที่ถูกต้อง',
    good: 'pass',
    // ระดับหน่วยบริการ: บอกจำนวนยาที่ถูกต้องแทนร้อยละ (มีแค่ 1 แห่ง)
    hospNote: (lists) => `มียาสมุนไพรที่รหัสถูกต้อง ${(lists.drugs || []).filter((d) => d.cat === 'ok').length} รายการ (เกณฑ์ มากกว่า 10 รายการ)`,
    cats: [
      { key: 'pass', label: 'มากกว่า 10 รายการ', desc: 'มียาสมุนไพรที่รหัสถูกต้อง 11 รายการขึ้นไป', ...TONE.good },
      { key: 'fail', label: '10 รายการหรือน้อยกว่า', desc: 'มียาสมุนไพรที่รหัสถูกต้องไม่เกิน 10 รายการ', ...TONE.warn },
    ],
    base: (ds) =>
      `SELECT s.ds, s.hospcode, CASE WHEN COUNT(DISTINCT d.code24) > 10 THEN 'pass' ELSE 'fail' END cat
         FROM sttm4 s LEFT JOIN dtam24 d ON d.code24 = s.did_clean WHERE ${ds('s.ds')} GROUP BY s.ds, s.hospcode`,
    lists: [
      {
        id: 'drugs',
        views: ['hosp'],
        title: 'รายการยาของหน่วยบริการ',
        desc: 'รหัสถูกต้องขึ้นก่อน (นับเป็นรายการ) · รหัสผิดไม่นับ',
        columns: [C.sent, C.drug, { key: 'cat', label: 'ผลตรวจ', type: 'badge', cats: 'accuracy' }, C.vs],
        sql: (w) => `SELECT ${CODE_COLS}, MAX(d.drug_name) drug_name, MAX(CASE WHEN d.code24 IS NULL THEN 'bad' ELSE 'ok' END) cat, SUM(s.vs_uc) vs_uc
          ${ITEM_FROM} LEFT JOIN dtam24 d ON d.code24 = s.did_clean
          WHERE ${w} GROUP BY s.did_clean ORDER BY MAX(d.code24 IS NULL), SUM(s.vs_uc) DESC`,
      },
      {
        id: 'hospitals',
        views: ['country', 'country_province', 'zone', 'province', 'district'],
        title: 'หน่วยบริการในพื้นที่',
        desc: 'เรียงจากจำนวนยาสมุนไพรที่ถูกต้องน้อยไปมาก (ไม่ผ่านขึ้นก่อน)',
        columns: [
          C.hosp,
          { key: 'valid_n', label: 'ยาที่ถูกต้อง (รายการ)', type: 'num', noSum: true },
          { key: 'all_n', label: 'รหัสทั้งหมดที่ส่งมา', type: 'num', noSum: true },
          { key: 'cat', label: 'ผล', type: 'badge' },
        ],
        sql: (w) => `SELECT ${HOSP_COLS}, COUNT(DISTINCT d.code24) valid_n, COUNT(*) all_n,
            CASE WHEN COUNT(DISTINCT d.code24) > 10 THEN 'pass' ELSE 'fail' END cat
          ${ITEM_FROM} LEFT JOIN dtam24 d ON d.code24 = s.did_clean
          WHERE ${w} GROUP BY s.hospcode ORDER BY COUNT(DISTINCT d.code24), s.hospcode`,
      },
    ],
  },
};

// หน่วยของตารางรายการ (ใช้ในหัวตาราง / แถวรวม)
export const listUnit = (list) => ({ manufacturers: 'ราย', hospitals: 'แห่ง' })[list.id] || 'รายการ';

export const catOf = (report, key) => report.cats.find((c) => c.key === key) || report.cats[report.cats.length - 1];

export function reportAvailable(report) {
  const db = getKpiDb();
  return Boolean(db) && (!report.available || report.available(db));
}

/**
 * รายงานของพื้นที่ที่เลือก
 * → { area, totals: { ปี: { rows, <cat>... } }, children, lists: { <id>: [...] } } หรือ null (ไม่พบพื้นที่)
 * rows = จำนวนหน่วยนับ (รายการยา หรือ หน่วยบริการ) · children = แถวย่อย (ไม่มีในระดับหน่วยบริการ)
 * lists = ตารางรายการของปีล่าสุด (ครบทุกแถว — หน้าเว็บตัดเหลือ LIST_LIMIT)
 */
export function getAreaReport(report, q, sets) {
  // ผลเดิมใช้ซ้ำได้จนกว่าไฟล์ข้อมูล (dataset) หรือข้อมูลอ้างอิงของรายงานจะเปลี่ยน — ระดับประเทศใช้เวลาหลายวินาที
  const db = getKpiDb();
  const stamp = JSON.stringify([
    REPORT_VERSION,
    report.stamp?.(db) ?? null,
    db.prepare(`SELECT GROUP_CONCAT(imported_at) t FROM datasets WHERE id IN (${sets.map((x) => Number(x.ds)).join(',')})`).get().t,
  ]);
  const store = (globalThis.__areaReports ??= {});
  const cache =
    store[report.key]?.db === db && store[report.key].stamp === stamp ? store[report.key] : (store[report.key] = { db, stamp, map: new Map() });
  const key = JSON.stringify([q.view, q.zone, q.province, q.district, q.hosp, q.type, sets.map((x) => x.ds)]);
  if (!cache.map.has(key)) {
    if (cache.map.size >= 30) cache.map.delete(cache.map.keys().next().value);
    cache.map.set(key, buildReport(db, report, q, sets));
  }
  return cache.map.get(key);
}

function buildReport(db, report, q, sets) {
  const area = getAreaInfo(q);
  if (!area) return null;
  const scope = scopeWhere(q, 'h');
  const dsw = dsWhere(sets, 's.ds');
  const ds = (col) => dsWhere(sets, col).sql;
  const params = { ...scope.params, ...dsw.params };
  const yearOf = Object.fromEntries(sets.map((s) => [s.ds, s.year]));
  const keys = report.cats.map((c) => c.key);
  const counts = `COUNT(*) rows, ${keys.map((k) => `SUM(b.cat = '${k}') ${k}`).join(', ')}`;
  const from = `FROM (${report.base(ds)}) b JOIN kpi_hosp h ON h.ds = b.ds AND h.hospcode = b.hospcode WHERE ${scope.sql}`;

  const V = VIEWS[q.view];
  const rows = V.child
    ? db.prepare(`SELECT b.ds, h.${V.key} key, MAX(h.${V.name}) name, MAX(h.health_zone) zone, ${counts} ${from} GROUP BY b.ds, h.${V.key}`).all(params)
    : db.prepare(`SELECT b.ds, ${counts} ${from} GROUP BY b.ds`).all(params);
  const children = V.child ? mergeByYear(rows, (r) => r.key ?? '', sets).map((c) => ({ ...c, label: childLabel(q, c) })) : [];

  // ยอดรวม = ผลรวมของแถวย่อย (ไม่ต้องอ่านข้อมูลซ้ำ)
  const totals = {};
  for (const r of rows) {
    const t = (totals[yearOf[r.ds]] ??= Object.fromEntries(['rows', ...keys].map((f) => [f, 0])));
    for (const f of ['rows', ...keys]) t[f] += Number(r[f] || 0);
  }

  const lists = {};
  const last = sets[sets.length - 1].ds;
  for (const l of report.lists) {
    if (l.views && !l.views.includes(q.view)) continue;
    lists[l.id] = db.prepare(l.sql(`${scope.sql} AND s.ds = @last`)).all({ ...scope.params, last });
  }
  return { area, totals, children, lists };
}

// ค่าในเซลล์ Excel ของตารางรายการ
export function listCell(report, col, r) {
  if (col.type === 'hosp') return `${r.hosp_name || ''} (${r.hospcode})`;
  if (col.type === 'code') return col.key === 'code' ? r.didstd || r.code24 || '(ว่าง)' : r[col.key] ?? '';
  if (col.type === 'mfr') return r.manufacturer ? `${r.manufacturer}${r.mcode ? ` (${r.mcode})` : ''}` : '';
  if (col.type === 'badge') return catOf(col.cats ? REPORTS[col.cats] : report, r.cat).label;
  if (col.type === 'num') return Number(r[col.key] || 0);
  return r[col.key] ?? '';
}
