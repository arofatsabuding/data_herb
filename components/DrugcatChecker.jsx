'use client';

import { useMemo, useState } from 'react';
import { lookupDrugcat } from '@/app/drugcat/actions';
import DrugcatKpiCompare from './DrugcatKpiCompare';
import ExcelButton from './ExcelButton';

// ตรวจ Drug Catalogue ของหน่วยบริการ: อ่าน Excel ในเบราว์เซอร์ → เฉพาะ PRODUCTCAT = 3 (ยาสมุนไพร)
// → HOSPDRUGCODE เดียวกันเก็บแถวที่ DATEEFFECTIVE ล่าสุด (ไม่นับวันที่ในอนาคต) → ส่ง TMTID ไปหา Drug Group / ED ใน TTMT Master
// + อัตราเบิกต่อ course ของ Drug Group (บาท หรือ point) + รหัส 24 หลักในระบบที่ใช้ TTMTID เดียวกัน
const COLUMNS = [
  { key: 'HOSPDRUGCODE', label: 'HOSPDRUGCODE' },
  { key: 'CODE24', label: 'รหัส 24 หลัก (ระบบ)' },
  { key: 'TMTID', label: 'TMTID' },
  { key: 'GENERICNAME', label: 'GENERICNAME' },
  { key: 'TRADENAME', label: 'TRADENAME' },
  { key: 'DOSAGEFORM', label: 'DOSAGEFORM' },
  { key: 'MANUFACTURER', label: 'MANUFACTURER' },
  { key: 'DATEEFFECTIVE', label: 'DATEEFFECTIVE' },
  { key: 'DRUG_GROUP', label: 'Drug Group' },
  { key: 'RATE', label: 'เบิกได้ / course' },
  { key: 'UNIT', label: 'หน่วยเบิก' },
  { key: 'ED', label: 'ED / NED' },
  { key: 'REPORT', label: 'ผลตรวจ' },
  { key: 'NOTE', label: 'หมายเหตุ' },
];

const OK = 'ถูกต้อง';
const FAIL = 'ไม่ถูกต้อง';
const NOTE = {
  noTmt: 'ไม่มี TMTID',
  notFound: 'TMTID ไม่พบใน TTMT Master',
  noGroup: 'ไม่มี Drug Group',
};
const UNITS = ['บาท', 'point'];
const PAGE = 300;
const BATCH = 2000;

const text = (v) => String(v ?? '').trim();
const validTmt = (t) => t !== '' && t.toLowerCase() !== 'nan' && t !== '0';
const pad = (n) => String(n).padStart(2, '0');

// DATEEFFECTIVE: วันที่ของ Excel (ตัวเลข), dd/mm/yyyy (พ.ศ. หรือ ค.ศ.), yyyymmdd หรือ yyyy-mm-dd → { time, label }
// label แสดงแบบเดียวกันทุกแถว: dd/mm/yyyy (พ.ศ.) · อ่านไม่ออก = ข้อความเดิม
function parseDate(v, XLSX) {
  const thai = (y, m, d) => ({ time: new Date(y, m - 1, d).getTime(), label: `${pad(d)}/${pad(m)}/${y + 543}` });
  if (v instanceof Date) return thai(v.getFullYear(), v.getMonth() + 1, v.getDate());
  if (typeof v === 'number') {
    const d = XLSX.SSF.parse_date_code(v);
    if (d) return thai(d.y, d.m, d.d);
  }
  const s = text(v);
  let y, m, d;
  let p = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/);
  if (p) [, d, m, y] = p.map(Number);
  else if ((p = s.match(/^(\d{4})-?(\d{2})-?(\d{2})/))) [, y, m, d] = p.map(Number);
  if (!y) return { time: 0, label: s };
  if (y > 2400) y -= 543;
  return thai(y, m, d);
}

