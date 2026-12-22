'use client';

import { useMemo, useState } from 'react';
import { kpiDrugsOfHosp } from '@/app/drugcat/actions';
import ExcelButton from './ExcelButton';

// เทียบ Drug Catalogue (ยาสมุนไพรที่ตรวจแล้ว) กับรายงานมูลค่ายาสมุนไพรของหน่วยบริการ ด้วย TTMTID — ตารางเดียว คอลัมน์หมายเหตุบอกผล
//   ตรงกัน          = TMTID ใน DrugCat มีในรหัสยาที่หน่วยบริการจ่าย (รหัส 24 หลัก → TTMTID จากไฟล์รหัส 24 หลัก)
//   มีเฉพาะใน DrugCat = TMTID ไม่พบในรายงาน (รวมแถวที่ไม่มี TMTID)
//   มีเฉพาะในมูลค่ายา = รหัสยาที่จ่ายแต่ TTMTID ไม่อยู่ใน DrugCat (รวมรหัสที่ไม่มี TTMTID / ไม่พบในไฟล์รหัส 24 หลัก)
const TABS = {
  both: { label: 'ตรงกัน', tone: 'emerald' },
  cat: { label: 'มีเฉพาะใน DrugCat', tone: 'sky' },
  kpi: { label: 'มีเฉพาะในมูลค่ายา', tone: 'amber' },
};
const BADGE = {
  emerald: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  sky: 'border-sky-200 bg-sky-50 text-sky-700',
  amber: 'border-amber-200 bg-amber-50 text-amber-800',
};
const TONE = {
  emerald: { on: 'border-emerald-600 bg-emerald-600 text-white', num: 'text-emerald-700', ring: 'ring-emerald-400' },
  sky: { on: 'border-sky-600 bg-sky-600 text-white', num: 'text-sky-700', ring: 'ring-sky-400' },
  amber: { on: 'border-amber-500 bg-amber-500 text-white', num: 'text-amber-700', ring: 'ring-amber-400' },
};
const PAGE = 300;

const n = (v) => Number(v || 0).toLocaleString('th-TH', { maximumFractionDigits: 2 });
const TH = 'px-3 py-2.5 font-semibold';
const TD = 'px-3 py-2.5';

function Code24List({ codes }) {
  if (!codes.length) return <span className="text-gray-300">-</span>;
  return codes.map((c) => (
    <div key={c} className="mono whitespace-nowrap text-xs text-gray-700">
      {c}
    </div>
  ));
}

