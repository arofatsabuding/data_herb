// "มูลค่ายาสมุนไพรในสิทธิ UC" — เปรียบเทียบระหว่างปีงบประมาณ
// รูปแบบการแสดงผล: ภาพรวมประเทศ / เขตสุขภาพ / จังหวัด / อำเภอ / หน่วยบริการ
// แต่ละปีใช้ไฟล์ (dataset) ตามที่ผู้ใช้แต่ละคนเลือก (เก็บใน cookie ของเบราว์เซอร์)
import kpiLib from '@/scripts/kpi-lib';
import { getDb, getKpiDb } from './db';
import { areaKey, memo } from './memo';

export const KPI_NAME = 'มูลค่ายาสมุนไพรในสิทธิ UC';
export const DEFAULT_HOSPCODE = '11442';
export const NOT_IN_GROUP = 'ไม่พบรายการยาหรือรายการยาถูกยกเลิกรหัส';
export const PREF_COOKIE = 'kpi_files';
// ปีที่ผู้ใช้เลือกเทียบ (cookie) เช่น [2569, 2570] — ไม่ได้เลือก = COMPARE_YEARS ปีล่าสุด
export const YEARS_COOKIE = 'kpi_years';
// จำนวนปีงบประมาณล่าสุดที่เทียบกันเมื่อผู้ใช้ยังไม่ได้เลือกปีเอง (KPI_COMPARE_YEARS ใน .env)
export const COMPARE_YEARS = Math.max(Number(process.env.KPI_COMPARE_YEARS) || 2, 1);

// view → แตกย่อยเป็นอะไร, คอลัมน์ที่ใช้จัดกลุ่ม · all = ทั้งประเทศ (ไม่ต้องเลือกพื้นที่)
export const VIEWS = {
  country: { label: 'ภาพรวมประเทศ (เขตสุขภาพ)', child: 'zone', childLabel: 'เขตสุขภาพ', key: 'health_zone', name: 'health_zone', all: true },
  country_province: { label: 'ภาพรวมประเทศ (จังหวัด)', child: 'province', childLabel: 'จังหวัด', key: 'province_code', name: 'province', all: true },
  zone: { label: 'ภาพรวมเขต', child: 'province', childLabel: 'จังหวัด', key: 'province_code', name: 'province' },
  province: { label: 'ภาพรวมจังหวัด', child: 'district', childLabel: 'อำเภอ', key: 'district_code', name: 'district' },
  district: { label: 'ภาพรวมอำเภอ', child: 'hosp', childLabel: 'หน่วยบริการ', key: 'hospcode', name: 'name' },
  hosp: { label: 'ภาพรวมหน่วยบริการ', child: null, childLabel: 'กลุ่มยา' },
};

// ไม่นำมาคำนวณ: เขตสุขภาพที่ 13 (กรุงเทพฯ) และหน่วยบริการที่ไม่พบเขตสุขภาพ
export const EXCLUDED_ZONES = ['13'];
const inReport = (p = '') =>
  `${p}health_zone IS NOT NULL AND ${p}health_zone NOT IN (${EXCLUDED_ZONES.map((z) => `'${z}'`).join(', ')})`;

// อ่านพารามิเตอร์จาก URL → ค่าที่ใช้ได้จริง (missing = ยังเลือกไม่ครบ)
export function parseKpiQuery(sp) {
  const view = VIEWS[sp.view] ? sp.view : 'country';
  const q = { view, type: view === 'hosp' ? '' : sp.type || '' };
  if (view === 'hosp') q.hosp = String(sp.hosp || DEFAULT_HOSPCODE).trim();
  if (view === 'zone') q.zone = sp.zone || '';
  if (view === 'province' || view === 'district') q.province = sp.province || '';
  if (view === 'district') q.district = sp.district || '';
  const missing =
    (view === 'zone' && !q.zone && 'เขตสุขภาพ') ||
    (view === 'province' && !q.province && 'จังหวัด') ||
    (view === 'district' && (!q.province ? 'จังหวัดและอำเภอ' : !q.district && 'อำเภอ')) ||
    null;
  return { q, missing };
}

const SUMS = `COUNT(*) hosp_count, SUM(rows) rows, SUM(matched_rows) matched_rows,
  SUM(vs_all) vs_all, SUM(vs_uc) vs_uc, SUM(matched_vs_uc) matched_vs_uc,
  SUM(pri_uc) pri_uc, SUM(kpi_value) kpi_value`;

const thSort = (a, b) => String(a).localeCompare(String(b), 'th');

export function kpiAvailable() {
  return getKpiDb() !== null;
}

// ---------- ไฟล์ที่ผู้ใช้เลือก ----------

// ค่าใน cookie: {"2569": "latest" | "<ชื่อไฟล์>", "2570": ...}
export function parsePrefs(raw) {
  try {
    const v = JSON.parse(raw || '{}');
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  } catch {
    return {};
  }
}

// ค่าใน cookie / query: "2568,2570" หรือ [2568, 2570] → [2568, 2570] (เรียง ไม่ซ้ำ)
export function parseYears(raw) {
  const list = Array.isArray(raw) ? raw : String(raw || '').split(',');
  return [...new Set(list.map((y) => Number(String(y).trim())).filter((y) => Number.isInteger(y) && y > 2500))].sort(
    (a, b) => a - b
  );
}

// ปีแรกที่ให้เทียบได้ (เจ้าของโปรเจกต์ขอให้เทียบเฉพาะ 2569 กับ 2570 — ไม่แสดงปี 2568 แม้มีไฟล์)
export const FIRST_YEAR = 2569;

