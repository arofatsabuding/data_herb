import ExcelButton from '@/components/ExcelButton';
import { TARGET_LEVELS, TARGET_PERIODS, TARGET_STATUS } from '@/lib/targets';

const num = (n) => Number(n || 0).toLocaleString('th-TH', { maximumFractionDigits: 2 });
const when = (t) =>
  t ? new Date(t).toLocaleString('th-TH', { timeZone: 'Asia/Bangkok', dateStyle: 'medium', timeStyle: 'short' }) + ' น.' : '-';

const TONE = {
  pending: 'bg-amber-100 text-amber-800',
  approved: 'bg-emerald-100 text-emerald-800',
  rejected: 'bg-rose-100 text-rose-700',
  replaced: 'bg-gray-100 text-gray-600',
};

const day = (t) => (t ? new Date(t).toLocaleDateString('th-TH', { timeZone: 'Asia/Bangkok', dateStyle: 'medium' }) : '-');
const time = (t) => (t ? new Date(t).toLocaleTimeString('th-TH', { timeZone: 'Asia/Bangkok', timeStyle: 'short' }) + ' น.' : '');

// วันที่ + เวลาบรรทัดล่าง (Excel ได้ข้อความเต็มจาก data-excel)
const When = ({ at }) => (
  <>
    <div className="whitespace-nowrap">{day(at)}</div>
    {at && <div className="whitespace-nowrap text-xs text-gray-500">{time(at)}</div>}
  </>
);