export default function DrugcatKpiCompare({ rows }) {
  const [hosp, setHosp] = useState('');
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [tab, setTab] = useState('all');
  const [limit, setLimit] = useState(PAGE);

  async function onSubmit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setData(null);
    setLimit(PAGE);
    try {
      const res = await kpiDrugsOfHosp(hosp);
      if (res.error) setError(res.error);
      else setData(res);
    } catch (err) {
      setError(err.message || String(err));
    } finally {
      setBusy(false);
    }
  }

  // รวมเป็นตารางเดียว: 1 แถว = 1 รายการใน DrugCat หรือ 1 รหัสยาในรายงานที่ไม่ตรงกับ DrugCat
  const cmp = useMemo(() => {
    if (!data) return null;
    // TTMTID → รหัสยาในรายงานที่ใช้ TTMTID นี้
    const byTmt = new Map();
    for (const d of data.items) for (const t of d.ttmtids) byTmt.set(t, [...(byTmt.get(t) || []), d]);
    const catTmts = new Set(rows.map((r) => r.TMTID).filter(Boolean));
    const list = rows.map((r) => {
      const hits = (r.TMTID && byTmt.get(r.TMTID)) || null;
      return {
        key: `c${r.HOSPDRUGCODE}`,
        status: hits ? 'both' : 'cat',
        hospcode: r.HOSPDRUGCODE,
        tmtid: r.TMTID,
        catName: r.GENERICNAME,
        catReport: r.REPORT,
        // ตรงกัน = รหัส 24 หลักในรายงาน · มีเฉพาะใน DrugCat = รหัส 24 หลักในระบบที่ใช้ TTMTID นี้
        codes: hits ? hits.map((d) => d.code24) : r.CODE24 ? r.CODE24.split(', ') : [],
        kpiName: hits ? [...new Set(hits.map((d) => d.drug_name).filter(Boolean))].join(' / ') : '',
        vs_uc: hits ? hits.reduce((t, d) => t + d.vs_uc, 0) : null,
        kpi_value: hits ? hits.reduce((t, d) => t + d.kpi_value, 0) : null,
        reason: hits ? '' : r.TMTID ? 'TMTID ไม่พบในรายงาน' : 'ไม่มี TMTID',
      };
    });
    data.items.forEach((d, i) => {
      if (d.ttmtids.some((t) => catTmts.has(t))) return;
      list.push({
        key: `k${d.code24 || i}`,
        status: 'kpi',
        hospcode: '',
        tmtid: d.ttmtids.join(', '),
        catName: '',
        catReport: '',
        codes: [d.code24 || d.didstd].filter(Boolean),
        kpiName: d.drug_name,
        vs_uc: d.vs_uc,
        kpi_value: d.kpi_value,
        reason: kpiNote(d),
      });
    });
    // เรียง: ตรงกัน → มีเฉพาะใน DrugCat → มีเฉพาะในมูลค่ายา (ในกลุ่มคงลำดับเดิม)
    const order = Object.keys(TABS);
    list.sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status));
    const count = Object.fromEntries(Object.keys(TABS).map((k) => [k, list.filter((r) => r.status === k).length]));
    return { list, count };
  }, [data, rows]);

  const list = cmp ? cmp.list.filter((r) => tab === 'all' || r.status === tab) : [];
  const sum = (f) => list.reduce((t, r) => t + Number(r[f] || 0), 0);
  const choose = (k) => {
    setTab(k);
    setLimit(PAGE);
  };

  const sheets = cmp && [
    {
      name: 'เทียบ DrugCat กับมูลค่ายา',
      rows: [
        ['#', 'HOSPDRUGCODE', 'TMTID', 'ชื่อยา (DrugCat)', 'ผลตรวจ DrugCat', 'รหัส 24 หลัก', 'ชื่อยาในรายงาน', 'ครั้ง UC', 'มูลค่ายา (บาท)', 'หมายเหตุ', 'รายละเอียด'],
        ...list.map((r, i) => [
          i + 1, r.hospcode, r.tmtid, r.catName, r.catReport, r.codes.join(', '), r.kpiName, r.vs_uc, r.kpi_value, TABS[r.status].label, r.reason,
        ]),
        ['รวม', `${list.length} รายการ`, '', '', '', '', '', sum('vs_uc'), sum('kpi_value'), '', ''],
      ],
    },
  ];

  return (
    <section className="mt-10">
      <h2 className="text-xl font-bold text-gray-800">เทียบกับรายงานมูลค่ายาสมุนไพร</h2>
      <p className="mt-1 text-sm text-gray-500">
        กรอกรหัสหน่วยบริการ 5 หลัก เพื่อเทียบ TMTID ใน DrugCat กับรหัสยาที่หน่วยบริการจ่ายจริงในรายงานมูลค่ายาสมุนไพร (ปีล่าสุดที่เลือกในเมนูมูลค่ายาสมุนไพร)
        — รหัส 24 หลักในรายงานแปลงเป็น TTMTID ด้วยไฟล์รหัส 24 หลัก
      </p>
      <form onSubmit={onSubmit} className="mt-3 flex flex-wrap items-center gap-2">
        <input
          value={hosp}
          onChange={(e) => setHosp(e.target.value.replace(/\D/g, '').slice(0, 5))}
          inputMode="numeric"
          placeholder="รหัสหน่วยบริการ เช่น 11442"
          aria-label="รหัสหน่วยบริการ"
          className="w-56 rounded-xl border border-gray-200 px-3 py-2 text-sm focus:border-emerald-400 focus:outline-none"
        />
        <button type="submit" disabled={busy || hosp.length !== 5} className="btn-primary px-5 py-2 text-sm disabled:cursor-not-allowed disabled:opacity-50">
          {busy ? 'กำลังเทียบ…' : 'เปรียบเทียบ'}
        </button>
        {error && <span className="text-sm text-rose-600">{error}</span>}
      </form>

      {cmp && (
        <>
          <p className="mb-3 mt-4 text-sm text-gray-500">
            <span className="font-semibold text-gray-700">
              {data.hosp.hospcode} {data.hosp.name}
            </span>
            {data.hosp.district && ` · อ.${data.hosp.district}`}
            {data.hosp.province && ` จ.${data.hosp.province}`} · รายงานมูลค่ายาสมุนไพร ปี {data.year}
            {data.asOf && ` (ข้อมูลถึง ${data.asOf})`} · จ่ายยาสมุนไพร {n(data.items.length)} รหัส · DrugCat {n(rows.length)} รายการ
          </p>
          <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
            {Object.entries(TABS).map(([k, t]) => (
              <button
                key={k}
                type="button"
                onClick={() => choose(tab === k ? 'all' : k)}
                className={`card p-4 text-center transition ${tab === k ? `ring-2 ${TONE[t.tone].ring}` : 'hover:bg-gray-50'}`}
              >
                <div className="text-sm text-gray-500">{t.label}</div>
                <div className={`text-2xl font-bold ${TONE[t.tone].num}`}>{n(cmp.count[k])}</div>
                <div className="text-xs text-gray-400">{k === 'kpi' ? 'รหัสยาในรายงาน' : 'รายการใน DrugCat'}</div>
              </button>
            ))}
          </div>

          <div className="mb-3 flex flex-wrap items-center gap-1.5">
            <span className="text-sm text-gray-500">หมายเหตุ:</span>
            <button
              type="button"
              onClick={() => choose('all')}
              className={`rounded-full border px-3 py-1 text-sm transition-colors ${tab === 'all' ? 'border-gray-500 bg-gray-600 text-white' : 'border-gray-200 bg-white text-gray-700 hover:bg-gray-50'}`}
            >
              ทั้งหมด ({n(cmp.list.length)})
            </button>
            {Object.entries(TABS).map(([k, t]) => (
              <button
                key={k}
                type="button"
                onClick={() => choose(k)}
                className={`rounded-full border px-3 py-1 text-sm transition-colors ${tab === k ? TONE[t.tone].on : 'border-gray-200 bg-white text-gray-700 hover:bg-gray-50'}`}
              >
                {t.label} ({n(cmp.count[k])})
              </button>
            ))}
            <span className="ml-auto">
              <ExcelButton sheets={sheets} filename={`drugcat_vs_kpi_${data.hosp.hospcode}`} />
            </span>
          </div>

          <div className="card max-h-[40rem] overflow-auto">
            <table className="w-full min-w-[68rem] text-sm">
              <thead className="sticky top-0 z-10 bg-gradient-to-r from-emerald-600 to-teal-600 text-left text-white">
                <tr>
                  <th className={`w-10 text-center ${TH}`}>#</th>
                  <th className={`w-36 whitespace-nowrap ${TH}`}>รหัสยา รพ. / TMTID</th>
                  <th className={`min-w-[12rem] ${TH}`}>ชื่อยา (DrugCat)</th>
                  <th className={`w-52 ${TH}`}>รหัส 24 หลัก</th>
                  <th className={`min-w-[12rem] ${TH}`}>ชื่อยาในรายงาน</th>
                  <th className={`w-24 text-right ${TH}`}>ครั้ง UC</th>
                  <th className={`w-32 whitespace-nowrap text-right ${TH}`}>มูลค่ายา (บาท)</th>
                  <th className={`w-48 ${TH}`}>หมายเหตุ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {list.slice(0, limit).map((r, i) => (
                  <tr key={r.key} className={`align-top hover:bg-emerald-50/50 ${r.status === 'kpi' ? 'bg-amber-50/30' : r.status === 'cat' ? 'bg-sky-50/30' : ''}`}>
                    <td className={`${TD} text-center text-gray-400`}>{i + 1}</td>
                    <td className={TD}>
                      {r.hospcode ? <div className="mono font-semibold text-emerald-700">{r.hospcode}</div> : <div className="text-xs text-gray-400">ไม่มีใน DrugCat</div>}
                      <div className="mono text-xs text-gray-500">{r.tmtid || (r.status === 'kpi' ? '' : <span className="text-rose-500">ไม่มี TMTID</span>)}</div>
                    </td>
                    <td className={`${TD} text-gray-800`}>{r.catName || <span className="text-gray-300">-</span>}</td>
                    <td className={TD}>
                      <Code24List codes={r.codes} />
                    </td>
                    <td className={`${TD} text-gray-700`}>{r.kpiName || <span className="text-gray-300">-</span>}</td>
                    <td className={`${TD} text-right tabular-nums`}>{r.vs_uc == null ? <span className="text-gray-300">-</span> : n(r.vs_uc)}</td>
                    <td className={`${TD} text-right tabular-nums`}>{r.kpi_value == null ? <span className="text-gray-300">-</span> : n(r.kpi_value)}</td>
                    <td className={TD}>
                      <span className={`inline-block whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-semibold ${BADGE[TABS[r.status].tone]}`}>
                        {TABS[r.status].label}
                      </span>
                      {r.reason && <div className="mt-1 text-xs text-gray-500">{r.reason}</div>}
                    </td>
                  </tr>
                ))}
                {!list.length && (
                  <tr>
                    <td colSpan={8} className="px-3 py-8 text-center text-gray-500">
                      ไม่มีรายการ
                    </td>
                  </tr>
                )}
              </tbody>
              <tfoot className="sticky bottom-0 border-t-2 border-emerald-200 bg-emerald-50 font-semibold text-emerald-900">
                <tr>
                  <td colSpan={5} className={TD}>
                    รวม {n(list.length)} รายการ
                  </td>
                  <td className={`${TD} text-right tabular-nums`}>{n(sum('vs_uc'))}</td>
                  <td className={`${TD} text-right tabular-nums`}>{n(sum('kpi_value'))}</td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
          {list.length > limit && (
            <div className="mt-4 text-center">
              <button type="button" onClick={() => setLimit((l) => l + PAGE)} className="rounded-xl border border-emerald-200 bg-white px-4 py-2 text-sm font-semibold text-emerald-700 hover:bg-emerald-50">
                แสดงเพิ่ม (แสดงอยู่ {n(limit)} จาก {n(list.length)} รายการ — ดาวน์โหลด Excel ได้ครบทุกรายการ)
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}

// เหตุผลที่รหัสในรายงานจับคู่กับ DrugCat ไม่ได้
function kpiNote(d) {
  if (!d.in24) return 'ไม่พบในไฟล์รหัส 24 หลัก';
  if (!d.ttmtids.length) return 'รหัส 24 หลักยังไม่มี TTMTID';
  return 'TTMTID ไม่อยู่ใน DrugCat';
}