function Pill({ active, onClick, tone, children }) {
  const on = {
    gray: 'border-gray-500 bg-gray-600 text-white',
    emerald: 'border-emerald-600 bg-emerald-600 text-white',
    rose: 'border-rose-600 bg-rose-600 text-white',
    sky: 'border-sky-600 bg-sky-600 text-white',
    amber: 'border-amber-500 bg-amber-500 text-white',
    violet: 'border-violet-600 bg-violet-600 text-white',
  }[tone];
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-full border px-3 py-1 text-sm transition-colors ${active ? on : 'border-gray-200 bg-white text-gray-700 hover:bg-gray-50'}`}
    >
      {children}
    </button>
  );
}

function Badge({ value }) {
  const cls =
    value === OK || value === 'ED'
      ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
      : value === FAIL || value === 'NED'
        ? 'border-rose-200 bg-rose-50 text-rose-700'
        : null;
  if (!cls) return <span className="text-gray-400">-</span>;
  return <span className={`inline-block whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-semibold ${cls}`}>{value}</span>;
}

export default function DrugcatChecker() {
  const [rows, setRows] = useState([]);
  const [info, setInfo] = useState(null);
  const [busy, setBusy] = useState('');
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  const [report, setReport] = useState('all');
  const [ed, setEd] = useState('all');
  const [unit, setUnit] = useState('all');
  const [q, setQ] = useState('');
  const [limit, setLimit] = useState(PAGE);

  async function onFile(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setRows([]);
    setInfo(null);
    setError('');
    setProgress(0);
    setLimit(PAGE);
    setBusy('กำลังอ่านไฟล์ Excel…');
    try {
      const XLSX = await import('xlsx');
      const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
      const sheet = wb.Sheets[wb.SheetNames[0]];
      // ชื่อคอลัมน์ไม่สนตัวพิมพ์เล็ก/ใหญ่และช่องว่าง
      const raw = XLSX.utils.sheet_to_json(sheet, { defval: '' }).map((r) =>
        Object.fromEntries(Object.entries(r).map(([k, v]) => [k.trim().toUpperCase().replace(/\s+/g, '_'), v]))
      );
      if (!raw.length || !('PRODUCTCAT' in raw[0]) || !('HOSPDRUGCODE' in raw[0]))
        throw new Error('ไม่พบคอลัมน์ PRODUCTCAT / HOSPDRUGCODE — กรุณาใช้ไฟล์ Drug Catalogue ของหน่วยบริการ');
      const herbal = raw.filter((r) => text(r.PRODUCTCAT) === '3');
      if (!herbal.length) throw new Error(`ไม่พบรายการ PRODUCTCAT = 3 (ทั้งไฟล์ ${raw.length.toLocaleString('th-TH')} แถว)`);

      setBusy(`พบยาสมุนไพร ${herbal.length.toLocaleString('th-TH')} แถว — กำลังเลือก DATEEFFECTIVE ล่าสุดของแต่ละ HOSPDRUGCODE…`);
      const today = new Date();
      today.setHours(23, 59, 59, 999);
      const latest = new Map();
      let future = 0;
      for (const r of herbal) {
        const date = parseDate(r.DATEEFFECTIVE, XLSX);
        if (date.time > today.getTime()) {
          future++;
          continue;
        }
        const code = text(r.HOSPDRUGCODE);
        const cur = latest.get(code);
        if (!cur || date.time >= cur.date.time) latest.set(code, { r, date });
      }
      const picked = [...latest.values()];
      const tmts = [...new Set(picked.map(({ r }) => text(r.TMTID)).filter(validTmt))];

      const found = {};
      for (let i = 0; i < tmts.length; i += BATCH) {
        setBusy(`กำลังหา Drug Group / ED / รหัส 24 หลัก (${Math.min(i + BATCH, tmts.length).toLocaleString('th-TH')} / ${tmts.length.toLocaleString('th-TH')} TMTID)…`);
        setProgress(Math.round((i / tmts.length) * 100));
        const res = await lookupDrugcat(tmts.slice(i, i + BATCH));
        if (res.error) throw new Error(res.error);
        Object.assign(found, res.result);
      }
      setProgress(100);

      const out = picked.map(({ r, date }) => {
        const tmt = text(r.TMTID);
        const valid = validTmt(tmt);
        const m = valid ? found[tmt] : null;
        const group = m?.drug_group || '';
        return {
          HOSPDRUGCODE: text(r.HOSPDRUGCODE),
          CODE24: (m?.code24 || []).join(', '),
          TMTID: valid ? tmt : '',
          GENERICNAME: text(r.GENERICNAME),
          TRADENAME: text(r.TRADENAME),
          DOSAGEFORM: text(r.DOSAGEFORM),
          MANUFACTURER: text(r.MANUFACTURER),
          DATEEFFECTIVE: date.label,
          DRUG_GROUP: group,
          ED: m?.ed || '',
          RATE: group && m?.rate != null ? m.rate : null,
          UNIT: group ? m?.unit || '' : '',
          REPORT: group ? OK : FAIL,
          NOTE: group ? '' : !valid ? NOTE.noTmt : !m?.found ? NOTE.notFound : NOTE.noGroup,
        };
      });
      out.sort((a, b) => (a.REPORT === b.REPORT ? a.HOSPDRUGCODE.localeCompare(b.HOSPDRUGCODE) : a.REPORT === OK ? -1 : 1));
      setRows(out);
      setInfo({ name: file.name, all: raw.length, herbal: herbal.length, future });
    } catch (err) {
      setError(err.message || String(err));
    } finally {
      setBusy('');
    }
  }

  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return rows.filter(
      (r) =>
        (report === 'all' || (report === 'ok' ? r.REPORT === OK : r.REPORT === FAIL)) &&
        (ed === 'all' || (ed === 'none' ? r.ED === '' : r.ED === ed)) &&
        (unit === 'all' || (unit === 'none' ? r.UNIT === '' : r.UNIT === unit)) &&
        (!s || Object.values(r).some((v) => String(v ?? '').toLowerCase().includes(s)))
    );
  }, [rows, report, ed, unit, q]);

  const stats = useMemo(() => {
    const count = (f) => rows.filter(f).length;
    return {
      total: rows.length,
      ok: count((r) => r.REPORT === OK),
      fail: count((r) => r.REPORT === FAIL),
      ed: count((r) => r.ED === 'ED'),
      ned: count((r) => r.ED === 'NED'),
      noTmt: count((r) => r.NOTE === NOTE.noTmt),
      notFound: count((r) => r.NOTE === NOTE.notFound),
      noGroup: count((r) => r.NOTE === NOTE.noGroup),
      baht: count((r) => r.UNIT === 'บาท'),
      point: count((r) => r.UNIT === 'point'),
      noRate: count((r) => r.REPORT === OK && r.UNIT === ''),
    };
  }, [rows]);

  const n = (v) => v.toLocaleString('th-TH');
  const pct = (v) => (stats.total ? `${((v / stats.total) * 100).toLocaleString('th-TH', { maximumFractionDigits: 1 })}%` : '-');
  const sheets = [
    { name: 'DrugCat ยาสมุนไพร', rows: [['#', ...COLUMNS.map((c) => c.label)], ...shown.map((r, i) => [i + 1, ...COLUMNS.map((c) => r[c.key])])] },
    {
      name: 'สรุป',
      rows: [
        ['รายการ', 'จำนวน', 'ร้อยละ'],
        ['ถูกต้อง (มี Drug Group)', stats.ok, pct(stats.ok)],
        [`ไม่ถูกต้อง: ${NOTE.noTmt}`, stats.noTmt, pct(stats.noTmt)],
        [`ไม่ถูกต้อง: ${NOTE.notFound}`, stats.notFound, pct(stats.notFound)],
        [`ไม่ถูกต้อง: ${NOTE.noGroup}`, stats.noGroup, pct(stats.noGroup)],
        ['รวม', stats.total, stats.total ? '100%' : '-'],
        [],
        ['หน่วยเบิก', 'จำนวน', 'ร้อยละ'],
        ['เบิกเป็นบาท', stats.baht, pct(stats.baht)],
        ['เบิกเป็น point', stats.point, pct(stats.point)],
        ['มี Drug Group แต่ไม่มีอัตราเบิก', stats.noRate, pct(stats.noRate)],
        ['ไม่มี Drug Group', stats.fail, pct(stats.fail)],
      ],
    },
  ];

  return (
    <div className="mx-auto max-w-7xl px-4 py-8">
      <div className="card mb-6 p-5">
        <label htmlFor="drugcat-file" className="mb-2 block font-semibold text-emerald-800">
          เลือกไฟล์ Drug Catalogue (.xlsx / .xls)
        </label>
        <input
          id="drugcat-file"
          type="file"
          accept=".xlsx,.xls"
          onChange={onFile}
          disabled={Boolean(busy)}
          className="block w-full text-sm text-gray-700 file:mr-4 file:rounded-xl file:border-0 file:bg-gradient-to-r file:from-emerald-500 file:to-teal-600 file:px-4 file:py-2 file:font-semibold file:text-white hover:file:opacity-90"
        />
        <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-gray-500">
          <li>ใช้เฉพาะแถว PRODUCTCAT = 3 (ยาสมุนไพร) · HOSPDRUGCODE ซ้ำ เลือกแถวที่ DATEEFFECTIVE ล่าสุด (ไม่นับวันที่ในอนาคต)</li>
          <li>ผลตรวจ &quot;ถูกต้อง&quot; = TMTID มี Drug Group ใน TTMT Master (เบิกได้ตามอัตราของกลุ่ม)</li>
          <li>รหัส 24 หลัก (ระบบ) = รหัสยาแผนไทยในไฟล์รหัส 24 หลักที่ใช้ TTMTID เดียวกัน (1 TTMTID อาจมีหลายรหัส)</li>
          <li>ไฟล์อ่านในเบราว์เซอร์ของท่าน ไม่ถูกอัปโหลดหรือบันทึกในระบบ — ส่งไปตรวจเฉพาะเลข TMTID (และรหัสหน่วยบริการเมื่อเทียบกับรายงานมูลค่ายา)</li>
        </ul>
        {busy && (
          <div className="mt-4 rounded-xl bg-emerald-50 p-4 text-sm text-emerald-800" role="status">
            <div className="mb-2 flex items-center gap-2">
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-emerald-600 border-t-transparent" />
              {busy}
            </div>
            {progress > 0 && (
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-emerald-100">
                <div className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-600 transition-all" style={{ width: `${progress}%` }} />
              </div>
            )}
          </div>
        )}
        {error && <div className="mt-4 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>}
      </div>

      {rows.length > 0 && (
        <>
          <p className="mb-3 text-sm text-gray-500">
            ไฟล์ <span className="font-semibold text-gray-700">{info.name}</span> · ทั้งหมด {n(info.all)} แถว · ยาสมุนไพร {n(info.herbal)} แถว
            {info.future > 0 && ` · ข้าม DATEEFFECTIVE ในอนาคต ${n(info.future)} แถว`} · เหลือ {n(stats.total)} HOSPDRUGCODE
          </p>
          <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-5">
            {[
              { label: 'รายการทั้งหมด', value: stats.total, cls: 'text-gray-800' },
              { label: 'ถูกต้อง', value: stats.ok, cls: 'text-emerald-700', pct: true },
              { label: 'ไม่ถูกต้อง', value: stats.fail, cls: 'text-rose-700', pct: true },
              { label: 'ED', value: stats.ed, cls: 'text-emerald-700', pct: true },
              { label: 'NED', value: stats.ned, cls: 'text-rose-700', pct: true },
            ].map((s) => (
              <div key={s.label} className="card p-4 text-center">
                <div className="text-sm text-gray-500">{s.label}</div>
                <div className={`text-2xl font-bold ${s.cls}`}>{n(s.value)}</div>
                {s.pct && <div className="text-xs text-gray-400">{pct(s.value)}</div>}
              </div>
            ))}
          </div>
          <p className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            อัตราเบิกต่อ course ตาม Drug Group: เบิกเป็นบาท {n(stats.baht)} รายการ · เบิกเป็น point {n(stats.point)} รายการ
            {stats.noRate > 0 && ` · มี Drug Group แต่ไม่มีอัตราเบิก ${n(stats.noRate)} รายการ`}
          </p>
          {stats.fail > 0 && (
            <p className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
              ไม่ถูกต้อง {n(stats.fail)} รายการ: {NOTE.noTmt} {n(stats.noTmt)} · {NOTE.notFound} {n(stats.notFound)} · {NOTE.noGroup} {n(stats.noGroup)}
            </p>
          )}

          <div className="mb-3 flex flex-wrap items-center gap-x-5 gap-y-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-sm text-gray-500">ผลตรวจ:</span>
              <Pill active={report === 'all'} onClick={() => setReport('all')} tone="gray">ทั้งหมด</Pill>
              <Pill active={report === 'ok'} onClick={() => setReport('ok')} tone="emerald">{OK}</Pill>
              <Pill active={report === 'fail'} onClick={() => setReport('fail')} tone="rose">{FAIL}</Pill>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-sm text-gray-500">ED:</span>
              <Pill active={ed === 'all'} onClick={() => setEd('all')} tone="gray">ทั้งหมด</Pill>
              <Pill active={ed === 'ED'} onClick={() => setEd('ED')} tone="emerald">ED</Pill>
              <Pill active={ed === 'NED'} onClick={() => setEd('NED')} tone="rose">NED</Pill>
              <Pill active={ed === 'none'} onClick={() => setEd('none')} tone="sky">ไม่มีข้อมูล</Pill>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-sm text-gray-500">หน่วยเบิก:</span>
              <Pill active={unit === 'all'} onClick={() => setUnit('all')} tone="gray">ทั้งหมด</Pill>
              {UNITS.map((u) => (
                <Pill key={u} active={unit === u} onClick={() => setUnit(u)} tone={u === 'point' ? 'violet' : 'amber'}>
                  {u}
                </Pill>
              ))}
              <Pill active={unit === 'none'} onClick={() => setUnit('none')} tone="sky">ไม่มีอัตราเบิก</Pill>
            </div>
            <input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="ค้นหา รหัส / ชื่อยา / ผู้ผลิต…"
              className="min-w-[12rem] flex-1 rounded-xl border border-gray-200 px-3 py-1.5 text-sm focus:border-emerald-400 focus:outline-none"
            />
            <ExcelButton sheets={sheets} filename="drugcat_herbal" />
          </div>

          <div className="card max-h-[44rem] overflow-auto">
            <table className="w-full min-w-[74rem] text-sm">
              <thead className="sticky top-0 z-10 bg-gradient-to-r from-emerald-600 to-teal-600 text-left text-white">
                <tr>
                  <th className="w-10 px-3 py-2.5 text-center font-semibold">#</th>
                  <th className="w-36 whitespace-nowrap px-3 py-2.5 font-semibold">รหัสยา รพ. / TMTID</th>
                  <th className="w-52 px-3 py-2.5 font-semibold">รหัส 24 หลัก (ระบบ)</th>
                  <th className="min-w-[16rem] px-3 py-2.5 font-semibold">ชื่อยา</th>
                  <th className="min-w-[11rem] px-3 py-2.5 font-semibold">ผู้ผลิต</th>
                  <th className="w-28 whitespace-nowrap px-3 py-2.5 font-semibold">วันที่มีผล</th>
                  <th className="w-28 px-3 py-2.5 font-semibold">Drug Group</th>
                  <th className="w-32 whitespace-nowrap px-3 py-2.5 text-right font-semibold">เบิกได้ / course</th>
                  <th className="w-20 px-3 py-2.5 text-center font-semibold">ED</th>
                  <th className="w-44 px-3 py-2.5 font-semibold">ผลตรวจ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {shown.slice(0, limit).map((r, i) => (
                  <tr key={r.HOSPDRUGCODE} className={`align-top hover:bg-emerald-50/50 ${r.REPORT === FAIL ? 'bg-rose-50/30' : ''}`}>
                    <td className="px-3 py-2.5 text-center text-gray-400">{i + 1}</td>
                    <td className="px-3 py-2.5">
                      <div className="mono font-semibold text-emerald-700">{r.HOSPDRUGCODE}</div>
                      <div className="text-xs text-gray-500">{r.TMTID ? <span className="mono">{r.TMTID}</span> : <span className="text-rose-500">ไม่มี TMTID</span>}</div>
                    </td>
                    <td className="px-3 py-2.5">
                      {r.CODE24 ? (
                        r.CODE24.split(', ').map((c) => (
                          <div key={c} className="mono whitespace-nowrap text-xs text-gray-700">
                            {c}
                          </div>
                        ))
                      ) : (
                        <span className="text-xs text-gray-400">{r.TMTID ? 'ไม่พบรหัส 24 หลัก' : '-'}</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="font-medium text-gray-800">{r.GENERICNAME || '-'}</div>
                      {(r.TRADENAME || r.DOSAGEFORM) && (
                        <div className="text-xs text-gray-500">
                          {r.TRADENAME}
                          {r.TRADENAME && r.DOSAGEFORM && ' · '}
                          {r.DOSAGEFORM}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-gray-700">{r.MANUFACTURER || <span className="text-gray-300">-</span>}</td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-gray-700">{r.DATEEFFECTIVE || '-'}</td>
                    <td className="mono px-3 py-2.5 font-semibold text-emerald-700">{r.DRUG_GROUP || <span className="font-normal text-gray-300">-</span>}</td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right">
                      {r.RATE == null ? (
                        <span className="text-gray-300">-</span>
                      ) : (
                        <span className={`badge tabular-nums ${r.UNIT === 'point' ? 'bg-violet-100 text-violet-700' : 'bg-amber-100 text-amber-800'}`}>
                          {n(r.RATE)} {r.UNIT}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-center">
                      <Badge value={r.ED} />
                    </td>
                    <td className="px-3 py-2.5">
                      <Badge value={r.REPORT} />
                      {r.NOTE && <div className="mt-1 text-xs text-rose-700">{r.NOTE}</div>}
                    </td>
                  </tr>
                ))}
                {!shown.length && (
                  <tr>
                    <td colSpan={10} className="px-3 py-8 text-center text-gray-500">
                      ไม่พบรายการตามเงื่อนไข
                    </td>
                  </tr>
                )}
              </tbody>
              <tfoot className="sticky bottom-0 border-t-2 border-emerald-200 bg-emerald-50 font-semibold text-emerald-900">
                <tr>
                  <td colSpan={10} className="px-3 py-2.5">
                    รวม {n(shown.length)} รายการ · {OK} {n(shown.filter((r) => r.REPORT === OK).length)} · {FAIL}{' '}
                    {n(shown.filter((r) => r.REPORT === FAIL).length)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
          {shown.length > limit && (
            <div className="mt-4 text-center">
              <button type="button" onClick={() => setLimit((l) => l + PAGE)} className="rounded-xl border border-emerald-200 bg-white px-4 py-2 text-sm font-semibold text-emerald-700 hover:bg-emerald-50">
                แสดงเพิ่ม (แสดงอยู่ {n(limit)} จาก {n(shown.length)} รายการ — ดาวน์โหลด Excel ได้ครบทุกรายการ)
              </button>
            </div>
          )}
          <DrugcatKpiCompare key={info.name + rows.length} rows={rows} />
        </>
      )}

      {!rows.length && !busy && !error && (
        <div className="card px-6 py-16 text-center text-gray-500">
          <p className="text-lg font-semibold text-gray-700">ยังไม่มีข้อมูล</p>
          <p className="mt-1 text-sm">เลือกไฟล์ Drug Catalogue เพื่อเริ่มตรวจ</p>
        </div>
      )}
    </div>
  );
}
