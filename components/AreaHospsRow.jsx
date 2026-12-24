'use client';

import { Fragment, useEffect, useState } from 'react';
import Link from 'next/link';
import { areaHospsDetail } from '@/app/herb10/actions';
import ExcelButton from './ExcelButton';
import { ClickRow, DrugTable, MIN_DRUGS, Modal, PassBadge, Status, num, useHospDrugs } from './HospDrugsRow';

// เมนูยาสมุนไพร ≥ 10 รายการ: แถวเขต / จังหวัด / อำเภอ ในตารางแยกพื้นที่ — กดตรงไหนของแถวก็ได้ → หน้าต่าง (modal)
// แสดงหน่วยบริการในพื้นที่นั้น จำนวนยาที่รหัสถูกต้อง และชื่อยา · กดหน่วยบริการ → กางรายการยาเต็ม (รหัส, ผลตรวจ, ครั้งที่จ่าย)
// query = พื้นที่ที่เลือกอยู่ (q ของหน้า) · childKey = รหัสของแถวที่กด · children = เซลล์ของแถว
export default function AreaHospsRow({ query, childKey, label, children }) {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [onlyFail, setOnlyFail] = useState(false);
  const [expanded, setExpanded] = useState(null);

  async function show() {
    setOpen(true);
    if (data) return;
    setError('');
    try {
      const res = await areaHospsDetail(query, childKey);
      if (res.error) setError(res.error);
      else setData(res);
    } catch (err) {
      setError(err.message || String(err));
    }
  }

  const all = data?.hosps || [];
  const pass = all.filter((h) => h.cat === 'pass').length;
  const hosps = onlyFail ? all.filter((h) => h.cat !== 'pass') : all;
  // Excel จากเซิร์ฟเวอร์: sheet หน่วยบริการ + sheet รายการยาของแต่ละหน่วยบริการ (รวมรหัสผิด)
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(query || {})) if (v) params.set(k, v);
  params.set('child', childKey);
  const excelHref = `/api/herb10/area-hosps?${params}`;

  return (
    <>
      <ClickRow title="กดเพื่อดูหน่วยบริการและรายการยาในพื้นที่นี้" onOpen={show}>
        {children}
      </ClickRow>
      {open && (
        <Modal
          label={`หน่วยบริการใน ${label}`}
          title={`หน่วยบริการใน${label}`}
          subtitle="จำนวนยาสมุนไพรที่รหัสถูกต้อง (รหัส 24 หลักไม่ซ้ำที่พบในไฟล์ 24 หลัก) · กดที่หน่วยบริการเพื่อดูรายการยาเต็ม"
          info={
            data && (
              <>
                ปี {data.year} · หน่วยบริการ {num(all.length)} แห่ง · ไม่น้อยกว่า 10 รายการ <b>{num(pass)}</b> แห่ง (
                {all.length ? ((pass / all.length) * 100).toFixed(2) : '0.00'}%)
              </>
            )
          }
          actions={
            data && (
              <>
                <label className="flex items-center gap-1.5 text-sm text-gray-700">
                  <input type="checkbox" checked={onlyFail} onChange={(e) => setOnlyFail(e.target.checked)} />
                  เฉพาะที่น้อยกว่า 10 รายการ
                </label>
                <ExcelButton href={excelHref} />
              </>
            )
          }
          onClose={() => setOpen(false)}
        >
          {data && hosps.length ? (
            <table className="w-full min-w-[52rem] text-sm">
              <thead className="sticky top-0 z-10 bg-emerald-50 text-left text-emerald-900">
                <tr>
                  <th className="px-4 py-3 font-semibold">#</th>
                  <th className="min-w-[16rem] px-4 py-3 font-semibold">หน่วยบริการ</th>
                  <th className="whitespace-nowrap px-3 py-3 text-right font-semibold">ยาที่ถูกต้อง</th>
                  <th className="px-3 py-3 font-semibold">ผล</th>
                  <th className="px-4 py-3 font-semibold">ชื่อยาที่รหัสถูกต้อง</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {hosps.map((h, i) => (
                  <Fragment key={h.hospcode}>
                    <ClickRow
                      title="กดเพื่อดูรายการยาเต็มของหน่วยบริการนี้"
                      className={expanded === h.hospcode ? 'bg-emerald-50/60' : ''}
                      onOpen={() => setExpanded(expanded === h.hospcode ? null : h.hospcode)}
                    >
                      <td className="px-4 py-2 align-top text-gray-400">{i + 1}</td>
                      <td className="px-4 py-2 align-top">
                        <div className="font-semibold text-emerald-700">
                          {expanded === h.hospcode ? '▾' : '▸'} {h.hosp_name || h.hospcode}
                        </div>
                        <div className="text-xs text-gray-500">
                          <span className="mono">{h.hospcode}</span>
                          {h.district && ` · อ.${h.district}`}
                          {h.province && ` จ.${h.province}`}
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-right align-top">
                        <div className="font-semibold text-gray-800">{num(h.valid_n)} รายการ</div>
                        <div className="text-xs text-gray-500">จากรหัส {num(h.all_n)}</div>
                      </td>
                      <td className="px-3 py-2 align-top">
                        <PassBadge pass={h.cat === 'pass'} />
                      </td>
                      <td className="px-4 py-2 align-top text-xs leading-relaxed text-gray-700">
                        {h.drugs.length ? h.drugs.join(' · ') : <span className="text-gray-400">ไม่มียาที่รหัสถูกต้อง</span>}
                      </td>
                    </ClickRow>
                    {expanded === h.hospcode && (
                      <tr>
                        <td colSpan={5} className="bg-gray-50 px-4 py-3">
                          <HospDrugs hospcode={h.hospcode} />
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
              <tfoot className="sticky bottom-0 border-t-2 border-emerald-200 bg-emerald-50 font-bold text-emerald-900">
                <tr>
                  <td className="px-4 py-3" colSpan={2}>
                    รวม {num(hosps.length)} แห่ง
                  </td>
                  <td className="px-3 py-3 text-right">ผ่าน {num(hosps.filter((h) => h.valid_n >= MIN_DRUGS).length)}</td>
                  <td colSpan={2} />
                </tr>
              </tfoot>
            </table>
          ) : (
            <Status error={error} loading={!data} empty="ไม่มีหน่วยบริการ" />
          )}
        </Modal>
      )}
    </>
  );
}

// รายการยาเต็มของหน่วยบริการ (กางใต้แถว) — โหลดเมื่อกาง
function HospDrugs({ hospcode }) {
  const { data, error, load } = useHospDrugs(hospcode);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- โหลดครั้งเดียวตอนกาง
  useEffect(() => void load(), []);
  return (
    <div className="overflow-hidden rounded-xl border border-emerald-100 bg-white">
      {data?.items.length ? <DrugTable items={data.items} compact /> : <Status error={error} loading={!data} empty="ไม่มีรายการยาในปีนี้" />}
      <div className="border-t border-gray-100 px-3 py-2 text-right text-xs">
        <Link href={`/herb10?view=hosp&hosp=${encodeURIComponent(hospcode)}`} className="font-semibold text-emerald-700 hover:underline">
          เปิดหน้าหน่วยบริการนี้ →
        </Link>
      </div>
    </div>
  );
}
