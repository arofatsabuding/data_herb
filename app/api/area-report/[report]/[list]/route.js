// Excel ตารางรายการ (ทั้งหมด) ของเมนูยาสมุนไพร GMP / ความถูกต้องของรหัสยา / ยาสมุนไพรไม่น้อยกว่า 10 รายการ
// /api/area-report/<report>/<list>?view=...&province=... — ปี/ไฟล์ข้อมูลตาม cookie เหมือนหน้าเว็บ
import { cookies } from 'next/headers';
import { xlsxResponse } from '@/lib/excel';
import { kpiAvailable, parseKpiQuery, setsFromCookies } from '@/lib/kpi';
import { REPORTS, getAreaReport, listCell, listUnit, reportAvailable } from '@/lib/area-report';

export const dynamic = 'force-dynamic';

export async function GET(request, { params }) {
  const { report: key, list: id } = await params;
  const R = REPORTS[key];
  const list = R?.lists.find((l) => l.id === id);
  if (!list) return new Response('ไม่พบรายงาน', { status: 404 });
  if (!kpiAvailable() || !reportAvailable(R)) return new Response('ยังไม่มีข้อมูล', { status: 404 });
  const { q, missing } = parseKpiQuery(Object.fromEntries(request.nextUrl.searchParams));
  if (missing) return new Response(`กรุณาเลือก${missing}`, { status: 400 });

  const sets = setsFromCookies(await cookies());
  if (!sets.length) return new Response('ยังไม่มีข้อมูล', { status: 404 });
  const report = getAreaReport(R, q, sets);
  const items = report?.lists[id];
  if (!items) return new Response('ไม่พบข้อมูลของพื้นที่ที่เลือก', { status: 404 });

  const cols = list.columns.filter((c) => !(c.type === 'hosp' && q.view === 'hosp'));
  const rows = [['#', ...cols.map((c) => c.label)]];
  items.forEach((r, i) => rows.push([i + 1, ...cols.map((c) => listCell(R, c, r))]));
  // แถวรวม
  rows.push([`รวม ${items.length} ${listUnit(list)}`, ...cols.map((c) => (c.type === 'num' && !c.noSum ? items.reduce((s, r) => s + Number(r[c.key] || 0), 0) : ''))]);

  const year = sets[sets.length - 1].year;
  const area = String(q[q.view] || 'all').replace(/[^\w-]/g, '');
  return xlsxResponse(`${R.key}_${q.view}_${area}_${id}_${year}.xlsx`, [{ name: `${list.title} ${year}`, rows }]);
}