// ปีที่มีข้อมูล (โฟลเดอร์ opendata-<ปี> หรือ dataset ในฐานข้อมูล) ตั้งแต่ FIRST_YEAR เรียงจากน้อยไปมาก
export function availableYears() {
  const datasets = getDatasets();
  return [...new Set([...kpiLib.listYears(), ...datasets.map((d) => d.year)])]
    .filter((y) => y >= FIRST_YEAR)
    .sort((a, b) => a - b);
}

// ปีที่จะเทียบจริง: ปีที่เลือก (ที่มีข้อมูล) ถ้าเลือกไว้ไม่ถึง 2 ปี ใช้ COMPARE_YEARS ปีล่าสุด
export function compareYears(chosen = []) {
  const all = availableYears();
  const picked = parseYears(chosen).filter((y) => all.includes(y));
  return picked.length >= 2 ? picked : all.slice(-COMPARE_YEARS);
}

/**
 * ไฟล์ของปีที่จะเทียบ (compareYears) ตามที่ผู้ใช้เลือก (เรียงจากปีเก่าไปใหม่)
 * → [{ year, ds, file, dataset, choice, pending }]  (pending = ไฟล์ที่เลือกแต่ยังไม่ได้นำเข้า)
 * ไฟล์ที่เลือกยังไม่พร้อม → ใช้ไฟล์ล่าสุดที่มีในฐานข้อมูลไปก่อน
 */
export function resolveSets(prefs = {}, chosenYears = []) {
  const db = getKpiDb();
  if (!db) return [];
  const datasets = db.prepare('SELECT * FROM datasets').all();
  const years = compareYears(chosenYears);
  return years
    .map((year) => {
      const files = kpiLib.listFiles(year);
      const choice = prefs[year] || 'latest';
      const wanted = (choice !== 'latest' && files.find((f) => f.name === choice)?.name) || files[0]?.name || null;
      const order = (name) => {
        const i = files.findIndex((f) => f.name === name);
        return i < 0 ? Infinity : i;
      };
      const dataset =
        datasets.find((d) => d.file === wanted) ||
        datasets.filter((d) => d.year === year).sort((a, b) => order(a.file) - order(b.file))[0];
      if (!dataset) return null;
      return { year, ds: dataset.id, file: dataset.file, dataset, choice, pending: dataset.file !== wanted ? wanted : null };
    })
    .filter(Boolean);
}

export function getDatasets() {
  return getKpiDb()?.prepare('SELECT * FROM datasets').all() ?? [];
}

// ไฟล์และปีตามที่ผู้ใช้คนนี้เลือกไว้ (store = await cookies())
export function setsFromCookies(store) {
  return resolveSets(parsePrefs(store.get(PREF_COOKIE)?.value), parseYears(store.get(YEARS_COOKIE)?.value));
}

// ปีที่ไฟล์ล่าสุดเป็นข้อมูลของปีนั้นจริง (ไฟล์ที่ดึงข้อมูลปีอื่นมาแทน → ไม่ใช่)
export const isRealYear = (year) => {
  const f = kpiLib.listFiles(year)[0];
  return !f?.fetchYear || f.fetchYear === year;
};

// จำนวนวันที่ผ่านไปของปีงบประมาณ (1 ต.ค. = วันที่ 1) ถึงวันที่ของข้อมูลล่าสุดใน dataset
// เช่น ปี 2570 ข้อมูลถึง 22 พ.ย. 2569 → 53 วัน · → { days, asOf } หรือ null (ไม่รู้วันที่)
export function elapsedDays(set) {
  const d = String(set?.dataset?.max_date_com || '');
  if (!/^\d{8}/.test(d)) return null;
  const asOf = Date.UTC(Number(d.slice(0, 4)), Number(d.slice(4, 6)) - 1, Number(d.slice(6, 8)));
  const days = Math.floor((asOf - Date.UTC(set.year - 544, 9, 1)) / 86400000) + 1;
  if (days < 1) return null;
  return {
    days: Math.min(days, 365),
    asOf: new Date(asOf).toLocaleDateString('th-TH', { dateStyle: 'medium', timeZone: 'UTC' }),
  };
}

// หน้าวิเคราะห์รหัสยา: ใช้เฉพาะปีที่เป็นข้อมูลจริง (ปีที่เลือกใน /kpi ตัดปีที่ยังเป็นข้อมูลของปีอื่นออก ถ้าเหลือไม่ถึง 2 ปี ใช้ปีจริงล่าสุด)
// → { sets, skipped: [ปีที่ไม่ใช้] } — ข้อมูลปีจริงมาเมื่อไร ปีนั้นจะถูกใช้เอง
export function analysisSets(store) {
  const all = availableYears();
  const real = all.filter(isRealYear);
  const chosen = parseYears(store.get(YEARS_COOKIE)?.value).filter((y) => real.includes(y));
  const years = chosen.length >= 2 ? chosen : real.slice(-COMPARE_YEARS);
  return {
    sets: resolveSets(parsePrefs(store.get(PREF_COOKIE)?.value), years),
    skipped: all.filter((y) => !real.includes(y)),
  };
}

// คู่ปีที่ติดกันสำหรับคอลัมน์ "เปลี่ยนแปลง" เช่น [2568, 2569, 2570] → [[2568, 2569], [2569, 2570]]
export const yearPairs = (years) => years.slice(1).map((y, i) => [years[i], y]);

// ร้อยละการเปลี่ยนแปลง (null = ปีฐานเป็น 0 เทียบไม่ได้)
export function pctChange(prev, cur) {
  const p = Number(prev || 0);
  const c = Number(cur || 0);
  if (!p) return c ? null : 0;
  return ((c - p) / p) * 100;
}

// ผลของฟังก์ชันที่ export ด้านล่างเก็บใน lib/memo.js (ล้างเองเมื่อนำเข้าข้อมูลใหม่)
export const getOfficeTypes = () => memo('officeTypes', getKpiDb(), '', buildOfficeTypes);
function buildOfficeTypes() {
  return getKpiDb()
    .prepare(
      `SELECT type_code code, COALESCE(MAX(type_name), 'ไม่ระบุประเภท') name, COUNT(DISTINCT hospcode) n
         FROM kpi_hosp WHERE ${inReport()} GROUP BY type_code ORDER BY type_code`
    )
    .all();
}

