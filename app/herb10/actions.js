'use server';

import { cookies } from 'next/headers';
import { VIEWS, kpiAvailable, parseKpiQuery, setsFromCookies } from '@/lib/kpi';
import { REPORTS, getAreaReport, getHerb10Hosps } from '@/lib/area-report';

// รายการยาของหน่วยบริการ 1 แห่ง (ปีล่าสุดที่เลือก) — modal เมื่อกดแถวในตาราง "หน่วยบริการในพื้นที่" ของเมนู /herb10
// ใช้รายงานระดับหน่วยบริการชุดเดียวกับหน้า /herb10?view=hosp (เก็บผลด้วย lib/memo.js)
export async function hospDrugDetail(hospcode) {
  const hosp = String(hospcode || '').trim();
  if (!/^[\w-]{1,20}$/.test(hosp)) return { error: 'รหัสหน่วยบริการไม่ถูกต้อง' };
  if (!kpiAvailable()) return { error: 'ยังไม่มีข้อมูลมูลค่ายาสมุนไพร' };
  const sets = setsFromCookies(await cookies());
  if (!sets.length) return { error: 'ยังไม่มีข้อมูลมูลค่ายาสมุนไพร' };
  const report = getAreaReport(REPORTS.herb10, { view: 'hosp', type: '', hosp }, sets);
  if (!report) return { error: 'ไม่พบหน่วยบริการในข้อมูล' };
  return {
    title: report.area.title,
    subtitle: report.area.subtitle,
    year: sets[sets.length - 1].year,
    items: report.lists.drugs.map((d) => ({ code: d.didstd || d.code24 || '', name: d.drug_name || '', ok: d.cat === 'ok', vs_uc: d.vs_uc || 0 })),
  };
}

// หน่วยบริการในพื้นที่ย่อย 1 แถว (เขต / จังหวัด / อำเภอ) + จำนวนและชื่อยาที่รหัสถูกต้อง — modal เมื่อกดแถวในตารางแยกพื้นที่ของ /herb10
export async function areaHospsDetail(params, childKey) {
  const { q, missing } = parseKpiQuery(params && typeof params === 'object' ? params : {});
  const child = VIEWS[q.view].child;
  if (missing || !child || child === 'hosp' || !/^[\w-]{1,20}$/.test(String(childKey || ''))) return { error: 'ข้อมูลไม่ถูกต้อง' };
  if (!kpiAvailable()) return { error: 'ยังไม่มีข้อมูลมูลค่ายาสมุนไพร' };
  const sets = setsFromCookies(await cookies());
  if (!sets.length) return { error: 'ยังไม่มีข้อมูลมูลค่ายาสมุนไพร' };
  return { year: sets[sets.length - 1].year, hosps: getHerb10Hosps(q, String(childKey), sets) || [] };
}
