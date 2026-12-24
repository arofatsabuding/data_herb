'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { hospDrugDetail } from '@/app/herb10/actions';
import ExcelButton from './ExcelButton';

// เมนูยาสมุนไพร ≥ 10 รายการ: แถวหน่วยบริการในตารางแยกพื้นที่ (ระดับอำเภอ) — กดตรงไหนของแถวก็ได้ → หน้าต่าง (modal) รายการยาของหน่วยบริการนั้น
// children = เซลล์ของแถว · modal วาดผ่าน portal ที่ document.body (ใส่ <div> ใน <tr> ไม่ได้)
// Modal / DrugTable / useHospDrugs ใช้ร่วมกับ components/AreaHospsRow.jsx
export const num = (n) => Number(n || 0).toLocaleString('th-TH', { maximumFractionDigits: 0 });
export const MIN_DRUGS = 10;

export function PassBadge({ pass }) {
  return (
    <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold ${pass ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>
      {pass ? 'ไม่น้อยกว่า 10 รายการ' : 'น้อยกว่า 10 รายการ'}
    </span>
  );
}

// แถวในตารางที่กดได้ (คลิก / Enter / Space)
export function ClickRow({ onOpen, title, children, className = '' }) {
  return (
    <tr
      className={`cursor-pointer hover:bg-emerald-50/60 ${className}`}
      title={title}
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onOpen())}
    >
      {children}
    </tr>
  );
}

// หน้าต่าง modal — ปิดด้วย Esc / ปุ่มปิด / กดนอกหน้าต่าง และล็อกการเลื่อนหน้าหลักขณะเปิด
export function Modal({ label, title, subtitle, info, actions, footer, onClose, children }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
    };
  }, [onClose]);
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-gray-900/40 p-3 sm:p-6" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={label}
        className="flex max-h-full w-full max-w-5xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-emerald-100 bg-gradient-to-r from-emerald-50 to-teal-50 px-6 py-4">
          <div>
            <h3 className="text-lg font-bold text-emerald-900">{title}</h3>
            {subtitle && <p className="text-xs text-emerald-800/80">{subtitle}</p>}
            {info && <p className="mt-1 text-sm text-gray-700">{info}</p>}
          </div>
          <div className="flex items-center gap-2">
            {actions}
            <button type="button" onClick={onClose} className="rounded-xl border border-gray-200 bg-white px-3 py-1.5 text-sm text-gray-600 hover:bg-gray-50">
              ปิด
            </button>
          </div>
        </div>
        <div className="overflow-auto">{children}</div>
        {footer && <div className="border-t border-gray-100 px-6 py-3 text-right text-sm">{footer}</div>}
      </div>
    </div>,
    document.body
  );
}

export function Status({ error, loading, empty }) {
  if (error) return <p className="px-6 py-8 text-center text-sm text-rose-600">{error}</p>;
  if (loading) return <p className="px-6 py-8 text-center text-sm text-gray-500">กำลังโหลด…</p>;
  return <p className="px-6 py-8 text-center text-sm text-gray-500">{empty}</p>;
}

// โหลดรายการยาของหน่วยบริการเมื่อเรียก load() ครั้งแรก
export function useHospDrugs(hospcode) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  async function load() {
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
  return { data, error, load };
}

export const drugSheetRows = (items) => [
  ['#', 'รหัสที่ส่งมา', 'ชื่อยา', 'ผลตรวจ', 'ครั้งที่จ่าย UC'],
  ...items.map((d, i) => [i + 1, d.code || '(ว่าง)', d.name, d.ok ? 'รหัสถูกต้อง' : 'รหัสผิด (ไม่นับ)', Number(d.vs_uc || 0)]),
  [`รวม ${items.length} รายการ (ถูกต้อง ${items.filter((d) => d.ok).length})`, '', '', '', items.reduce((s, d) => s + Number(d.vs_uc || 0), 0)],
];