// ตัวเลือกเขต / จังหวัด / อำเภอ สำหรับฟอร์ม
export const getAreaOptions = () => memo('areaOptions', getKpiDb(), '', buildAreaOptions);
function buildAreaOptions() {
  const db = getKpiDb();
  const zones = db
    .prepare(`SELECT DISTINCT health_zone code FROM kpi_hosp WHERE ${inReport()} ORDER BY health_zone`)
    .all()
    .map((z) => ({ code: z.code, name: `เขตสุขภาพที่ ${Number(z.code)}` }));
  const provinces = db
    .prepare(
      `SELECT province_code code, MAX(province) name, MAX(health_zone) zone
         FROM kpi_hosp WHERE province_code IS NOT NULL AND ${inReport()} GROUP BY province_code`
    )
    .all()
    .sort((a, b) => thSort(a.name, b.name));
  const districts = db
    .prepare(
      `SELECT district_code code, MAX(district) name, MAX(province_code) province
         FROM kpi_hosp WHERE district_code IS NOT NULL AND ${inReport()} GROUP BY district_code`
    )
    .all()
    .sort((a, b) => thSort(a.name, b.name));
  return { zones, provinces, districts };
}

export function scopeWhere({ view, zone, province, district, hosp, type }, alias = '') {
  const p = alias ? `${alias}.` : '';
  const where = [inReport(p)];
  const params = {};
  const add = (col, key, value) => {
    where.push(`${p}${col} = @${key}`);
    params[key] = String(value);
  };
  if (view === 'zone') add('health_zone', 'zone', zone);
  if (view === 'province') add('province_code', 'province', province);
  if (view === 'district') add('district_code', 'district', district);
  if (view === 'hosp') add('hospcode', 'hosp', hosp);
  if (type && view !== 'hosp') {
    if (type === '-') where.push(`${p}type_code IS NULL`);
    else add('type_code', 'type', type);
  }
  return { sql: where.join(' AND '), params };
}

// เงื่อนไข dataset ที่เลือก: ds IN (@d0, @d1)
export function dsWhere(sets, col) {
  const params = {};
  sets.forEach((s, i) => (params[`d${i}`] = s.ds));
  return { sql: `${col} IN (${sets.map((_, i) => `@d${i}`).join(', ')})`, params };
}

// รวมผลหลาย dataset ให้เป็นแถวเดียวต่อ key: { key, ..., byYear: { 2569: {...}, 2570: {...} } }
export function mergeByYear(rows, keyOf, sets) {
  const yearOf = Object.fromEntries(sets.map((s) => [s.ds, s.year]));
  const order = sets.map((s) => s.ds);
  const map = new Map();
  for (const r of [...rows].sort((a, b) => order.indexOf(a.ds) - order.indexOf(b.ds))) {
    const k = keyOf(r);
    if (!map.has(k)) map.set(k, { ...r, byYear: {} });
    const m = map.get(k);
    m.byYear[yearOf[r.ds]] = r;
    // ใช้ชื่อจากปีล่าสุดที่มี
    for (const f of ['name', 'full_name', 'type_name', 'didstd', 'drug_name', 'source_code', 'ttmtid']) if (r[f]) m[f] = r[f];
  }
  return [...map.values()];
}

// ผลรวมรายปีของแถวทั้งหมด (ใช้ทำแถวรวมท้ายตาราง)
export function sumByYear(items, fields) {
  const out = {};
  for (const it of items) {
    for (const [y, v] of Object.entries(it.byYear)) {
      out[y] ??= Object.fromEntries(fields.map((f) => [f, 0]));
      for (const f of fields) out[y][f] += Number(v[f] || 0);
    }
  }
  return out;
}

// ชื่อพื้นที่ที่เลือก (ใช้แสดงหัวข้อ) — null = ไม่พบในข้อมูล
function describeArea(db, q) {
  if (q.view === 'country') return { title: 'ประเทศไทย', subtitle: 'ทุกเขตสุขภาพ' };
  if (q.view === 'country_province') return { title: 'ประเทศไทย', subtitle: 'ทุกจังหวัด' };
  if (q.view === 'zone') {
    const r = db.prepare(`SELECT 1 FROM kpi_hosp WHERE health_zone = ? AND ${inReport()} LIMIT 1`).get(String(q.zone));
    return r ? { title: `เขตสุขภาพที่ ${Number(q.zone)}`, subtitle: null } : null;
  }
  if (q.view === 'province') {
    const r = db
      .prepare(`SELECT MAX(province) province, MAX(health_zone) zone FROM kpi_hosp WHERE province_code = ? AND ${inReport()}`)
      .get(String(q.province));
    return r?.province
      ? { title: `จังหวัด${r.province}`, subtitle: `เขตสุขภาพที่ ${Number(r.zone)}`, zone: r.zone }
      : null;
  }
  if (q.view === 'district') {
    const r = db
      .prepare(
        `SELECT MAX(district) district, MAX(province) province, MAX(province_code) province_code,
                MAX(health_zone) zone FROM kpi_hosp WHERE district_code = ? AND ${inReport()}`
      )
      .get(String(q.district));
    return r?.district
      ? { title: `อำเภอ${r.district}`, subtitle: `จังหวัด${r.province} · เขตสุขภาพที่ ${Number(r.zone)}`, ...r }
      : null;
  }
  const h = db
    .prepare(`SELECT * FROM kpi_hosp WHERE hospcode = ? AND ${inReport()} ORDER BY ds DESC LIMIT 1`)
    .get(String(q.hosp));
  if (!h) return null;
  return {
    title: h.name || `หน่วยบริการ ${h.hospcode}`,
    subtitle: [
      `รหัส ${h.hospcode}`,
      h.type_name,
      h.district && `อ.${h.district}`,
      h.province && `จ.${h.province}`,
      h.health_zone && `เขต ${Number(h.health_zone)}`,
    ]
      .filter(Boolean)
      .join(' · '),
    hosp: h,
  };
}