// ตารางคำขอค่าเป้าหมาย (เขต / จังหวัด / อำเภอ / หน่วยบริการ) — ใช้ในหน้า /targets และ /admin · actions(row) = ปุ่มท้ายแถว (เช่น อนุมัติ/ไม่อนุมัติ, แก้ไข)
// row.prev = ค่าที่อนุมัติอยู่ของพื้นที่เดียวกัน (คำขอแก้ไขในหน้า /admin) → แสดง "เดิม …" ใต้ค่าที่เปลี่ยน
// บนหน้าเว็บรวม ระดับ / รหัส / ปี ไว้ใต้ชื่อพื้นที่ — คอลัมน์แยกที่ซ่อนไว้ (hidden) ยังออกใน Excel ครบ
export default function TargetTable({ id, title, rows, sheet, filename, actions, empty = 'ยังไม่มีรายการ', reviewer = false }) {
  const TH = 'px-4 py-2 font-semibold align-bottom';
  const TD = 'px-4 py-3 align-top';
  const HIDE = 'hidden';
  const tail = 2 + (reviewer ? 1 : 0) + (actions ? 1 : 0);
  return (
    <section className="card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 px-6 py-4">
        <h2 className="text-lg font-bold text-gray-800">
          {title} ({num(rows.length)} รายการ)
        </h2>
        {rows.length > 0 && <ExcelButton tables={[{ id, name: sheet }]} filename={filename} />}
      </div>
      {rows.length === 0 ? (
        <p className="px-6 py-6 text-sm text-gray-500">{empty}</p>
      ) : (
        <div className="max-h-[36rem] overflow-auto">
          <table id={id} className="w-full min-w-[66rem] text-sm">
            <thead className="sticky top-0 z-10 bg-gradient-to-r from-emerald-50 to-teal-50 text-left text-emerald-900">
              <tr>
                <th rowSpan={2} className={`${TH} w-32`}>ส่งเมื่อ</th>
                <th rowSpan={2} className={`${TH} min-w-[14rem]`} data-excel-skip="1">พื้นที่</th>
                <th rowSpan={2} className={HIDE}>ปี</th>
                <th rowSpan={2} className={HIDE}>ระดับ</th>
                <th rowSpan={2} className={HIDE}>รหัส</th>
                <th rowSpan={2} className={HIDE}>พื้นที่</th>
                <th colSpan={TARGET_PERIODS.length} className="border-b border-emerald-100 px-4 pb-1 pt-2 text-center font-semibold">
                  เป้าหมาย (บาท)
                </th>
                <th rowSpan={2} className={`${TH} min-w-[11rem]`}>ผู้ส่ง</th>
                <th rowSpan={2} className={`${TH} w-28`}>สถานะ</th>
                {reviewer && <th rowSpan={2} className={`${TH} min-w-[11rem]`}>ผู้พิจารณา</th>}
                {actions && <th rowSpan={2} className={`${TH} w-40`} data-excel-skip="1"></th>}
              </tr>
              <tr>
                {/* แถวหัวตารางที่ 2 ใน Excel: เว้น 5 คอลัมน์แรก (ส่งเมื่อ ปี ระดับ รหัส พื้นที่) ให้ตรงกับข้อมูล */}
                <th className={HIDE} colSpan={5}></th>
                {TARGET_PERIODS.map((p) => (
                  <th key={p.key} className="whitespace-nowrap px-4 pb-2 pt-1 text-right font-semibold" data-excel={`เป้าหมาย ${p.label} (บาท)`}>
                    {p.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {rows.map((t) => (
                <tr key={t.id} className="hover:bg-emerald-50/40">
                  <td className={TD} data-excel={when(t.submitted_at)}>
                    <When at={t.submitted_at} />
                  </td>
                  <td className={TD} data-excel-skip="1">
                    <div className="font-medium text-gray-800">{t.area_name || '-'}</div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-gray-500">
                      <span className="badge bg-emerald-50 text-emerald-700">{TARGET_LEVELS[t.level]?.label || t.level}</span>
                      <span className="mono">{t.code}</span>
                      <span>· ปี {t.year}</span>
                    </div>
                  </td>
                  <td className={HIDE}>{t.year}</td>
                  <td className={HIDE}>{TARGET_LEVELS[t.level]?.label || t.level}</td>
                  <td className={HIDE}>{t.code}</td>
                  <td className={HIDE}>{t.area_name || '-'}</td>
                  {TARGET_PERIODS.map((p) => (
                    <td key={p.key} className={`${TD} whitespace-nowrap text-right tabular-nums`} data-excel={t[p.key] == null ? '-' : num(t[p.key])}>
                      {t[p.key] == null ? <span className="text-gray-300">-</span> : num(t[p.key])}
                      {t.prev && t.prev[p.key] !== t[p.key] && (
                        <div className="text-xs font-normal text-amber-700" title="ค่าที่อนุมัติอยู่ตอนนี้">
                          เดิม {t.prev[p.key] == null ? '-' : num(t.prev[p.key])}
                        </div>
                      )}
                    </td>
                  ))}
                  <td className={`${TD} break-words`}>{t.submitted_name || '-'}</td>
                  <td className={TD} data-excel={TARGET_STATUS[t.status]}>
                    <span className={`badge whitespace-nowrap ${TONE[t.status]}`}>{TARGET_STATUS[t.status]}</span>
                  </td>
                  {reviewer && (
                    <td className={TD} data-excel={t.reviewed_name ? `${t.reviewed_name} (${when(t.reviewed_at)})` : '-'}>
                      <div>{t.reviewed_name || '-'}</div>
                      {t.reviewed_at && <div className="whitespace-nowrap text-xs text-gray-500">{when(t.reviewed_at)}</div>}
                    </td>
                  )}
                  {actions && (
                    <td className={TD} data-excel-skip="1">
                      {actions(t)}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
            <tfoot className="sticky bottom-0 border-t-2 border-emerald-200 bg-emerald-50 font-bold text-gray-800">
              <tr>
                <td className="px-4 py-3" colSpan={2} data-excel-skip="1">
                  รวม ({num(rows.length)} รายการ)
                </td>
                <td className={HIDE}>รวม ({num(rows.length)} รายการ)</td>
                <td className={HIDE} colSpan={4}></td>
                {TARGET_PERIODS.map((p) => (
                  <td key={p.key} className="whitespace-nowrap px-4 py-3 text-right tabular-nums">
                    {num(rows.reduce((s, t) => s + Number(t[p.key] || 0), 0))}
                  </td>
                ))}
                <td colSpan={tail}></td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </section>
  );
}
