// รายงานแยกกลุ่มทุกระดับพื้นที่ (หน่วยบริการ → ประเทศ) ที่หน้าตาเหมือนกัน — ใช้กับเมนู
//   /gmp       ยาสมุนไพร GMP            นับรายการยา แยกตามมาตรฐานผู้ผลิต
//   /accuracy  ความถูกต้องของรหัสยา      นับรายการยา แยกรหัสถูก / ผิด
//   /herb10    ยาสมุนไพรไม่น้อยกว่า 10 รายการ นับหน่วยบริการ แยกผ่าน / ไม่ผ่าน
// แต่ละรายงาน = REPORTS[key] กำหนด: กลุ่ม (cats), ตารางฐาน (base: 1 แถว = 1 หน่วยนับ มี ds, hospcode, cat)
// (base(ds, scope) — scope = เงื่อนไขพื้นที่ของ kpi_hosp alias h) และตารางรายการ (lists — ปีล่าสุด แสดงบนหน้าไม่เกิน LIST_LIMIT แถว ดาวน์โหลด Excel ครบที่ /api/area-report/<key>)
// หน้าเว็บ: components/AreaReportPage.jsx
import { getKpiDb } from './db';
import { areaKey, memo } from './memo';
import { NOT_IN_GROUP, VIEWS, childLabel, dsWhere, getAreaInfo, mergeByYear, scopeWhere } from './kpi';