// ชื่อพื้นที่ที่เลือกอย่างเดียว (ไม่คำนวณรายงาน) — null = ไม่พบในข้อมูล
export const getAreaInfo = (q) => describeArea(getKpiDb(), q);

// ชื่อแถวย่อย (เขต / จังหวัด / อำเภอ / หน่วยบริการ)
export const childLabel = (q, c) =>
  q.view === 'country' ? `เขตสุขภาพที่ ${Number(c.key)}` : c.name || (q.view === 'district' ? c.key : 'ไม่ระบุ');

/**
 * รายงานเปรียบเทียบ
 * q = { view, zone, province, district, hosp, type }, sets = resolveSets(...) เรียงจากปีเก่าไปใหม่
 */
export const getCompareReport = (q, sets) => memo('compare', getKpiDb(), areaKey(q, sets), () => buildCompareReport(q, sets));
function buildCompareReport(q, sets) {
  const db = getKpiDb();
  const area = describeArea(db, q);
  if (!area) return null;
  const { totals, children } = reportCore(db, q, sets);
  const V = VIEWS[q.view];
  return {
    area,
    totals,
    children,
    topGroups: V.child ? getTopDrugGroups(q, sets) : [],
  };
}

// ยอดรวมของพื้นที่ + แถวย่อย (เขต / จังหวัด / อำเภอ / หน่วยบริการ หรือรายการยาของหน่วยบริการ) แยกตาม dataset
function reportCore(db, q, sets) {
  const scope = scopeWhere(q);
  const dsw = dsWhere(sets, 'ds');
  const params = { ...scope.params, ...dsw.params };
  const where = `${scope.sql} AND ${dsw.sql}`;
  const yearOf = Object.fromEntries(sets.map((s) => [s.ds, s.year]));

  const totals = {};
  for (const r of db.prepare(`SELECT ds, ${SUMS} FROM kpi_hosp WHERE ${where} GROUP BY ds`).all(params)) {
    totals[yearOf[r.ds]] = r;
  }

  const V = VIEWS[q.view];
  let children;
  if (V.child) {
    const rows = db
      .prepare(
        `SELECT ds, ${V.key} key, MAX(${V.name}) name, MAX(health_zone) zone, ${SUMS}
                ${q.view === 'district' ? ', MAX(type_name) type_name' : ''}
           FROM kpi_hosp WHERE ${where}
          GROUP BY ds, ${V.key}`
      )
      .all(params);
    children = mergeByYear(rows, (r) => r.key ?? '', sets).map((c) => ({ ...c, label: childLabel(q, c) }));
  } else {
    children = getHospDrugs(q.hosp, sets);
  }
  return { totals, children };
}

// มูลค่ายาสมุนไพรของเขต / จังหวัด / อำเภอ / หน่วยบริการ ที่อยู่ในพื้นที่ที่เลือก เฉพาะรหัสที่ระบุ (ใช้เทียบค่าเป้าหมาย)
// → { รหัส: { name, kpi_value } } · ไม่กรองประเภทหน่วยบริการ (ค่าเป้าหมายตั้งไว้ทั้งพื้นที่)
// พื้นที่ที่ไม่มีแถวใน dataset นั้น = ใช้ชื่อจากไฟล์อื่น และมูลค่า 0
const AREA_COLS = {
  zone: { col: 'health_zone', name: 'health_zone' },
  province: { col: 'province_code', name: 'province' },
  district: { col: 'district_code', name: 'district' },
  hosp: { col: 'hospcode', name: 'name' },
};
export const getAreaValues = (q, ds, level, codes) =>
  memo('areaValues', getKpiDb(), areaKey(q, null, ds, level, codes), () => buildAreaValues(q, ds, level, codes));
function buildAreaValues(q, ds, level, codes) {
  const db = getKpiDb();
  const A = AREA_COLS[level];
  if (!db || !A || !codes.length) return {};
  const scope = scopeWhere({ ...q, type: '' });
  const params = { ...scope.params, ds, codes: JSON.stringify(codes) };
  const rows = db
    .prepare(
      `SELECT ${A.col} code, MAX(${A.name}) name, MAX(province_code) province, MAX(province) province_name, SUM(CASE WHEN ds = @ds THEN kpi_value ELSE 0 END) kpi_value
         FROM kpi_hosp WHERE ${scope.sql} AND ${A.col} IN (SELECT value FROM json_each(@codes))
        GROUP BY ${A.col}`
    )
    .all(params);
  const label = {
    zone: (r) => `เขตสุขภาพที่ ${Number(r.code)}`,
    province: (r) => `จังหวัด${r.name}`,
    district: (r) => `อำเภอ${r.name} จ.${r.province_name}`,
    hosp: (r) => r.name,
  };
  return Object.fromEntries(rows.map((r) => [r.code, { ...r, name: label[level](r) }]));
}

// ---------- เปรียบเทียบ 2 ช่วงเวลาในปีเดียวกัน (ไฟล์ 2 ไฟล์ของปีนั้น เช่น ดึงวันที่ 25 ต.ค. กับ 27 ต.ค.) ----------

// ปีที่มีไฟล์ตั้งแต่ 2 ไฟล์ขึ้นไป (เรียงจากน้อยไปมาก)
export const snapshotYears = () => availableYears().filter((y) => kpiLib.listFiles(y).length >= 2);

