// หน้ารายงานแยกกลุ่มทุกระดับพื้นที่ (ยาสมุนไพร GMP / ความถูกต้องของรหัสยา / ยาสมุนไพรไม่น้อยกว่า 10 รายการ)
// รายงานกำหนดที่ lib/area-report.js (REPORTS) — หน้า app/<path>/page.jsx แค่ส่ง reportKey มา
import { cookies } from 'next/headers';
import Link from 'next/link';
import ExcelButton from '@/components/ExcelButton';
import AreaHospsRow from '@/components/AreaHospsRow';
import HospDrugsRow from '@/components/HospDrugsRow';
import KpiFilter from '@/components/KpiFilter';
import { DEFAULT_HOSPCODE, VIEWS, getAreaOptions, getOfficeTypes, kpiAvailable, parseKpiQuery, setsFromCookies } from '@/lib/kpi';
import { LIST_LIMIT, REPORTS, catOf, getAreaReport, listUnit, reportAvailable } from '@/lib/area-report';

const num = (n) => Number(n || 0).toLocaleString('th-TH', { maximumFractionDigits: 0 });
const share = (part, all) => (Number(all) ? (Number(part || 0) / Number(all)) * 100 : null);
const pct = (v) => (v === null ? '-' : `${v.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`);

// ชื่อไฟล์ Excel ตามพื้นที่ที่เลือก เช่น gmp_province_50_areas
const fileName = (R, q, part) => `${R.key}_${q.view}_${q.hosp || q.district || q.province || q.zone || 'all'}_${part}`;

function hrefOf(R, params) {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v) sp.set(k, v);
  return `${R.path}?${sp}`;
}

// ลิงก์ไปพื้นที่ย่อยในเมนูเดียวกัน (เหมือนหน้า /kpi)
function childHref(R, q, child, key) {
  const type = q.type;
  if (child === 'zone') return key ? hrefOf(R, { view: 'zone', zone: key, type }) : null;
  if (child === 'province') return key ? hrefOf(R, { view: 'province', province: key, type }) : null;
  if (child === 'district') return key ? hrefOf(R, { view: 'district', province: q.province, district: key, type }) : null;
  return hrefOf(R, { view: 'hosp', hosp: key });
}

// ผลต่างของสัดส่วนเป็นจุดร้อยละ — เพิ่ม = เขียว
function PointDelta({ prev, cur }) {
  if (prev === null || cur === null) return <span className="text-gray-400">-</span>;
  const d = cur - prev;
  const up = d > 0.005;
  const down = d < -0.005;
  const color = up ? 'bg-emerald-100 text-emerald-700' : down ? 'bg-rose-100 text-rose-700' : 'bg-gray-100 text-gray-600';
  return (
    <span className={`inline-flex whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold ${color}`}>
      {up ? '▲' : down ? '▼' : '•'} {d > 0 ? '+' : ''}
      {d.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%
    </span>
  );
}

// แถบสัดส่วนทุกกลุ่มในแถวเดียว
function StackBar({ R, t }) {
  return (
    <div className="flex h-2 w-full overflow-hidden rounded-full bg-gray-100">
      {R.cats.map((c) => {
        const w = share(t?.[c.key], t?.rows) || 0;
        return w > 0 ? <div key={c.key} className={c.bar} style={{ width: `${w}%` }} title={`${c.label} ${pct(w)}`} /> : null;
      })}
    </div>
  );
}

function Badge({ R, cat }) {
  const c = catOf(R, cat);
  return <span className={`inline-flex whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold ${c.badge}`}>{c.label}</span>;
}

function Legend({ R }) {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-600">
      {R.cats.map((c) => (
        <span key={c.key} className="inline-flex items-center gap-1.5" title={c.desc}>
          <span className={`h-2.5 w-2.5 rounded-sm ${c.bar}`} /> {c.label}
        </span>
      ))}
    </div>
  );
}

function Notice({ children }) {
  return <div className="mx-auto max-w-xl px-4 py-24 text-center text-gray-600">{children}</div>;
}

