'use client';

import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { codeErrorDetail } from '@/app/kpi/actions';
import ExcelButton from './ExcelButton';

// แถวในตาราง "อัตรารหัสยาที่ผิดพลาด" — กดตรงไหนของแถวก็ได้ → หน้าต่าง (modal) แสดงว่ารหัสที่ผิดมาจากหน่วยบริการใดบ้างในพื้นที่นั้น
// query = พื้นที่ที่เลือกอยู่ (q ของหน้า /kpi) · childKey = รหัสของแถวที่กด (เขต / จังหวัด / อำเภอ / หน่วยบริการ) · children = เซลล์ของแถว
// modal วาดผ่าน portal ที่ document.body (ใส่ <div> ใน <tr> ไม่ได้)
const num = (n) => Number(n || 0).toLocaleString('th-TH', { maximumFractionDigits: 0 });
const rate = (bad, all) => (Number(all) ? (Number(bad || 0) / Number(all)) * 100 : null);
const pct = (v) => (v === null ? '-' : `${v.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`);
const PAGE = 200;
const SHOW_CODES = 6;

export default function CodeErrorRow({ query, childKey, label, childLabel, className = '', children }) {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [onlyBad, setOnlyBad] = useState(true);
  const [limit, setLimit] = useState(PAGE);

  async function show() {
    setOpen(true);
    if (data) return;
    setError('');
    try {
      const res = await codeErrorDetail(query, childKey);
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

  const view = useMemo(() => {
    if (!data) return null;
    const years = data.years;
    const cy = years[years.length - 1];
    const codesOf = new Map();
    for (const c of data.codes) {
      if (c.year !== cy) continue;
      if (!codesOf.has(c.hospcode)) codesOf.set(c.hospcode, []);
      codesOf.get(c.hospcode).push(c);
    }
    const bad = (h, y) => h.byYear[y]?.bad_rows || 0;
    const all = [...data.hosps].sort(
      (a, b) =>
        bad(b, cy) - bad(a, cy) ||
        (rate(bad(b, cy), b.byYear[cy]?.rows) ?? -1) - (rate(bad(a, cy), a.byYear[cy]?.rows) ?? -1) ||
        years.reduce((s, y) => s + bad(b, y), 0) - years.reduce((s, y) => s + bad(a, y), 0) ||
        String(a.key).localeCompare(String(b.key))
    );
    const withBad = all.filter((h) => years.some((y) => bad(h, y) > 0));
    const total = (y, f) => all.reduce((s, h) => s + Number(h.byYear[y]?.[f] || 0), 0);
    return { years, cy, codesOf, all, withBad, total };
  }, [data]);

  const rows = view ? (onlyBad ? view.withBad : view.all) : [];
  const nameOf = new Map((data?.hosps || []).map((h) => [h.key, h]));
  const sheets = view && [
    {
      name: 'แยกตามหน่วยบริการ',
      rows: [
        ['#', 'รหัสหน่วยบริการ', 'หน่วยบริการ', 'อำเภอ', 'จังหวัด', ...view.years.flatMap((y) => [`ผิดพลาด ${y}`, `ทั้งหมด ${y}`, `ร้อยละ ${y}`])],
        ...rows.map((h, i) => [
          i + 1,
          h.key,
          h.name,
          h.district,
          h.province,
          ...view.years.flatMap((y) => {
            const v = h.byYear[y];
            const r = v ? rate(v.bad_rows, v.rows) : null;
            return [v?.bad_rows ?? '', v?.rows ?? '', r === null ? '' : `${r.toFixed(2)}%`];
          }),
        ]),
        [
          onlyBad ? 'รวมเฉพาะหน่วยบริการที่มีรหัสผิด' : 'รวมทั้งพื้นที่',
          `${rows.length} หน่วยบริการ`,
          '',
          '',
          '',
          ...view.years.flatMap((y) => {
            const b = rows.reduce((s, h) => s + Number(h.byYear[y]?.bad_rows || 0), 0);
            const a = rows.reduce((s, h) => s + Number(h.byYear[y]?.rows || 0), 0);
            const r = rate(b, a);
            return [b, a, r === null ? '' : `${r.toFixed(2)}%`];
          }),
        ],
      ],
    },
    {
      name: `รหัสที่ผิดพลาด ปี ${view.cy}`,
      rows: [
        ['รหัสหน่วยบริการ', 'หน่วยบริการ', 'อำเภอ', 'จังหวัด', 'รหัสที่ส่งมา', 'กลุ่มยา 11 หลัก', 'ชื่อกลุ่มยา', 'ครั้งที่จ่าย UC'],
        ...data.codes.map((c) => {
          const h = nameOf.get(c.hospcode) || {};
          return [c.hospcode, h.name || '', h.district || '', h.province || '', c.code || '(ว่าง)', c.code11, c.group11, c.vs_uc];
        }),
        [`รวม ${data.codes.length} รายการ`, '', '', '', '', '', '', data.codes.reduce((s, c) => s + Number(c.vs_uc || 0), 0)],
      ],
    },
  ];

  return (
    <>
      <tr
        tabIndex={0}
        role="button"
        aria-label={`ดูรหัสยาที่ผิดพลาดของ ${label} แยกตามหน่วยบริการ`}
        onClick={show}
        onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), show())}
        className={`cursor-pointer focus:outline-none focus-visible:bg-rose-50 ${className}`}
      >
        {children}
      </tr>
      {open &&
        createPortal(
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-gray-900/40 p-3 sm:p-6" onClick={() => setOpen(false)}>
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`รหัสยาที่ผิดพลาด ${label}`}
            className="flex max-h-full w-full max-w-6xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-rose-100 bg-gradient-to-r from-rose-50 to-red-50 px-6 py-4">
              <div>
                <h3 className="text-lg font-bold text-rose-900">รหัสยาที่ผิดพลาด · {label}</h3>
                <p className="text-xs text-rose-800/80">
                  แยกตามหน่วยบริการใน{childLabel}นี้ · นับตามรายการยา (หน่วยบริการ × รหัสยา) · รหัสที่ส่งมาไม่พบในไฟล์รหัสยาแผนไทย 24 หลัก
                </p>
              </div>
              <div className="flex items-center gap-2">
                {view && <ExcelButton tone="rose" sheets={sheets} filename={`code_errors_${childKey || 'none'}`} />}
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="ปิด"
                  className="rounded-xl border border-rose-200 bg-white px-3 py-1.5 text-sm font-semibold text-rose-700 hover:bg-rose-50"
                >
                  ✕ ปิด
                </button>
              </div>
            </div>

            {!view && !error && <p className="px-6 py-10 text-center text-sm text-gray-500">กำลังโหลด…</p>}
            {error && <p className="px-6 py-10 text-center text-sm text-rose-600">{error}</p>}

            {view && (
              <>
                <div className="flex flex-wrap items-center gap-x-5 gap-y-2 px-6 py-3 text-sm text-gray-600">
                  {view.years.map((y) => (
                    <span key={y}>
                      ปี {y}: ผิดพลาด <b className={y === view.cy ? 'text-rose-600' : 'text-gray-800'}>{num(view.total(y, 'bad_rows'))}</b> /{' '}
                      {num(view.total(y, 'rows'))} รายการ ({pct(rate(view.total(y, 'bad_rows'), view.total(y, 'rows')))})
                    </span>
                  ))}
                  <span>
                    หน่วยบริการที่มีรหัสผิด <b className="text-rose-600">{num(view.withBad.length)}</b> จาก {num(view.all.length)} แห่ง
                  </span>
                  <label className="ml-auto inline-flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={onlyBad}
                      onChange={(e) => {
                        setOnlyBad(e.target.checked);
                        setLimit(PAGE);
                      }}
                    />
                    แสดงเฉพาะหน่วยบริการที่มีรหัสผิด
                  </label>
                </div>
                <div className="min-h-0 flex-1 overflow-auto border-t border-rose-100">
                  <table className="w-full min-w-[56rem] text-sm">
                    <thead className="sticky top-0 z-10 bg-rose-50 text-left text-rose-900">
                      <tr>
                        <th className="w-12 px-4 py-3 font-semibold">#</th>
                        <th className="min-w-[16rem] px-4 py-3 font-semibold">หน่วยบริการ</th>
                        {view.years.map((y) => (
                          <th key={y} className="w-36 whitespace-nowrap px-4 py-3 text-right font-semibold">
                            ปี {y}
                            <div className="text-xs font-normal text-rose-800/70">ผิดพลาด / ทั้งหมด</div>
                          </th>
                        ))}
                        <th className="min-w-[18rem] px-4 py-3 font-semibold">รหัสที่ผิด ปี {view.cy} (ครั้งที่จ่าย UC)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-rose-50">
                      {rows.slice(0, limit).map((h, i) => {
                        const codes = view.codesOf.get(h.key) || [];
                        return (
                          <tr key={h.key} className="align-top hover:bg-rose-50/50">
                            <td className="px-4 py-2 text-gray-400">{i + 1}</td>
                            <td className="px-4 py-2">
                              <div className="font-semibold text-gray-800">{h.name || h.key}</div>
                              <div className="text-xs text-gray-500">
                                <span className="mono">{h.key}</span>
                                {h.district && ` · อ.${h.district}`}
                                {h.province && ` จ.${h.province}`}
                              </div>
                            </td>
                            {view.years.map((y) => {
                              const v = h.byYear[y];
                              const r = v ? rate(v.bad_rows, v.rows) : null;
                              return (
                                <td key={y} className="whitespace-nowrap px-4 py-2 text-right">
                                  <div className={`font-semibold ${y === view.cy ? (r ? 'text-rose-600' : 'text-gray-700') : 'text-gray-600'}`}>{pct(r)}</div>
                                  <div className="text-xs text-gray-500">{v ? `${num(v.bad_rows)} / ${num(v.rows)}` : 'ไม่มีข้อมูล'}</div>
                                </td>
                              );
                            })}
                            <td className="px-4 py-2">
                              {codes.length ? (
                                <div className="flex flex-wrap gap-1">
                                  {codes.slice(0, SHOW_CODES).map((c) => (
                                    <span key={c.code} className="mono rounded-md bg-rose-50 px-1.5 py-0.5 text-xs text-rose-800" title={`กลุ่มยา 11 หลัก ${c.code11 || '-'}: ${c.group11} · ครั้งที่จ่าย UC ${num(c.vs_uc)}`}>
                                      {c.code || '(ว่าง)'} <span className="text-rose-500">({num(c.vs_uc)})</span>
                                    </span>
                                  ))}
                                  {codes.length > SHOW_CODES && <span className="text-xs text-gray-500">+ อีก {num(codes.length - SHOW_CODES)} รหัส (ดูใน Excel)</span>}
                                </div>
                              ) : (
                                <span className="text-xs text-gray-400">-</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                      {!rows.length && (
                        <tr>
                          <td colSpan={view.years.length + 3} className="px-4 py-8 text-center text-gray-500">
                            ไม่มีหน่วยบริการที่มีรหัสผิดในพื้นที่นี้
                          </td>
                        </tr>
                      )}
                    </tbody>
                    <tfoot className="sticky bottom-0 border-t-2 border-rose-200 bg-rose-50 font-bold text-rose-900">
                      <tr>
                        <td className="px-4 py-3" colSpan={2}>
                          {onlyBad ? `รวมเฉพาะหน่วยบริการที่มีรหัสผิด (${num(rows.length)} แห่ง)` : `รวมทั้งพื้นที่ (${num(rows.length)} หน่วยบริการ)`}
                        </td>
                        {view.years.map((y) => {
                          const b = rows.reduce((s, h) => s + Number(h.byYear[y]?.bad_rows || 0), 0);
                          const a = rows.reduce((s, h) => s + Number(h.byYear[y]?.rows || 0), 0);
                          return (
                            <td key={y} className="whitespace-nowrap px-4 py-3 text-right">
                              {pct(rate(b, a))}
                              <div className="text-xs font-normal text-gray-500">
                                {num(b)} / {num(a)}
                              </div>
                            </td>
                          );
                        })}
                        <td className="px-4 py-3 text-xs font-normal text-gray-500">
                          รหัสที่ผิดปี {view.cy}: {num(data.codes.length)} รายการ
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
                {rows.length > limit && (
                  <div className="border-t border-rose-100 py-3 text-center">
                    <button type="button" onClick={() => setLimit((l) => l + PAGE)} className="rounded-xl border border-rose-200 bg-white px-4 py-2 text-sm font-semibold text-rose-700 hover:bg-rose-50">
                      แสดงเพิ่ม (แสดงอยู่ {num(limit)} จาก {num(rows.length)} แห่ง — ดาวน์โหลด Excel ได้ครบ)
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </div>,
          document.body
        )}
    </>
  );
}