/**
 * ไฟล์ 2 ช่วงเวลาที่จะเทียบ — ค่าเริ่มต้น: ก = ไฟล์แรกของปี, ข = ไฟล์ล่าสุด
 * → { year, files, sets: [{ year: 'a' | 'b', ds, file, dataset, meta }], pending: [ชื่อไฟล์ที่ยังไม่ได้นำเข้า] } หรือ null
 */
export function resolveSnapshots(year, a, b) {
  const years = snapshotYears();
  const y = years.includes(Number(year)) ? Number(year) : years[years.length - 1];
  if (!y) return null;
  const files = kpiLib.listFiles(y); // ใหม่ → เก่า
  const pick = (name, fallback) => (files.some((f) => f.name === name) ? name : fallback);
  let fa = pick(a, files[files.length - 1].name);
  let fb = pick(b, files[0].name);
  if (fa === fb) [fa, fb] = [files[files.length - 1].name, files[0].name];
  const datasets = getDatasets();
  const pending = [];
  const sets = [
    ['a', fa],
    ['b', fb],
  ].map(([key, file]) => {
    const dataset = datasets.find((d) => d.file === file);
    if (!dataset) pending.push(file);
    return { year: key, ds: dataset?.id ?? null, file, dataset, meta: files.find((f) => f.name === file) };
  });
  return { year: y, files, sets, pending };
}

// ยอดรวม + แถวย่อยของ 2 ช่วงเวลา (byYear ใช้ key 'a' / 'b') — null ถ้ายังนำเข้าไฟล์ไม่ครบ
export function getSnapshotCompare(q, snap) {
  if (!snap || snap.pending.length) return null;
  return memo('snapshot', getKpiDb(), areaKey(q, snap.sets), () => buildSnapshotCompare(q, snap));
}
function buildSnapshotCompare(q, snap) {
  const db = getKpiDb();
  if (!describeArea(db, q)) return null;
  return reportCore(db, q, snap.sets);
}

// เติมข้อมูลจากไฟล์รหัส 24 หลัก (ชื่อยา, รหัสที่มาของยา) — d = dtam24
const DTAM_COLS = `d.code24 IS NOT NULL in24, d.drug_name, d.source_code, d.ttmtid`;

// รายการยาของหน่วยบริการ แยกตามรหัส 24 หลัก เทียบรายปี
function getHospDrugs(hospcode, sets) {
  const dsw = dsWhere(sets, 's.ds');
  const rows = getKpiDb()
    .prepare(
      `SELECT s.ds, COALESCE(s.did_clean, '') code24, MAX(s.didstd) didstd, s.code11, m.full_name, s.price, ${DTAM_COLS},
              COUNT(*) items, SUM(s.vs_uc) vs_uc, SUM(s.kpi_value) kpi_value
         FROM sttm4 s
         LEFT JOIN herbal_drug_master_11 m ON m.code11 = s.code11
         LEFT JOIN dtam24 d ON d.code24 = s.did_clean
        WHERE s.hospcode = @hosp AND ${dsw.sql}
        GROUP BY s.ds, s.did_clean`
    )
    .all({ hosp: String(hospcode), ...dsw.params });
  return mergeByYear(rows, (r) => r.code24, sets);
}

// แนบผลรวมของทุกแถว (ก่อนตัดให้เหลือ limit แถว)
function withTotals(all, limit) {
  const shown = limit ? all.slice(0, limit) : all;
  return Object.assign(shown, { total: all.length, sums: sumByYear(all, ['vs_uc', 'kpi_value']) });
}

// รหัส 24 หลักที่ไม่พบในไฟล์รหัสยาของกรมการแพทย์แผนไทยฯ ในพื้นที่ที่เลือก
// limit = null → ทั้งหมด (ใช้ตอนดาวน์โหลด Excel)
export const getNotFound24 = (q, sets, limit = 300) =>
  memo('notFound24', getKpiDb(), areaKey(q, sets, limit), () => buildNotFound24(q, sets, limit), 150);
function buildNotFound24(q, sets, limit) {
  const scope = scopeWhere(q, 'h');
  const dsw = dsWhere(sets, 's.ds');
  const rows = getKpiDb()
    .prepare(
      `SELECT s.ds, COALESCE(s.did_clean, '') code24, MAX(s.didstd) didstd, s.code11, m.full_name, s.price,
              COUNT(DISTINCT s.hospcode) hosp_count, SUM(s.vs_uc) vs_uc, SUM(s.kpi_value) kpi_value
         FROM sttm4 s
         JOIN kpi_hosp h ON h.ds = s.ds AND h.hospcode = s.hospcode
         LEFT JOIN dtam24 d ON d.code24 = s.did_clean
         LEFT JOIN herbal_drug_master_11 m ON m.code11 = s.code11
        WHERE d.code24 IS NULL AND ${scope.sql} AND ${dsw.sql}
        GROUP BY s.ds, s.did_clean`
    )
    .all({ ...scope.params, ...dsw.params });
  const last = sets[sets.length - 1]?.year;
  const all = mergeByYear(rows, (r) => r.code24, sets).sort(
    (a, b) => (b.byYear[last]?.vs_uc || 0) - (a.byYear[last]?.vs_uc || 0) || a.code24.localeCompare(b.code24)
  );
  return withTotals(all, limit);
}

// กลุ่มยาที่มีมูลค่าสูงสุดในพื้นที่ที่เลือก (เรียงตามปีล่าสุด)
function getTopDrugGroups(q, sets) {
  const scope = scopeWhere(q, 'h');
  const dsw = dsWhere(sets, 's.ds');
  const rows = getKpiDb()
    .prepare(
      `SELECT s.ds, s.code11, m.full_name, s.price, SUM(s.vs_uc) vs_uc, SUM(s.kpi_value) kpi_value
         FROM sttm4 s
         JOIN kpi_hosp h ON h.ds = s.ds AND h.hospcode = s.hospcode
         JOIN herbal_drug_master_11 m ON m.code11 = s.code11
        WHERE ${scope.sql} AND ${dsw.sql}
        GROUP BY s.ds, s.code11`
    )
    .all({ ...scope.params, ...dsw.params });
  return mergeByYear(rows, (r) => r.code11, sets);
}