// extra = ส่วนเพิ่มเฉพาะเมนู ({ q, sets, years }) → JSX แสดงต่อจากตารางแยกพื้นที่ (เช่น /accuracy: อัตรารหัสยาที่ผิดพลาด)
export default async function AreaReportPage({ reportKey, searchParams, extra }) {
  const R = REPORTS[reportKey];
  if (!kpiAvailable()) return <Notice>ยังไม่มีข้อมูลมูลค่ายาสมุนไพร — รัน npm run import:kpi</Notice>;
  if (!reportAvailable(R)) return <Notice>{R.unavailable}</Notice>;
  const sp = await searchParams;
  // ปี/ไฟล์ข้อมูลเดียวกับที่ผู้ใช้เลือกไว้ในเมนูมูลค่ายาสมุนไพร (cookie)
  const sets = setsFromCookies(await cookies());
  if (!sets.length) return <Notice>ยังไม่มีข้อมูลมูลค่ายาสมุนไพร</Notice>;
  const years = sets.map((s) => s.year);
  const curYear = years[years.length - 1];
  const prevYear = years.length > 1 ? years[years.length - 2] : null;

  const { q, missing } = parseKpiQuery(sp);
  const report = missing ? null : getAreaReport(R, q, sets);
  const T = (y) => report?.totals[y] || {};
  const cur = T(curYear);
  const prev = T(prevYear);
  const goodShare = (t) => share(t[R.good], t.rows);
  const query = new URLSearchParams(Object.entries(q).filter(([, v]) => v)).toString();

  return (
    <>
      <section className="relative overflow-hidden border-b border-emerald-100 bg-gradient-to-br from-emerald-50 via-white to-teal-50">
        <div className="absolute -right-32 -top-32 h-96 w-96 rounded-full bg-emerald-200/50 blur-3xl" />
        <div className="relative mx-auto max-w-7xl px-4 py-10 md:py-14">
          <span className="badge mb-4 border border-emerald-200 bg-emerald-100 px-4 py-1 text-sm text-emerald-700">
            {R.menu} · {VIEWS[q.view].label}
            {prevYear ? ` · เทียบปีงบประมาณ ${years.join(' · ')}` : ` · ปีงบประมาณ ${curYear}`}
          </span>
          <h1 className="mb-1 text-3xl font-bold text-gray-800 md:text-4xl">{R.title}</h1>
          {report && (
            <p className="mb-6 text-lg text-gray-600">
              <span className="font-semibold text-emerald-700">{report.area.title}</span>
              {report.area.subtitle && <span className="text-gray-500"> · {report.area.subtitle}</span>}
            </p>
          )}
          {report && (
            <div className="flex flex-col gap-4 md:flex-row md:items-center md:gap-8">
              {prevYear && (
                <>
                  <div>
                    <div className="text-sm text-gray-500">
                      {R.shareLabel} ปี {prevYear}
                    </div>
                    <div className="text-2xl font-bold text-gray-700 md:text-3xl">{pct(goodShare(prev))}</div>
                  </div>
                  <div className="hidden text-3xl text-gray-300 md:block">→</div>
                </>
              )}
              <div>
                <div className="text-sm text-gray-500">
                  {R.shareLabel} ปี {curYear}
                </div>
                <div className="bg-gradient-to-r from-emerald-600 to-teal-500 bg-clip-text text-4xl font-bold text-transparent md:text-5xl">
                  {pct(goodShare(cur))}
                </div>
                <div className="mt-1 text-sm text-gray-500">
                  {q.view === 'hosp' && R.hospNote ? R.hospNote(report.lists) : `${num(cur[R.good])} จาก ${num(cur.rows)} ${R.unit}`}
                </div>
              </div>
              {prevYear && (
                <div>
                  <PointDelta prev={goodShare(prev)} cur={goodShare(cur)} />
                  <div className="mt-1 text-sm text-gray-500">เทียบปี {prevYear} (จุดร้อยละ)</div>
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      <div className="mx-auto max-w-7xl px-4 py-8">
        <p className="mb-4 text-sm text-gray-500">
          {R.note} · ปีและไฟล์ข้อมูลตามที่เลือกใน{' '}
          <Link href="/kpi" className="text-emerald-700 underline">
            เมนูมูลค่ายาสมุนไพร
          </Link>
        </p>
        <div className="mb-8">
          <KpiFilter key={JSON.stringify(q)} action={R.path} initial={q} options={getAreaOptions()} types={getOfficeTypes()} defaultHosp={DEFAULT_HOSPCODE} />
        </div>

        {missing && <div className="card p-8 text-center text-gray-600">กรุณาเลือก{missing} แล้วกด “แสดงผล”</div>}
        {!missing && !report && <div className="card p-8 text-center text-gray-600">ไม่พบข้อมูลของพื้นที่ที่เลือก (หรืออยู่นอกการคำนวณ เช่น เขต 13)</div>}

        {report && (
          <>
            <Summary R={R} years={years} T={T} q={q} />
            {report.children.length > 0 && <AreaTable R={R} report={report} q={q} years={years} />}
            {extra?.({ q, sets, years })}
            {R.lists
              .filter((l) => report.lists[l.id])
              .map((l) => (
                <ListTable key={l.id} R={R} list={l} items={report.lists[l.id]} q={q} curYear={curYear} query={query} />
              ))}
          </>
        )}
      </div>
    </>
  );
}

// การ์ดแต่ละกลุ่ม + ตารางสรุปรายปี
function Summary({ R, years, T, q }) {
  const curYear = years[years.length - 1];
  const prevYear = years.length > 1 ? years[years.length - 2] : null;
  const cols = { 2: 'sm:grid-cols-2', 3: 'sm:grid-cols-3' }[R.cats.length] || 'sm:grid-cols-4';
  return (
    <section className="card mb-6 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 px-6 py-4">
        <div>
          <h2 className="text-lg font-bold text-gray-800">{R.summaryTitle}</h2>
          <Legend R={R} />
        </div>
        <ExcelButton tables={[{ id: `${R.key}-summary`, name: 'สรุป' }]} filename={fileName(R, q, 'summary')} />
      </div>
      <div className={`grid gap-3 p-6 ${cols}`}>
        {R.cats.map((c) => (
          <div key={c.key} className="rounded-2xl border border-gray-100 p-4" title={c.desc}>
            <div className="flex items-center gap-2 text-sm text-gray-600">
              <span className={`h-2.5 w-2.5 rounded-sm ${c.bar}`} /> {c.label}
            </div>
            <div className="mt-1 text-2xl font-bold text-gray-800">
              {num(T(curYear)[c.key])} <span className="text-sm font-normal text-gray-500">{R.unit}</span>
            </div>
            <div className="text-xs text-gray-500">
              {pct(share(T(curYear)[c.key], T(curYear).rows))} ของปี {curYear}
              {prevYear && (
                <>
                  {' · '}ปี {prevYear}: {pct(share(T(prevYear)[c.key], T(prevYear).rows))}
                </>
              )}
            </div>
          </div>
        ))}
      </div>
      <div className="overflow-x-auto border-t border-gray-100">
        <table id={`${R.key}-summary`} className="w-full min-w-[48rem] text-sm">
          <thead className="bg-emerald-50/60 text-left text-gray-700">
            <tr>
              <th className="px-4 py-3 font-semibold">กลุ่ม</th>
              {years.map((y) => (
                <th key={y} className="whitespace-nowrap px-4 py-3 text-right font-semibold">
                  ปี {y} ({R.unit})
                </th>
              ))}
              {years.map((y) => (
                <th key={y} className="whitespace-nowrap px-4 py-3 text-right font-semibold">
                  สัดส่วน {y}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-50">
            {R.cats.map((c) => (
              <tr key={c.key}>
                <td className="px-4 py-2" data-excel={c.label}>
                  <span className="font-semibold text-gray-700">{c.label}</span>
                  <div className="text-xs text-gray-500">{c.desc}</div>
                </td>
                {years.map((y) => (
                  <td key={y} className="px-4 py-2 text-right text-gray-700">
                    {num(T(y)[c.key])}
                  </td>
                ))}
                {years.map((y) => (
                  <td key={y} className={`px-4 py-2 text-right ${y === curYear ? 'font-semibold text-gray-800' : 'text-gray-600'}`}>
                    {pct(share(T(y)[c.key], T(y).rows))}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
          <tfoot className="border-t-2 border-emerald-100 bg-emerald-50/60 font-bold text-gray-800">
            <tr>
              <td className="px-4 py-3">รวมทั้งหมด</td>
              {years.map((y) => (
                <td key={y} className="px-4 py-3 text-right">
                  {num(T(y).rows)}
                </td>
              ))}
              {years.map((y) => (
                <td key={y} className="px-4 py-3 text-right">
                  {T(y).rows ? '100.00%' : '-'}
                </td>
              ))}
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  );
}

// ตารางแยกตามพื้นที่ย่อย — เรียงจากสัดส่วนกลุ่มที่ดี (good) ปีล่าสุดมากไปน้อย
function AreaTable({ R, report, q, years }) {
  const V = VIEWS[q.view];
  const curYear = years[years.length - 1];
  const prevYear = years.length > 1 ? years[years.length - 2] : null;
  const gs = (c, y) => share(c.byYear[y]?.[R.good], c.byYear[y]?.rows);
  const rows = [...report.children].sort((a, b) => (gs(b, curYear) ?? -1) - (gs(a, curYear) ?? -1) || String(a.label).localeCompare(String(b.label), 'th'));
  const T = report.totals;
  const tShare = (y) => share(T[y]?.[R.good], T[y]?.rows);
  const catCells = (t) =>
    R.cats.map((c) => (
      <td key={c.key} className="whitespace-nowrap px-3 py-2 text-right" data-excel={num(t?.[c.key])}>
        <div className="text-gray-800">{num(t?.[c.key])}</div>
        <div className="text-xs text-gray-500">{pct(share(t?.[c.key], t?.rows))}</div>
      </td>
    ));
  return (
    <section className="card mb-6 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 px-6 py-4">
        <div>
          <h2 className="text-lg font-bold text-gray-800">
            แยกตาม{V.childLabel} ({num(rows.length)} {V.child === 'hosp' ? 'แห่ง' : V.childLabel})
          </h2>
          <p className="text-xs text-gray-500">
            เรียงจาก{R.goodLabel} ปี {curYear} มากไปน้อย · ตัวเลข = จำนวน{R.unit}ปี {curYear} และสัดส่วน (Excel เก็บเฉพาะจำนวน){R.areaModal && ` · กดที่แถวเพื่อดู${V.child === 'hosp' ? 'รายการยาของหน่วยบริการ' : 'หน่วยบริการและรายการยาในพื้นที่นั้น'}`}
          </p>
        </div>
        <ExcelButton tables={[{ id: `${R.key}-areas`, name: `แยกตาม${V.childLabel}` }]} filename={fileName(R, q, 'areas')} />
      </div>
      <div className="max-h-[40rem] overflow-auto">
        <table id={`${R.key}-areas`} className="w-full min-w-[64rem] text-sm">
          <thead className="sticky top-0 z-10 bg-emerald-50 text-left text-gray-700">
            <tr>
              <th className="px-4 py-3 font-semibold">#</th>
              <th className="px-4 py-3 font-semibold">{V.childLabel}</th>
              {prevYear && (
                <th className="whitespace-nowrap px-3 py-3 text-right font-semibold">
                  {R.goodLabel} {prevYear}
                </th>
              )}
              <th className="whitespace-nowrap px-3 py-3 text-right font-semibold">
                {R.goodLabel} {curYear}
              </th>
              {prevYear && <th className="whitespace-nowrap px-3 py-3 text-right font-semibold">เปลี่ยนแปลง</th>}
              <th className="whitespace-nowrap px-3 py-3 text-right font-semibold">
                {R.unit} {curYear}
              </th>
              {R.cats.map((c) => (
                <th key={c.key} className="whitespace-nowrap px-3 py-3 text-right font-semibold">
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-50">
            {rows.map((c, i) => {
              // R.areaModal: กดแถว → modal (อำเภอ/จังหวัด/เขต = หน่วยบริการในพื้นที่นั้น · หน่วยบริการ = รายการยา) ชื่อไม่เป็นลิงก์
              const modal = R.areaModal && c.key;
              const href = modal ? null : childHref(R, q, V.child, c.key);
              const t = c.byYear[curYear];
              const cells = (
                <>
                  <td className="px-4 py-2 text-gray-400">{i + 1}</td>
                  <td className="px-4 py-2" data-excel={V.child === 'hosp' ? `${c.label} (${c.key})` : c.label}>
                    {href ? (
                      <Link href={href} className="font-semibold text-emerald-700 hover:underline">
                        {c.label}
                      </Link>
                    ) : (
                      <span className="font-semibold text-gray-700">{c.label}</span>
                    )}
                    {V.child === 'hosp' && <div className="mono text-xs text-gray-400">{c.key}</div>}
                    <div className="mt-1 w-40">
                      <StackBar R={R} t={t} />
                    </div>
                  </td>
                  {prevYear && <td className="px-3 py-2 text-right text-gray-600">{pct(gs(c, prevYear))}</td>}
                  <td className="px-3 py-2 text-right font-semibold text-gray-800">{pct(gs(c, curYear))}</td>
                  {prevYear && (
                    <td className="px-3 py-2 text-right">
                      <PointDelta prev={gs(c, prevYear)} cur={gs(c, curYear)} />
                    </td>
                  )}
                  <td className="px-3 py-2 text-right text-gray-700">{num(t?.rows)}</td>
                  {catCells(t)}
                </>
              );
              if (modal && V.child === 'hosp')
                return (
                  <HospDrugsRow key={c.key} hospcode={c.key} name={c.label}>
                    {cells}
                  </HospDrugsRow>
                );
              if (modal)
                return (
                  <AreaHospsRow key={c.key} query={q} childKey={c.key} label={c.label}>
                    {cells}
                  </AreaHospsRow>
                );
              return (
                <tr key={c.key || '-'} className="hover:bg-emerald-50/40">
                  {cells}
                </tr>
              );
            })}
          </tbody>
          <tfoot className="sticky bottom-0 border-t-2 border-emerald-100 bg-emerald-50 font-bold text-gray-800">
            <tr>
              <td className="px-4 py-3" colSpan={2}>
                รวมทั้งหมด
              </td>
              {prevYear && <td className="px-3 py-3 text-right">{pct(tShare(prevYear))}</td>}
              <td className="px-3 py-3 text-right">{pct(tShare(curYear))}</td>
              {prevYear && (
                <td className="px-3 py-3 text-right">
                  <PointDelta prev={tShare(prevYear)} cur={tShare(curYear)} />
                </td>
              )}
              <td className="px-3 py-3 text-right">{num(T[curYear]?.rows)}</td>
              {catCells(T[curYear])}
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  );
}

// ตารางรายการของปีล่าสุด — แสดงบนหน้าไม่เกิน LIST_LIMIT แถว · แถวรวมนับจากทั้งหมด · Excel ครบจากเซิร์ฟเวอร์
const TONES = {
  emerald: { box: '', head: 'border-gray-100', title: 'text-gray-800', sub: 'text-gray-500', th: 'bg-emerald-50 text-gray-700', foot: 'border-emerald-100 bg-emerald-50 text-gray-800' },
  amber: {
    box: 'border border-amber-200',
    head: 'border-amber-100 bg-gradient-to-r from-amber-50 to-orange-50',
    title: 'text-amber-900',
    sub: 'text-amber-800/80',
    th: 'bg-amber-50 text-amber-900',
    foot: 'border-amber-200 bg-amber-50 text-amber-900',
  },
  slate: {
    box: 'border border-slate-200',
    head: 'border-slate-100 bg-gradient-to-r from-slate-50 to-gray-50',
    title: 'text-slate-800',
    sub: 'text-slate-600',
    th: 'bg-slate-50 text-slate-800',
    foot: 'border-slate-200 bg-slate-50 text-slate-800',
  },
  rose: {
    box: 'border border-rose-200',
    head: 'border-rose-100 bg-gradient-to-r from-rose-50 to-pink-50',
    title: 'text-rose-900',
    sub: 'text-rose-800/80',
    th: 'bg-rose-50 text-rose-900',
    foot: 'border-rose-200 bg-rose-50 text-rose-900',
  },
};

function ListTable({ R, list, items, q, curYear, query }) {
  const tone = TONES[list.tone || 'emerald'];
  const cols = list.columns.filter((c) => !(c.type === 'hosp' && q.view === 'hosp'));
  const shown = items.slice(0, LIST_LIMIT);
  const firstNum = cols.findIndex((c) => c.type === 'num');
  const sum = (key) => items.reduce((s, r) => s + Number(r[key] || 0), 0);
  const unit = listUnit(list);
  const href = `/api/area-report/${R.key}/${list.id}?${query}`;
  return (
    <section className={`card mb-6 overflow-hidden ${tone.box}`}>
      <div className={`flex flex-wrap items-center justify-between gap-2 border-b px-6 py-4 ${tone.head}`}>
        <div>
          <h2 className={`text-lg font-bold ${tone.title}`}>
            {list.title} ปี {curYear} ({num(items.length)} {unit})
          </h2>
          <p className={`text-xs ${tone.sub}`}>
            {list.desc}
            {items.length > LIST_LIMIT && ` · แสดง ${num(LIST_LIMIT)} ${unit}แรก — ดาวน์โหลด Excel เพื่อดูทั้งหมด`}
          </p>
        </div>
        {items.length > 0 && <ExcelButton tone={list.tone} href={href} />}
      </div>
      {items.length ? (
        <div className="max-h-[36rem] overflow-auto">
          <table className="w-full min-w-[56rem] text-sm">
            <thead className={`sticky top-0 z-10 text-left ${tone.th}`}>
              <tr>
                <th className="px-4 py-3 font-semibold">#</th>
                {cols.map((c) => (
                  <th key={c.label} className={`whitespace-nowrap px-4 py-3 font-semibold ${c.type === 'num' ? 'text-right' : ''}`}>
                    {c.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {shown.map((r, i) => (
                <tr key={i} className="hover:bg-emerald-50/40">
                  <td className="px-4 py-2 text-gray-400">{i + 1}</td>
                  {cols.map((c) => (
                    <Cell key={c.label} R={R} col={c} r={r} />
                  ))}
                </tr>
              ))}
            </tbody>
            <tfoot className={`sticky bottom-0 border-t-2 font-bold ${tone.foot}`}>
              <tr>
                <td className="px-4 py-3" colSpan={firstNum < 0 ? cols.length + 1 : firstNum + 1}>
                  รวม {num(items.length)} {unit}
                </td>
                {firstNum >= 0 &&
                  cols.slice(firstNum).map((c) => (
                    <td key={c.label} className="px-4 py-3 text-right">
                      {c.type === 'num' && !c.noSum ? num(sum(c.key)) : ''}
                    </td>
                  ))}
              </tr>
            </tfoot>
          </table>
        </div>
      ) : (
        <p className="px-6 py-8 text-center text-sm text-gray-500">{list.empty || 'ไม่มีรายการ'}</p>
      )}
    </section>
  );
}

function Cell({ R, col, r }) {
  const dash = <span className="text-gray-400">-</span>;
  if (col.type === 'hosp')
    return (
      <td className="px-4 py-2">
        <Link href={hrefOf(R, { view: 'hosp', hosp: r.hospcode })} className="font-semibold text-emerald-700 hover:underline">
          {r.hosp_name || r.hospcode}
        </Link>
        <div className="text-xs text-gray-500">
          <span className="mono">{r.hospcode}</span>
          {r.district && ` · อ.${r.district}`}
          {r.province && ` จ.${r.province}`}
        </div>
      </td>
    );
  if (col.type === 'code') {
    const v = col.key === 'code' ? r.didstd || r.code24 || '(ว่าง)' : r[col.key];
    return <td className="mono whitespace-nowrap px-4 py-2 text-xs text-gray-700">{v || dash}</td>;
  }
  if (col.type === 'mfr')
    return (
      <td className="px-4 py-2 text-gray-700">
        {r.manufacturer || dash}
        {r.mcode && <div className="mono text-xs text-gray-400">{r.mcode}</div>}
      </td>
    );
  if (col.type === 'badge')
    return (
      <td className="px-4 py-2">
        <Badge R={col.cats ? REPORTS[col.cats] : R} cat={r.cat} />
      </td>
    );
  if (col.type === 'num') return <td className="px-4 py-2 text-right text-gray-700">{num(r[col.key])}</td>;
  return <td className="px-4 py-2 text-gray-800">{r[col.key] || dash}</td>;
}