export const LIST_LIMIT = 200;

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
    base: (ds, scope) => `SELECT s.ds, s.hospcode, ${GMP_CAT} cat ${ITEM_FROM} ${GMP_JOIN} WHERE ${ds('s.ds')} AND ${scope}`,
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
        desc: 'ผู้ผลิต ISGMP = 0 ในไฟล์ GMP · นับตามหน่วยบริการ × รหัสยา · เรียงตามครั้งที่จ่าย UC',
        empty: 'ไม่มีรายการยาที่ไม่ใช่ GMP ในพื้นที่นี้',
        columns: [C.hosp, C.code, C.drug, C.mfr, C.vs],
        sql: (w) => `SELECT ${HOSP_COLS}, ${CODE_COLS}, MAX(d.drug_name) drug_name, MAX(g.code) mcode, MAX(g.name) manufacturer, SUM(s.vs_uc) vs_uc
          ${ITEM_FROM} ${GMP_JOIN} WHERE ${w} AND g.is_gmp = 0
          GROUP BY s.hospcode, s.did_clean ORDER BY SUM(s.vs_uc) DESC`,
      },
      {
        id: 'missing_gmp',
        tone: 'slate',
        title: 'รายการยาที่ไม่มีในไฟล์ GMP',
        desc: 'รหัสผู้ผลิต (5 หลักท้ายรหัส 24 หลัก) ไม่อยู่ในไฟล์รหัสผู้ผลิต GMP · นับตามหน่วยบริการ × รหัสยา · เรียงตามครั้งที่จ่าย UC',
        empty: 'ไม่มีรายการยาที่ไม่มีในไฟล์ GMP ในพื้นที่นี้',
        columns: [C.hosp, C.code, C.drug, C.mfr, C.vs],
        sql: (w) => `SELECT ${HOSP_COLS}, ${CODE_COLS}, MAX(d.drug_name) drug_name, substr(d.code24, 20, 5) mcode, MAX(g.name) manufacturer, SUM(s.vs_uc) vs_uc
          ${ITEM_FROM} ${GMP_JOIN} WHERE ${w} AND g.is_gmp IS NULL
          GROUP BY s.hospcode, s.did_clean ORDER BY SUM(s.vs_uc) DESC`,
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
    unit: 'รหัสยา',
    shareLabel: 'สัดส่วนรหัสยาที่ถูกต้อง',
    goodLabel: '% ถูกต้อง',
    note: 'นับตาม รหัสยาไม่ซ้ำในพื้นที่ (รหัสเดียวกันจากหลายหน่วยบริการนับ 1) ในรายงานมูลค่ายาสมุนไพร · ถูกต้อง = รหัสที่ส่งมา (หลังล้างอักขระ) พบในไฟล์รหัสยาแผนไทย 24 หลัก · ผิด = ไม่พบ รวมรหัสว่างหรือไม่ครบหลัก · แถวรวมนับรหัสไม่ซ้ำของทั้งพื้นที่ จึงน้อยกว่าผลรวมของแถวย่อย',
    summaryTitle: 'สรุปรหัสยาแยกตามความถูกต้อง',
    // นับรหัสไม่ซ้ำ (COUNT DISTINCT b.code) แทนจำนวนแถว — ยอดรวมคำนวณแยก ไม่ได้รวมจากแถวย่อย
    distinct: 'code',
    good: 'ok',
    cats: [
      { key: 'ok', label: 'รหัสถูกต้อง', desc: 'พบในไฟล์รหัสยาแผนไทย 24 หลัก', ...TONE.good },
      { key: 'bad', label: 'รหัสผิด', desc: 'ไม่พบในไฟล์รหัส 24 หลัก (รวมรหัสว่าง / ไม่ครบหลัก)', ...TONE.bad },
    ],
    base: (ds, scope) =>
      `SELECT s.ds, s.hospcode, COALESCE(s.did_clean, '') code, CASE WHEN d.code24 IS NULL THEN 'bad' ELSE 'ok' END cat
         ${ITEM_FROM} LEFT JOIN dtam24 d ON d.code24 = s.did_clean WHERE ${ds('s.ds')} AND ${scope}`,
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
    ],
  },

  herb10: {
    key: 'herb10',
    path: '/herb10',
    menu: 'ยาสมุนไพร ≥ 10 รายการ',
    title: 'หน่วยบริการที่มียาสมุนไพรไม่น้อยกว่า 10 รายการ',
    unit: 'หน่วยบริการ',
    shareLabel: 'สัดส่วนหน่วยบริการที่มียาสมุนไพรไม่น้อยกว่า 10 รายการ',
    goodLabel: '% ผ่าน',
    note: 'นับตาม หน่วยบริการ ในรายงานมูลค่ายาสมุนไพร · 1 รายการ = รหัสยา 24 หลักไม่ซ้ำ ที่พบในไฟล์รหัสยาแผนไทย 24 หลัก (รหัสผิดไม่นับ) · ผ่าน = ไม่น้อยกว่า 10 รายการ (10 รายการขึ้นไป) ในปีงบประมาณนั้น',
    summaryTitle: 'สรุปหน่วยบริการตามจำนวนยาสมุนไพรที่ถูกต้อง',
    good: 'pass',
    // ระดับหน่วยบริการ: บอกจำนวนยาที่ถูกต้องแทนร้อยละ (มีแค่ 1 แห่ง)
    hospNote: (lists) => `มียาสมุนไพรที่รหัสถูกต้อง ${(lists.drugs || []).filter((d) => d.cat === 'ok').length} รายการ (เกณฑ์ ไม่น้อยกว่า 10 รายการ)`,
    // ตารางแยกพื้นที่ย่อย: กดแถว → modal หน่วยบริการในพื้นที่นั้น + รายการยา (getHerb10Hosps, components/AreaHospsRow.jsx)
    areaModal: true,
    cats: [
      { key: 'pass', label: 'ไม่น้อยกว่า 10 รายการ', desc: 'มียาสมุนไพรที่รหัสถูกต้อง 10 รายการขึ้นไป', ...TONE.good },
      { key: 'fail', label: 'น้อยกว่า 10 รายการ', desc: 'มียาสมุนไพรที่รหัสถูกต้องไม่ถึง 10 รายการ (0–9)', ...TONE.warn },
    ],
    base: (ds, scope) =>
      `SELECT s.ds, s.hospcode, CASE WHEN COUNT(DISTINCT d.code24) >= 10 THEN 'pass' ELSE 'fail' END cat
         ${ITEM_FROM} LEFT JOIN dtam24 d ON d.code24 = s.did_clean WHERE ${ds('s.ds')} AND ${scope} GROUP BY s.ds, s.hospcode`,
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
    ],
  },
};

// เมนู /herb10: หน่วยบริการในพื้นที่ย่อย 1 แถว (เขต / จังหวัด / อำเภอ ของพื้นที่ที่เลือก) ปีล่าสุด
// → [{ hospcode, hosp_name, district, province, valid_n, all_n, cat, drugs: [ชื่อยาที่รหัสถูกต้อง] }] เรียงจากยาถูกต้องน้อยไปมาก
export function childQuery(q, key) {
  const child = VIEWS[q.view]?.child;
  if (child === 'zone') return { view: 'zone', zone: key, type: q.type };
  if (child === 'province') return { view: 'province', province: key, type: q.type };
  if (child === 'district') return { view: 'district', province: q.province, district: key, type: q.type };
  return null;
}
export function getHerb10Hosps(q, key, sets) {
  const cq = childQuery(q, key);
  if (!cq) return null;
  const db = getKpiDb();
  return memo('herb10Hosps', db, areaKey(cq, sets), () => {
    const scope = scopeWhere(cq, 'h');
    return db
      .prepare(
        `SELECT ${HOSP_COLS}, COUNT(DISTINCT d.code24) valid_n, COUNT(DISTINCT COALESCE(s.did_clean, '')) all_n,
            CASE WHEN COUNT(DISTINCT d.code24) >= 10 THEN 'pass' ELSE 'fail' END cat,
            json_group_array(DISTINCT d.drug_name) drugs
          ${ITEM_FROM} LEFT JOIN dtam24 d ON d.code24 = s.did_clean
          WHERE ${scope.sql} AND s.ds = @last GROUP BY s.hospcode ORDER BY COUNT(DISTINCT d.code24), s.hospcode`
      )
      .all({ ...scope.params, last: sets[sets.length - 1].ds })
      .map((r) => ({ ...r, drugs: JSON.parse(r.drugs).filter(Boolean) }));
  });
}