// อัตรารหัสยาที่ผิดพลาด = รหัสที่ส่งมา (หลังล้าง) ไม่พบในไฟล์รหัสยาแผนไทย 24 หลัก — รวมรหัสว่าง/ไม่ครบหลัก
// นับ 3 แบบ: รายการ (หน่วยบริการ × รหัสยา), รหัสยาไม่ซ้ำ, ครั้งที่จ่ายยา UC
// → { totals: { <ปี>: { rows, bad_rows, codes, bad_codes, vs_uc, bad_vs_uc } }, children: [{ key, byYear }] }
export const getCodeErrors = (q, sets) => memo('codeErrors', getKpiDb(), areaKey(q, sets), () => buildCodeErrors(q, sets));
function buildCodeErrors(q, sets) {
  const db = getKpiDb();
  const scope = scopeWhere(q, 'h');
  const dsw = dsWhere(sets, 's.ds');
  const params = { ...scope.params, ...dsw.params };
  const from = `FROM sttm4 s
         JOIN kpi_hosp h ON h.ds = s.ds AND h.hospcode = s.hospcode
         LEFT JOIN dtam24 d ON d.code24 = s.did_clean
        WHERE ${scope.sql} AND ${dsw.sql}`;
  const yearOf = Object.fromEntries(sets.map((s) => [s.ds, s.year]));

  const totals = {};
  for (const r of db
    .prepare(
      `SELECT s.ds, COUNT(*) rows, SUM(d.code24 IS NULL) bad_rows,
              COUNT(DISTINCT COALESCE(s.did_clean, '')) codes,
              COUNT(DISTINCT CASE WHEN d.code24 IS NULL THEN COALESCE(s.did_clean, '') END) bad_codes,
              SUM(s.vs_uc) vs_uc, SUM(CASE WHEN d.code24 IS NULL THEN s.vs_uc ELSE 0 END) bad_vs_uc
         ${from} GROUP BY s.ds`
    )
    .all(params)) {
    totals[yearOf[r.ds]] = r;
  }

  const V = VIEWS[q.view];
  const children = V.child
    ? mergeByYear(
        db
          .prepare(
            `SELECT s.ds, h.${V.key} key, MAX(h.${V.name}) name, COUNT(*) rows, SUM(d.code24 IS NULL) bad_rows,
                    COUNT(DISTINCT COALESCE(s.did_clean, '')) codes,
                    COUNT(DISTINCT CASE WHEN d.code24 IS NULL THEN COALESCE(s.did_clean, '') END) bad_codes
               ${from} GROUP BY s.ds, h.${V.key}`
          )
          .all(params),
        (r) => r.key ?? '',
        sets
      ).map((c) => ({ ...c, label: childLabel(q, c) }))
    : [];
  return { totals, children };
}

/**
 * รายละเอียดอัตรารหัสยาที่ผิดพลาดของพื้นที่ย่อย 1 แถว (เช่น เขต 12 ในภาพรวมประเทศ) แยกตามหน่วยบริการ
 * → { hosps: [{ key, name, district, province, byYear: { ปี: { rows, bad_rows } } }], codes: [{ year, hospcode, code, code11, group11, vs_uc }] } หรือ null
 * codes = รหัสที่หน่วยบริการส่งมา (ก่อนล้าง ถ้าต่างจากหลังล้าง) ที่ไม่พบในไฟล์รหัส 24 หลัก — เฉพาะปีล่าสุดที่เลือก
 *         + กลุ่มยา 11 หลัก (11 หลักแรกของรหัสหลังล้าง) และชื่อกลุ่มจาก herbal_drug_master_11 (ไม่พบ = NOT_IN_GROUP)
 */
export const getCodeErrorDetail = (q, childKey, sets) =>
  memo('codeErrorDetail', getKpiDb(), areaKey(q, sets, childKey ?? ''), () => buildCodeErrorDetail(q, childKey, sets));
function buildCodeErrorDetail(q, childKey, sets) {
  const V = VIEWS[q.view];
  if (!V?.child || !sets.length) return null;
  const db = getKpiDb();
  const scope = scopeWhere(q, 'h');
  const dsw = dsWhere(sets, 's.ds');
  const child = childKey == null || childKey === '' ? null : String(childKey);
  const params = { ...scope.params, ...dsw.params, child };
  const from = `FROM sttm4 s
         JOIN kpi_hosp h ON h.ds = s.ds AND h.hospcode = s.hospcode
         LEFT JOIN dtam24 d ON d.code24 = s.did_clean
         LEFT JOIN herbal_drug_master_11 m ON m.code11 = s.code11
        WHERE ${scope.sql} AND ${dsw.sql} AND (h.${V.key} = @child OR (@child IS NULL AND h.${V.key} IS NULL))`;
  const yearOf = Object.fromEntries(sets.map((s) => [s.ds, s.year]));
  const hosps = mergeByYear(
    db
      .prepare(
        `SELECT s.ds, s.hospcode key, MAX(h.name) name, MAX(h.district) district, MAX(h.province) province,
                COUNT(*) rows, SUM(d.code24 IS NULL) bad_rows
           ${from} GROUP BY s.ds, s.hospcode`
      )
      .all(params),
    (r) => r.key,
    sets
  ).map(({ key, name, district, province, byYear }) => ({
    key,
    name,
    district,
    province,
    byYear: Object.fromEntries(Object.entries(byYear).map(([y, v]) => [y, { rows: v.rows, bad_rows: v.bad_rows }])),
  }));
  const codes = db
    .prepare(
      `SELECT s.ds, s.hospcode, COALESCE(s.didstd, s.did_clean, '') code, MAX(s.code11) code11, MAX(m.full_name) group11,
              SUM(s.vs_uc) vs_uc
         ${from} AND d.code24 IS NULL AND s.ds = @lastDs
        GROUP BY s.ds, s.hospcode, code ORDER BY s.hospcode, SUM(s.vs_uc) DESC`
    )
    .all({ ...params, lastDs: sets[sets.length - 1].ds })
    .map((r) => ({
      year: yearOf[r.ds],
      hospcode: r.hospcode,
      code: r.code,
      code11: r.code11 || '',
      group11: r.group11 || NOT_IN_GROUP,
      vs_uc: r.vs_uc || 0,
    }));
  return { hosps, codes };
}

