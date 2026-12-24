// Excel ของหน้าต่าง "หน่วยบริการใน…" (เมนูยาสมุนไพร ≥ 10 รายการ)
// /api/herb10/area-hosps?view=province&province=96&child=9611 — sheet 1 = หน่วยบริการ, sheet 2 = รายการยาของแต่ละหน่วยบริการ
// ปี/ไฟล์ข้อมูลตาม cookie เหมือนหน้าเว็บ
import { cookies } from 'next/headers';
import { xlsxResponse } from '@/lib/excel';
import { VIEWS, kpiAvailable, parseKpiQuery, setsFromCookies } from '@/lib/kpi';
import { getHerb10HospDrugs, getHerb10Hosps } from '@/lib/area-report';

export const dynamic = 'force-dynamic';

const passLabel = (n) => (n >= 10 ? 'ไม่น้อยกว่า 10 รายการ' : 'น้อยกว่า 10 รายการ');

export async function GET(request) {
  const sp = Object.fromEntries(request.nextUrl.searchParams);
  const { q, missing } = parseKpiQuery(sp);
  const child = String(sp.child || '');
  if (missing || !VIEWS[q.view].child || VIEWS[q.view].child === 'hosp' || !/^[\w-]{1,20}$/.test(child))
    return new Response('ข้อมูลไม่ถูกต้อง', { status: 400 });
  if (!kpiAvailable()) return new Response('ยังไม่มีข้อมูล', { status: 404 });
  const sets = setsFromCookies(await cookies());
  if (!sets.length) return new Response('ยังไม่มีข้อมูล', { status: 404 });

  const hosps = getHerb10Hosps(q, child, sets) || [];
  const drugs = getHerb10HospDrugs(q, child, sets) || [];
  const year = sets[sets.length - 1].year;
  const pass = hosps.filter((h) => h.cat === 'pass').length;

  const hospRows = [
    ['#', 'รหัสหน่วยบริการ', 'หน่วยบริการ', 'อำเภอ', 'จังหวัด', 'ยาที่ถูกต้อง (รายการ)', 'รหัสที่ส่งมา', 'ผล', 'ชื่อยาที่รหัสถูกต้อง'],
    ...hosps.map((h, i) => [i + 1, h.hospcode, h.hosp_name || '', h.district || '', h.province || '', h.valid_n, h.all_n, passLabel(h.valid_n), h.drugs.join(', ')]),
    [`รวม ${hosps.length} แห่ง (ไม่น้อยกว่า 10 รายการ ${pass} แห่ง)`, '', '', '', '', '', '', '', ''],
  ];

  // รายการยา: เรียงหน่วยบริการตามลำดับใน sheet แรก แล้วรหัสถูกต้องขึ้นก่อน
  const byHosp = new Map();
  for (const d of drugs) {
    if (!byHosp.has(d.hospcode)) byHosp.set(d.hospcode, []);
    byHosp.get(d.hospcode).push(d);
  }
  const drugRows = [['#', 'รหัสหน่วยบริการ', 'หน่วยบริการ', 'อำเภอ', 'จังหวัด', 'ยาที่ถูกต้องของหน่วย (รายการ)', 'ผลหน่วยบริการ', 'รหัสที่ส่งมา', 'ชื่อยา', 'ผลตรวจรหัส', 'ครั้งที่จ่าย UC']];
  let n = 0;
  let vs = 0;
  let ok = 0;
  for (const h of hosps)
    for (const d of byHosp.get(h.hospcode) || []) {
      n += 1;
      vs += Number(d.vs_uc || 0);
      ok += d.ok ? 1 : 0;
      drugRows.push([
        n,
        h.hospcode,
        h.hosp_name || '',
        h.district || '',
        h.province || '',
        h.valid_n,
        passLabel(h.valid_n),
        d.didstd || d.code24 || '(ว่าง)',
        d.drug_name || '',
        d.ok ? 'รหัสถูกต้อง' : 'รหัสผิด (ไม่นับ)',
        Number(d.vs_uc || 0),
      ]);
    }
  drugRows.push([`รวม ${n} รายการ (รหัสถูกต้อง ${ok} · รหัสผิด ${n - ok}) จาก ${hosps.length} แห่ง`, '', '', '', '', '', '', '', '', '', vs]);

  return xlsxResponse(`herb10_${q.view}_${child}_hosps_${year}.xlsx`, [
    { name: `หน่วยบริการ ${year}`, rows: hospRows },
    { name: `รายการยา ${year}`, rows: drugRows },
  ]);
}