// ตารางรายการยาของหน่วยบริการ (รหัสถูกต้องขึ้นก่อน · รหัสผิดพื้นชมพู) + แถวรวม
export function DrugTable({ items, compact = false }) {
  const valid = items.filter((d) => d.ok).length;
  const totalVs = items.reduce((s, d) => s + Number(d.vs_uc || 0), 0);
  const pad = compact ? 'px-3 py-1.5' : 'px-4 py-2';
  return (
    <table className={`w-full text-sm ${compact ? '' : 'min-w-[40rem]'}`}>
      <thead className={`${compact ? '' : 'sticky top-0 z-10'} bg-emerald-50 text-left text-emerald-900`}>
        <tr>
          <th className={`${pad} font-semibold`}>#</th>
          <th className={`${pad} font-semibold`}>รหัสที่ส่งมา</th>
          <th className={`${pad} font-semibold`}>ชื่อยา</th>
          <th className={`${pad} font-semibold`}>ผลตรวจ</th>
          <th className={`${pad} text-right font-semibold`}>ครั้งที่จ่าย UC</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-gray-50">
        {items.map((d, i) => (
          <tr key={i} className={d.ok ? '' : 'bg-rose-50/40'}>
            <td className={`${pad} text-gray-400`}>{i + 1}</td>
            <td className={`mono whitespace-nowrap ${pad} text-xs text-gray-700`}>{d.code || '(ว่าง)'}</td>
            <td className={`${pad} text-gray-800`}>{d.name || <span className="text-gray-400">-</span>}</td>
            <td className={pad}>
              <span
                className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold ${d.ok ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-700'}`}
              >
                {d.ok ? 'รหัสถูกต้อง' : 'รหัสผิด (ไม่นับ)'}
              </span>
            </td>
            <td className={`${pad} text-right text-gray-700`}>{num(d.vs_uc)}</td>
          </tr>
        ))}
      </tbody>
      <tfoot className={`${compact ? '' : 'sticky bottom-0'} border-t-2 border-emerald-200 bg-emerald-50 font-bold text-emerald-900`}>
        <tr>
          <td className={pad} colSpan={4}>
            รวม {num(items.length)} รายการ (รหัสถูกต้อง {num(valid)} · รหัสผิด {num(items.length - valid)})
          </td>
          <td className={`${pad} text-right`}>{num(totalVs)}</td>
        </tr>
      </tfoot>
    </table>
  );
}

export default function HospDrugsRow({ hospcode, name, children }) {
  const [open, setOpen] = useState(false);
  const { data, error, load } = useHospDrugs(hospcode);
  const items = data?.items || [];
  const valid = items.filter((d) => d.ok).length;

  return (
    <>
      <ClickRow
        title="กดเพื่อดูรายการยาของหน่วยบริการนี้"
        onOpen={() => {
          setOpen(true);
          load();
        }}
      >
        {children}
      </ClickRow>
      {open && (
        <Modal
          label={`รายการยาของ ${name}`}
          title={data?.title || name}
          subtitle={data?.subtitle || `รหัส ${hospcode}`}
          info={
            data && (
              <>
                ปี {data.year} · ยาสมุนไพรที่รหัสถูกต้อง <b>{num(valid)}</b> รายการ จากรหัสที่ส่งมา {num(items.length)} รหัส ·{' '}
                <PassBadge pass={valid >= MIN_DRUGS} />
              </>
            )
          }
          actions={data && <ExcelButton sheets={[{ name: `รายการยา ${data.year}`, rows: drugSheetRows(items) }]} filename={`herb10_hosp_${hospcode}_${data.year}`} />}
          footer={
            <Link href={`/herb10?view=hosp&hosp=${encodeURIComponent(hospcode)}`} className="font-semibold text-emerald-700 hover:underline">
              เปิดหน้าหน่วยบริการนี้ →
            </Link>
          }
          onClose={() => setOpen(false)}
        >
          {data && items.length ? <DrugTable items={items} /> : <Status error={error} loading={!data} empty="ไม่มีรายการยาในปีนี้" />}
        </Modal>
      )}
    </>
  );
}