// ร้อยละ (null = ตัวหารเป็น 0)
export const rate = (part, whole) => (Number(whole) ? (Number(part || 0) / Number(whole)) * 100 : null);

// ---------- วิเคราะห์รหัสยา: ยาที่ใช้มาก × นับมูลค่ายา × มี Drug Group ----------

// นับมูลค่ายา = 11 หลักแรกพบในกลุ่มยา (herbal_drug_master_11) · มี Drug Group = TTMTID ของรหัสนี้มี Drug_Group_Nhso
export const USAGE_CATS = {
  kpi_nodg: { label: 'นับมูลค่ายา แต่ไม่มี Drug Group', short: 'มูลค่ายา ✓ · Drug Group ✗', tone: 'amber' },
  dg_nokpi: { label: 'มี Drug Group แต่ไม่นับมูลค่ายา', short: 'มูลค่ายา ✗ · Drug Group ✓', tone: 'violet' },
  none: { label: 'ไม่นับมูลค่ายา และไม่มี Drug Group', short: 'มูลค่ายา ✗ · Drug Group ✗', tone: 'rose' },
  ok: { label: 'นับมูลค่ายา และมี Drug Group', short: 'มูลค่ายา ✓ · Drug Group ✓', tone: 'emerald' },
  not24: { label: 'ไม่พบในไฟล์รหัสยาแผนไทย 24 หลัก', short: 'รหัส 24 หลักไม่พบ', tone: 'gray' },
};
// 3 กลุ่มตามการเบิกจ่าย สปสช. (เบิกได้ = มี Drug Group) — มูลค่ารู้ได้เฉพาะรหัสที่นับมูลค่ายา (มีราคากลุ่มยา 11 หลัก)
export const CLAIM_GROUPS = {
  loss_known: {
    label: 'เบิกจ่ายไม่ได้ แต่รู้ยอดเงิน',
    desc: 'นับมูลค่ายา แต่ไม่มี Drug Group',
    cats: ['kpi_nodg'],
    tone: 'amber',
    color: '#f59e0b',
  },
  loss_unknown: {
    label: 'เบิกจ่ายไม่ได้ ไม่รู้ยอดเงิน',
    desc: 'ไม่พบในไฟล์รหัส 24 หลัก หรือไม่มี Drug Group และไม่นับมูลค่ายา — รู้แค่จำนวนรายการ',
    cats: ['none', 'not24'],
    tone: 'rose',
    color: '#f43f5e',
  },
  claimable: {
    label: 'เบิกจ่ายได้',
    desc: 'มี Drug Group ทั้งที่นับและไม่นับมูลค่ายา',
    cats: ['ok', 'dg_nokpi'],
    tone: 'emerald',
    color: '#10b981',
  },
};
export const groupOf = (cat) => Object.keys(CLAIM_GROUPS).find((g) => CLAIM_GROUPS[g].cats.includes(cat));
// แท็บในหน้า /analysis และ Excel (?cat=) — ค่าเริ่มต้น = กลุ่มแรก
export const USAGE_TABS = { ...Object.fromEntries(Object.entries(CLAIM_GROUPS).map(([k, g]) => [k, g.label])), all: 'ทั้งหมด' };
export const usageTab = (cat) => (USAGE_TABS[cat] ? cat : 'loss_known');
export const inUsageTab = (tab) => (d) => tab === 'all' || d.group === tab;
// กลุ่มที่ส่วนกลางควรติดตามกับผู้ผลิต = เบิกจ่ายไม่ได้ และรหัสอยู่ในไฟล์ 24 หลักแล้ว (มีชื่อผู้ผลิต)
export const FOLLOW_UP_CATS = ['kpi_nodg', 'none'];

const uniq = (list) => [...new Set(list.filter(Boolean))];

// ข้อมูลจากไฟล์รหัส 24 หลัก + TTMT Master ของรหัสหนึ่ง (รหัสเดียวมีได้หลายแถว — TTMTID ต่างกัน)
function drugInfo(rows) {
  const best = rows.find((r) => r.has_drug_group) || rows.find((r) => r.in_master) || rows[0];
  const dgReason = rows.some((r) => r.has_drug_group)
    ? null
    : !rows.some((r) => r.ttmtid)
      ? 'ยังไม่มี TTMTID'
      : !rows.some((r) => r.in_master)
        ? 'TTMTID ไม่พบใน TTMT Master'
        : 'TTMT Master ยังไม่ระบุ Drug Group';
  return {
    drug_name: best.drug_name,
    trade_name: best.trade_name,
    drug_type: best.drug_type,
    source_code: best.source_code,
    manufacturer: uniq(rows.map((r) => r.manufacturer)).join(' / ') || null,
    registration_no: uniq(rows.map((r) => r.registration_no)).join(', ') || null,
    ttmtids: uniq(rows.map((r) => r.ttmtid)),
    drug_groups: uniq(rows.map((r) => r.drug_group)),
    dg_reason: dgReason,
  };
}