// รายการยาทุกรหัสของทุกหน่วยบริการในพื้นที่ย่อย 1 แถว (หน่วยบริการ × รหัสยา รวมรหัสผิด) ปีล่าสุด — Excel ของ modal /herb10
export function getHerb10HospDrugs(q, key, sets) {
  const cq = childQuery(q, key);
  if (!cq) return null;
  const db = getKpiDb();
  const scope = scopeWhere(cq, 'h');
  return db
    .prepare(
      `SELECT s.hospcode, ${CODE_COLS}, MAX(d.drug_name) drug_name, MAX(d.code24 IS NOT NULL) ok, SUM(s.vs_uc) vs_uc
        ${ITEM_FROM} LEFT JOIN dtam24 d ON d.code24 = s.did_clean
        WHERE ${scope.sql} AND s.ds = @last GROUP BY s.hospcode, s.did_clean ORDER BY s.hospcode, MAX(d.code24 IS NULL), SUM(s.vs_uc) DESC`
    )
    .all({ ...scope.params, last: sets[sets.length - 1].ds });
}

// หน่วยของตารางรายการ (ใช้ในหัวตาราง / แถวรวม)
export const listUnit = (list) => ({ manufacturers: 'ราย' })[list.id] || 'รายการ';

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
  // ผลเก็บใน lib/memo.js — ล้างเองเมื่อนำเข้าข้อมูลใหม่ (ระดับประเทศใช้เวลาหลายวินาที)
  const db = getKpiDb();
  return memo(`area:${report.key}`, db, areaKey(q, sets), () => buildReport(db, report, q, sets), 120);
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
  // นับจำนวนแถว หรือจำนวนค่าไม่ซ้ำ (report.distinct เช่น รหัสยา)
  const u = report.distinct && `b.${report.distinct}`;
  const counts = u
    ? `COUNT(DISTINCT ${u}) rows, ${keys.map((k) => `COUNT(DISTINCT CASE WHEN b.cat = '${k}' THEN ${u} END) ${k}`).join(', ')}`
    : `COUNT(*) rows, ${keys.map((k) => `SUM(b.cat = '${k}') ${k}`).join(', ')}`;
  const from = `FROM (${report.base(ds, scope.sql)}) b JOIN kpi_hosp h ON h.ds = b.ds AND h.hospcode = b.hospcode WHERE ${scope.sql}`;

  const V = VIEWS[q.view];
  const rows = V.child
    ? db.prepare(`SELECT b.ds, h.${V.key} key, MAX(h.${V.name}) name, MAX(h.health_zone) zone, ${counts} ${from} GROUP BY b.ds, h.${V.key}`).all(params)
    : db.prepare(`SELECT b.ds, ${counts} ${from} GROUP BY b.ds`).all(params);
  const children = V.child ? mergeByYear(rows, (r) => r.key ?? '', sets).map((c) => ({ ...c, label: childLabel(q, c) })) : [];

  // ยอดรวม = ผลรวมของแถวย่อย (ไม่ต้องอ่านข้อมูลซ้ำ) · นับค่าไม่ซ้ำ → ต้องนับใหม่ทั้งพื้นที่ (ค่าเดียวกันอยู่ได้หลายแถวย่อย)
  const totals = {};
  const totalRows = u && V.child ? db.prepare(`SELECT b.ds, ${counts} ${from} GROUP BY b.ds`).all(params) : rows;
  for (const r of totalRows) {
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
  if (col.type === 'mfr') return r.manufacturer ? `${r.manufacturer}${r.mcode ? ` (${r.mcode})` : ''}` : r.mcode ? `(${r.mcode})` : '';
  if (col.type === 'badge') return catOf(col.cats ? REPORTS[col.cats] : report, r.cat).label;
  if (col.type === 'num') return Number(r[col.key] || 0);
  return r[col.key] ?? '';
}
