'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { hospDrugDetail } from '@/app/herb10/actions';
import ExcelButton from './ExcelButton';

// แถวในตาราง "หน่วยบริการในพื้นที่" (เมนูยาสมุนไพร ≥ 10 รายการ) — กดตรงไหนของแถวก็ได้ → หน้าต่าง (modal) แสดงรายการยาของหน่วยบริการนั้น
// children = เซลล์ของแถว · modal วาดผ่าน portal ที่ document.body (ใส่ <div> ใน <tr> ไม่ได้)
const num = (n) => Number(n || 0).toLocaleString('th-TH', { maximumFractionDigits: 0 });
const MIN = 10;

export default function HospDrugsRow({ hospcode, name, children }) {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  async function show() {
    setOpen(true);
    if (data) return;
    setError('');
    try {
      const res = await hospDrugDetail(hospcode);
      if (res.error) setError(res.error);
      else setData(res);
    } catch (err) {
      setError(err.message || String(err));
    }
  }

  // ปิดด้วย Esc และล็อกการเลื่อนหน้าหลักขณะเปิด
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
    };
  }, [open]);

  const items = data?.items || [];
  const valid = items.filter((d) => d.ok).length;
  const pass = valid >= MIN;
  const totalVs = items.reduce((s, d) => s + Number(d.vs_uc || 0), 0);
  const sheets = data && [
    {
      name: `รายการยา ${data.year}`,
      rows: [
        ['#', 'รหัสที่ส่งมา', 'ชื่อยา', 'ผลตรวจ', 'ครั้งที่จ่าย UC'],
        ...items.map((d, i) => [i + 1, d.code || '(ว่าง)', d.name, d.ok ? 'รหัสถูกต้อง' : 'รหัสผิด (ไม่นับ)', Number(d.vs_uc || 0)]),
        [`รวม ${items.length} รายการ (ถูกต้อง ${valid})`, '', '', '', totalVs],
      ],
    },
  ];

  return (
    <>
      <tr
        className="cursor-pointer hover:bg-emerald-50/60"
        title="กดเพื่อดูรายการยาของหน่วยบริการนี้"
        tabIndex={0}
        onClick={show}
        onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), show())}
      >
        {children}
      </tr>
      {open &&
        createPortal(
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-gray-900/40 p-3 sm:p-6" onClick={() => setOpen(false)}>
            <div
              role="dialog"
              aria-modal="true"
              aria-label={`รายการยาของ ${name}`}
              className="flex max-h-full w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-emerald-100 bg-gradient-to-r from-emerald-50 to-teal-50 px-6 py-4">
                <div>
                  <h3 className="text-lg font-bold text-emerald-900">{data?.title || name}</h3>
                  <p className="text-xs text-emerald-800/80">{data?.subtitle || `รหัส ${hospcode}`}</p>
                  {data && (
                    <p className="mt-1 text-sm text-gray-700">
                      ปี {data.year} · ยาสมุนไพรที่รหัสถูกต้อง <b>{num(valid)}</b> รายการ จากรหัสที่ส่งมา {num(items.length)} รหัส ·{' '}
                      <span
                        className={`rounded-full px-2 py-0.5 text-xs font-semibold ${pass ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}
                      >
                        {pass ? 'ไม่น้อยกว่า 10 รายการ' : 'น้อยกว่า 10 รายการ'}
                      </span>
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  {data && <ExcelButton sheets={sheets} filename={`herb10_hosp_${hospcode}_${data.year}`} />}
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    className="rounded-xl border border-gray-200 bg-white px-3 py-1.5 text-sm text-gray-600 hover:bg-gray-50"
                  >
                    ปิด
                  </button>
                </div>
              </div>
              <div className="overflow-auto">
                {error ? (
                  <p className="px-6 py-8 text-center text-sm text-rose-600">{error}</p>
                ) : !data ? (
                  <p className="px-6 py-8 text-center text-sm text-gray-500">กำลังโหลด…</p>
                ) : items.length ? (
                  <table className="w-full min-w-[40rem] text-sm">
                    <thead className="sticky top-0 z-10 bg-emerald-50 text-left text-emerald-900">
                      <tr>
                        <th className="px-4 py-3 font-semibold">#</th>
                        <th className="px-4 py-3 font-semibold">รหัสที่ส่งมา</th>
                        <th className="px-4 py-3 font-semibold">ชื่อยา</th>
                        <th className="px-4 py-3 font-semibold">ผลตรวจ</th>
                        <th className="px-4 py-3 text-right font-semibold">ครั้งที่จ่าย UC</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-50">
                      {items.map((d, i) => (
                        <tr key={i} className={d.ok ? '' : 'bg-rose-50/40'}>
                          <td className="px-4 py-2 text-gray-400">{i + 1}</td>
                          <td className="mono whitespace-nowrap px-4 py-2 text-xs text-gray-700">{d.code || '(ว่าง)'}</td>
                          <td className="px-4 py-2 text-gray-800">{d.name || <span className="text-gray-400">-</span>}</td>
                          <td className="px-4 py-2">
                            <span
                              className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold ${d.ok ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-700'}`}
                            >
                              {d.ok ? 'รหัสถูกต้อง' : 'รหัสผิด (ไม่นับ)'}
                            </span>
                          </td>
                          <td className="px-4 py-2 text-right text-gray-700">{num(d.vs_uc)}</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot className="sticky bottom-0 border-t-2 border-emerald-200 bg-emerald-50 font-bold text-emerald-900">
                      <tr>
                        <td className="px-4 py-3" colSpan={4}>
                          รวม {num(items.length)} รายการ (รหัสถูกต้อง {num(valid)} · รหัสผิด {num(items.length - valid)})
                        </td>
                        <td className="px-4 py-3 text-right">{num(totalVs)}</td>
                      </tr>
                    </tfoot>
                  </table>
                ) : (
                  <p className="px-6 py-8 text-center text-sm text-gray-500">ไม่มีรายการยาในปีนี้</p>
                )}
              </div>
              <div className="border-t border-gray-100 px-6 py-3 text-right text-sm">
                <Link href={`/herb10?view=hosp&hosp=${encodeURIComponent(hospcode)}`} className="font-semibold text-emerald-700 hover:underline">
                  เปิดหน้าหน่วยบริการนี้ →
                </Link>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
