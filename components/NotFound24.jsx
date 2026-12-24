// รหัส 24 หลักที่ไม่พบข้อมูล (ไม่พบในไฟล์รหัสยาแผนไทย 24 หลัก) ของพื้นที่ที่เลือก — ใช้ในเมนูความถูกต้องของรหัสยา
// items = getNotFound24(q, sets) (แสดง 300 รหัสแรก + total / sums ของทั้งหมด) · Excel ทั้งหมดที่ /api/kpi/not-found-24
import ExcelButton from '@/components/ExcelButton';
import { NOT_IN_GROUP } from '@/lib/kpi';

const num = (n) => Number(n || 0).toLocaleString('th-TH', { maximumFractionDigits: 0 });

export default function NotFound24({ items, q, years }) {
  const curYear = years[years.length - 1];
  const total = items.total ?? items.length;
  const isHosp = q.view === 'hosp';
  const get = (d, y, f) => d.byYear[y]?.[f] || 0;
  const xlsx = `/api/kpi/not-found-24?${new URLSearchParams(Object.entries(q).filter(([, v]) => v))}`;
  return (
    <section className="card mb-6 overflow-hidden border border-amber-200">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-100 bg-amber-50/60 px-6 py-4">
        <div>
          <h2 className="text-lg font-bold text-amber-900">รหัส 24 หลักที่ไม่พบข้อมูล ({num(total)} รหัส)</h2>
          <p className="text-xs text-amber-800">
            ไม่พบในไฟล์รหัสยาแผนไทย 24 หลัก จึงไม่มีชื่อยาและรหัสที่มาของยา · รวมทุกหน่วยบริการในพื้นที่ (1 แถว = 1 รหัส)
            {total > items.length && ` · แสดง ${num(items.length)} รหัสแรก (เรียงตามครั้ง UC ปี ${curYear})`}
          </p>
        </div>
        {total > 0 && <ExcelButton href={xlsx} tone="amber" label="ดาวน์โหลด Excel ทั้งหมด" />}
      </div>
      {total === 0 ? (
        <div className="px-6 py-6 text-center text-sm text-gray-500">พบรหัส 24 หลักครบทุกรายการ</div>
      ) : (
        <div className="max-h-[36rem] overflow-auto">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-amber-50 text-left text-amber-900">
              <tr>
                <th className="px-4 py-3 font-semibold">#</th>
                <th className="px-4 py-3 font-semibold">รหัส 24 หลัก</th>
                <th className="px-4 py-3 font-semibold">กลุ่มยา (11 หลัก)</th>
                {!isHosp && <th className="whitespace-nowrap px-4 py-3 text-right font-semibold">หน่วยบริการ</th>}
                {years.map((y) => (
                  <th key={y} className="whitespace-nowrap px-4 py-3 text-right font-semibold">
                    ครั้ง UC {y}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {items.map((d, i) => (
                <tr key={d.code24} className="hover:bg-amber-50/40">
                  <td className="px-4 py-2 text-gray-400">{i + 1}</td>
                  <td className="px-4 py-2">
                    <div className="mono text-gray-800">{d.code24 || '(ว่าง)'}</div>
                    {d.didstd && d.didstd !== d.code24 && (
                      <div className="mono text-xs text-amber-700" title="รหัสที่หน่วยบริการส่งมา ก่อนล้างอักขระ">
                        ส่งมา: {d.didstd}
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-2">
                    {d.price === null ? <span className="text-gray-400">{NOT_IN_GROUP}</span> : d.full_name}
                    <div className="mono text-xs text-gray-500">{d.code11 || '-'}</div>
                  </td>
                  {!isHosp && <td className="px-4 py-2 text-right">{num(Math.max(...years.map((y) => get(d, y, 'hosp_count'))))}</td>}
                  {years.map((y) => (
                    <td key={y} className="px-4 py-2 text-right">
                      {num(get(d, y, 'vs_uc'))}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
            <tfoot className="sticky bottom-0 border-t-2 border-amber-200 bg-amber-50 font-bold text-amber-900">
              <tr>
                <td className="px-4 py-3" colSpan={isHosp ? 3 : 4}>
                  รวมทั้งหมด ({num(total)} รหัส)
                </td>
                {years.map((y) => (
                  <td key={y} className="px-4 py-3 text-right">
                    {num(items.sums?.[y]?.vs_uc)}
                  </td>
                ))}
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </section>
  );
}