/**
 * รหัสยาทั้งหมดที่จ่ายในพื้นที่ที่เลือก เรียงตามครั้ง UC ปีล่าสุด พร้อมสถานะนับมูลค่ายา / Drug Group และผู้ผลิต
 * → { items: [{ code24, cat, kpi, ..., byYear }], cats: { <cat>: { codes, vs_uc, kpi_value } }, curYear }
 */
export function getDrugUsage(q, sets) {
  // ผลเดิมใช้ซ้ำได้จนกว่าไฟล์ข้อมูล (dataset) หรือ herb.db (อัปโหลดไฟล์อ้างอิงใหม่) จะเปลี่ยน — ระดับประเทศใช้เวลา ~2 วินาที
  const herb = getDb();
  const cache = globalThis.__drugUsage?.herb === herb ? globalThis.__drugUsage : (globalThis.__drugUsage = { herb, map: new Map() });
  const key = JSON.stringify([q.view, q.zone, q.province, q.district, q.hosp, q.type, sets.map((s) => s.ds)]);
  if (!cache.map.has(key)) {
    if (cache.map.size >= 20) cache.map.delete(cache.map.keys().next().value);
    cache.map.set(key, buildDrugUsage(q, sets, herb));
  }
  return cache.map.get(key);
}

function buildDrugUsage(q, sets, herb) {
  const scope = scopeWhere(q, 'h');
  const dsw = dsWhere(sets, 's.ds');
  const rows = getKpiDb()
    .prepare(
      `SELECT s.ds, COALESCE(s.did_clean, '') code24, MAX(s.didstd) didstd, s.code11, m.full_name, s.price,
              COUNT(DISTINCT s.hospcode) hosp_count, SUM(s.vs_all) vs_all, SUM(s.vs_uc) vs_uc, SUM(s.kpi_value) kpi_value
         FROM sttm4 s
         JOIN kpi_hosp h ON h.ds = s.ds AND h.hospcode = s.hospcode
         LEFT JOIN herbal_drug_master_11 m ON m.code11 = s.code11
        WHERE ${scope.sql} AND ${dsw.sql}
        GROUP BY s.ds, s.did_clean`
    )
    .all({ ...scope.params, ...dsw.params });

  const lookup = herb.prepare(
    `SELECT drug_type, drug_name, trade_name, source_code, manufacturer, registration_no, ttmtid,
            in_master, has_drug_group, drug_group
       FROM drug_lookup WHERE code24 = ? ORDER BY id`
  );
  const curYear = sets[sets.length - 1]?.year;
  const items = mergeByYear(rows, (r) => r.code24, sets)
    .map((d) => {
      const ref = d.code24.length === 24 ? lookup.all(d.code24) : [];
      const kpi = d.price !== null;
      const info = ref.length ? drugInfo(ref) : null;
      const dg = Boolean(info?.drug_groups.length);
      const cat = !info ? 'not24' : kpi ? (dg ? 'ok' : 'kpi_nodg') : dg ? 'dg_nokpi' : 'none';
      return { ...d, ...info, in24: Boolean(info), kpi, dg, cat, group: groupOf(cat) };
    })
    .sort(
      (a, b) =>
        (b.byYear[curYear]?.vs_uc || 0) - (a.byYear[curYear]?.vs_uc || 0) ||
        (b.byYear[curYear]?.hosp_count || 0) - (a.byYear[curYear]?.hosp_count || 0) ||
        a.code24.localeCompare(b.code24)
    );

  // สรุปรายกลุ่ม: ปีล่าสุด (cats) และทุกปี (groups[g].byYear) — items = รายการยา (หน่วยบริการ × รหัสยา)
  const blank = () => ({ codes: 0, vs_uc: 0, kpi_value: 0, items: 0 });
  const add = (t, v) => {
    t.codes += 1;
    t.vs_uc += Number(v.vs_uc || 0);
    t.kpi_value += Number(v.kpi_value || 0);
    t.items += Number(v.hosp_count || 0);
  };
  const cats = Object.fromEntries(Object.keys(USAGE_CATS).map((c) => [c, blank()]));
  const groups = Object.fromEntries(
    Object.keys(CLAIM_GROUPS).map((g) => [g, { ...blank(), byYear: Object.fromEntries(sets.map((s) => [s.year, blank()])) }])
  );
  for (const d of items) {
    const v = d.byYear[curYear];
    if (v) {
      add(cats[d.cat], v);
      add(groups[d.group], v);
    }
    for (const [y, yv] of Object.entries(d.byYear)) if (groups[d.group].byYear[y]) add(groups[d.group].byYear[y], yv);
  }
  return { items, cats, groups, curYear };
}

// สรุปรายผู้ผลิต เฉพาะรหัสที่เบิกจ่ายไม่ได้ (FOLLOW_UP_CATS) เรียงตามครั้ง UC ปีล่าสุด
export function usageByManufacturer(items, curYear) {
  const map = new Map();
  for (const d of items) {
    if (!FOLLOW_UP_CATS.includes(d.cat)) continue;
    const name = d.manufacturer || 'ไม่ระบุผู้ผลิต';
    if (!map.has(name))
      map.set(name, { manufacturer: name, codes: 0, vs_uc: 0, kpi_value: 0, top: [], ...Object.fromEntries(FOLLOW_UP_CATS.map((c) => [c, 0])) });
    const m = map.get(name);
    m.codes += 1;
    m[d.cat] += 1;
    m.vs_uc += Number(d.byYear[curYear]?.vs_uc || 0);
    m.kpi_value += Number(d.byYear[curYear]?.kpi_value || 0);
    if (m.top.length < 3) m.top.push(d.drug_name || d.code24);
  }
  return [...map.values()].sort((a, b) => b.vs_uc - a.vs_uc || b.codes - a.codes);
}
