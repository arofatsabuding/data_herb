import { cookies } from 'next/headers';
import Link from 'next/link';
import ExcelButton from '@/components/ExcelButton';
import KpiFilter from '@/components/KpiFilter';
import { DEFAULT_HOSPCODE, VIEWS, getAreaOptions, getOfficeTypes, kpiAvailable, parseKpiQuery, setsFromCookies } from '@/lib/kpi';
import { GMP_CATS, gmpAvailable, gmpCat, getGmpReport } from '@/lib/gmp';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'รายงานยาสมุนไพร GMP — HERB Center' };

const num = (n) => Number(n || 0).toLocaleString('th-TH', { maximumFractionDigits: 0 });
const share = (part, all) => (Number(all) ? (Number(part || 0) / Number(all)) * 100 : null);
const pct = (v) => (v === null ? '-' : `${v.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`);

// ชื่อไฟล์ Excel ตามพื้นที่ที่เลือก เช่น gmp_province_50_areas
const gmpFile = (q, part) => `gmp_${q.view}_${q.hosp || q.district || q.province || q.zone || 'all'}_${part}`;

function gmpHref(params) {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v) sp.set(k, v);
  return `/gmp?${sp}`;
}

// ลิงก์ไปพื้นที่ย่อยในเมนูนี้ (เหมือนหน้า /kpi)
function childHref(q, child, key) {
  const type = q.type;
  if (child === 'zone') return key ? gmpHref({ view: 'zone', zone: key, type }) : null;
  if (child === 'province') return key ? gmpHref({ view: 'province', province: key, type }) : null;
  if (child === 'district') return key ? gmpHref({ view: 'district', province: q.province, district: key, type }) : null;
  return gmpHref({ view: 'hosp', hosp: key });
}

// ผลต่างของสัดส่วน GMP เป็นจุดร้อยละ — เพิ่ม = เขียว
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

// แถบสัดส่วน 5 กลุ่มในแถวเดียว
function StackBar({ t }) {
  return (
    <div className="flex h-2 w-full overflow-hidden rounded-full bg-gray-100">
      {GMP_CATS.map((c) => {
        const w = share(t?.[c.key], t?.rows) || 0;
        return w > 0 ? <div key={c.key} className={c.bar} style={{ width: `${w}%` }} title={`${c.label} ${pct(w)}`} /> : null;
      })}
    </div>
  );
}

function Badge({ cat }) {
  const c = gmpCat(cat);
  return <span className={`inline-flex whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold ${c.badge}`}>{c.label}</span>;
}

function Legend() {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-600">
      {GMP_CATS.map((c) => (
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

export default async function GmpPage({ searchParams }) {
  if (!kpiAvailable()) return <Notice>ยังไม่มีข้อมูลมูลค่ายาสมุนไพร — รัน npm run import:kpi</Notice>;
  if (!gmpAvailable())
    return <Notice>ยังไม่มีข้อมูลผู้ผลิต GMP — ผู้ดูแลระบบอัปโหลดไฟล์รหัสผู้ผลิต GMP ที่หน้าผู้ดูแลระบบ หรือรัน npm run import:kpi</Notice>;
  const sp = await searchParams;
  // ปี/ไฟล์ข้อมูลเดียวกับที่ผู้ใช้เลือกไว้ในเมนูมูลค่ายาสมุนไพร (cookie)
  const sets = setsFromCookies(await cookies());
  if (!sets.length) return <Notice>ยังไม่มีข้อมูลมูลค่ายาสมุนไพร</Notice>;
  const years = sets.map((s) => s.year);
  const curYear = years[years.length - 1];
  const prevYear = years.length > 1 ? years[years.length - 2] : null;

  const { q, missing } = parseKpiQuery(sp);
  const report = missing ? null : getGmpReport(q, sets);
  const T = (y) => report?.totals[y] || {};
  const cur = T(curYear);
  const prev = T(prevYear);
  const gmpShare = (t) => share(t.gmp, t.rows);

  return (
    <>
      <section className="relative overflow-hidden border-b border-emerald-100 bg-gradient-to-br from-emerald-50 via-white to-teal-50">
        <div className="absolute -right-32 -top-32 h-96 w-96 rounded-full bg-emerald-200/50 blur-3xl" />
        <div className="relative mx-auto max-w-7xl px-4 py-10 md:py-14">
          <span className="badge mb-4 border border-emerald-200 bg-emerald-100 px-4 py-1 text-sm text-emerald-700">
            รายงานยาสมุนไพร GMP · {VIEWS[q.view].label}
            {prevYear ? ` · เทียบปีงบประมาณ ${years.join(' · ')}` : ` · ปีงบประมาณ ${curYear}`}
          </span>
          <h1 className="mb-1 text-3xl font-bold text-gray-800 md:text-4xl">ยาสมุนไพรจากผู้ผลิตมาตรฐาน GMP</h1>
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
                    <div className="text-sm text-gray-500">สัดส่วนรายการยา GMP ปี {prevYear}</div>
                    <div className="text-2xl font-bold text-gray-700 md:text-3xl">{pct(gmpShare(prev))}</div>
                  </div>
                  <div className="hidden text-3xl text-gray-300 md:block">→</div>
                </>
              )}
              <div>
                <div className="text-sm text-gray-500">สัดส่วนรายการยา GMP ปี {curYear}</div>
                <div className="bg-gradient-to-r from-emerald-600 to-teal-500 bg-clip-text text-4xl font-bold text-transparent md:text-5xl">
                  {pct(gmpShare(cur))}
                </div>
                <div className="mt-1 text-sm text-gray-500">
                  {num(cur.gmp)} จาก {num(cur.rows)} รายการยา
                </div>
              </div>
              {prevYear && (
                <div>
                  <PointDelta prev={gmpShare(prev)} cur={gmpShare(cur)} />
                  <div className="mt-1 text-sm text-gray-500">เทียบปี {prevYear} (จุดร้อยละ)</div>
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      <div className="mx-auto max-w-7xl px-4 py-8">
        <p className="mb-4 text-sm text-gray-500">
          นับตาม <b>รายการยา (หน่วยบริการ × รหัสยา)</b> ในรายงานมูลค่ายาสมุนไพร · ผู้ผลิต = รหัสผู้ผลิต 5 หลักท้ายรหัส 24 หลัก
          เทียบกับไฟล์รหัสผู้ผลิต GMP — ISGMP 1 = GMP (รวมยกเว้น), ISGMP 0 = ไม่ใช่ GMP, รหัสผู้ผลิตไม่อยู่ในไฟล์ = ไม่มีในไฟล์ GMP · ไม่นับรหัสยาที่ไม่พบในไฟล์รหัส 24 หลัก · ปีและไฟล์ข้อมูลตามที่เลือกใน{' '}
          <Link href="/kpi" className="text-emerald-700 underline">
            เมนูมูลค่ายาสมุนไพร
          </Link>
        </p>
        <div className="mb-8">
          <KpiFilter key={JSON.stringify(q)} action="/gmp" initial={q} options={getAreaOptions()} types={getOfficeTypes()} defaultHosp={DEFAULT_HOSPCODE} />
        </div>

        {missing && <div className="card p-8 text-center text-gray-600">กรุณาเลือก{missing} แล้วกด “แสดงผล”</div>}
        {!missing && !report && <div className="card p-8 text-center text-gray-600">ไม่พบข้อมูลของพื้นที่ที่เลือก (หรืออยู่นอกการคำนวณ เช่น เขต 13)</div>}

        {report && (
          <>
            <Summary years={years} T={T} q={q} />
            {report.children.length > 0 && <AreaTable report={report} q={q} years={years} />}
            {q.view === 'hosp' && <DrugTable drugs={report.drugs} q={q} years={years} />}
            <NonGmpTable items={report.nonGmp} q={q} curYear={years[years.length - 1]} />
            <ManufacturerTable items={report.manufacturers} q={q} years={years} />
          </>
        )}
      </div>
    </>
  );
}

// การ์ด 5 กลุ่ม + ตารางสรุปรายปี
function Summary({ years, T, q }) {
  const curYear = years[years.length - 1];
  const prevYear = years.length > 1 ? years[years.length - 2] : null;
  return (
    <section className="card mb-6 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 px-6 py-4">
        <div>
          <h2 className="text-lg font-bold text-gray-800">สรุปรายการยาแยกตามมาตรฐานผู้ผลิต</h2>
          <Legend />
        </div>
        <ExcelButton tables={[{ id: 'gmp-summary', name: 'สรุป' }]} filename={gmpFile(q, 'summary')} />
      </div>
      <div className="grid gap-3 p-6 sm:grid-cols-3">
        {GMP_CATS.map((c) => (
          <div key={c.key} className="rounded-2xl border border-gray-100 p-4" title={c.desc}>
            <div className="flex items-center gap-2 text-sm text-gray-600">
              <span className={`h-2.5 w-2.5 rounded-sm ${c.bar}`} /> {c.label}
            </div>
            <div className="mt-1 text-2xl font-bold text-gray-800">{num(T(curYear)[c.key])}</div>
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
        <table id="gmp-summary" className="w-full min-w-[48rem] text-sm">
          <thead className="bg-emerald-50/60 text-left text-gray-700">
            <tr>
              <th className="px-4 py-3 font-semibold">มาตรฐานผู้ผลิต</th>
              {years.map((y) => (
                <th key={y} className="whitespace-nowrap px-4 py-3 text-right font-semibold">
                  ปี {y} (รายการ)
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
            {GMP_CATS.map((c) => (
              <tr key={c.key}>
                <td className="px-4 py-2">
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

// ตารางแยกตามพื้นที่ย่อย — เรียงจากสัดส่วน GMP ปีล่าสุดมากไปน้อย
function AreaTable({ report, q, years }) {
  const V = VIEWS[q.view];
  const curYear = years[years.length - 1];
  const prevYear = years.length > 1 ? years[years.length - 2] : null;
  const gs = (c, y) => share(c.byYear[y]?.gmp, c.byYear[y]?.rows);
  const rows = [...report.children].sort((a, b) => (gs(b, curYear) ?? -1) - (gs(a, curYear) ?? -1) || String(a.label).localeCompare(String(b.label), 'th'));
  const T = report.totals;
  const cells = (t) =>
    GMP_CATS.map((c) => (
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
            เรียงจากสัดส่วนรายการยา GMP ปี {curYear} มากไปน้อย · ตัวเลข = จำนวนรายการยาปี {curYear} และสัดส่วนของรายการทั้งหมด (Excel เก็บเฉพาะจำนวน)
          </p>
        </div>
        <ExcelButton tables={[{ id: 'gmp-areas', name: `แยกตาม${V.childLabel}` }]} filename={gmpFile(q, 'areas')} />
      </div>
      <div className="max-h-[40rem] overflow-auto">
        <table id="gmp-areas" className="w-full min-w-[72rem] text-sm">
          <thead className="sticky top-0 z-10 bg-emerald-50 text-left text-gray-700">
            <tr>
              <th className="px-4 py-3 font-semibold">#</th>
              <th className="px-4 py-3 font-semibold">{V.childLabel}</th>
              {prevYear && <th className="whitespace-nowrap px-3 py-3 text-right font-semibold">% GMP {prevYear}</th>}
              <th className="whitespace-nowrap px-3 py-3 text-right font-semibold">% GMP {curYear}</th>
              {prevYear && <th className="whitespace-nowrap px-3 py-3 text-right font-semibold">เปลี่ยนแปลง</th>}
              <th className="whitespace-nowrap px-3 py-3 text-right font-semibold">รายการยา {curYear}</th>
              {GMP_CATS.map((c) => (
                <th key={c.key} className="whitespace-nowrap px-3 py-3 text-right font-semibold">
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-50">
            {rows.map((c, i) => {
              const href = childHref(q, V.child, c.key);
              const t = c.byYear[curYear];
              return (
                <tr key={c.key || '-'} className="hover:bg-emerald-50/40">
                  <td className="px-4 py-2 text-gray-400">{i + 1}</td>
                  <td className="px-4 py-2">
                    {href ? (
                      <Link href={href} className="font-semibold text-emerald-700 hover:underline">
                        {c.label}
                      </Link>
                    ) : (
                      <span className="font-semibold text-gray-700">{c.label}</span>
                    )}
                    {V.child === 'hosp' && <div className="mono text-xs text-gray-400">{c.key}</div>}
                    <div className="mt-1 w-40">
                      <StackBar t={t} />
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
                  {cells(t)}
                </tr>
              );
            })}
          </tbody>
          <tfoot className="sticky bottom-0 border-t-2 border-emerald-100 bg-emerald-50 font-bold text-gray-800">
            <tr>
              <td className="px-4 py-3" colSpan={2}>
                รวมทั้งหมด
              </td>
              {prevYear && <td className="px-3 py-3 text-right">{pct(share(T[prevYear]?.gmp, T[prevYear]?.rows))}</td>}
              <td className="px-3 py-3 text-right">{pct(share(T[curYear]?.gmp, T[curYear]?.rows))}</td>
              {prevYear && (
                <td className="px-3 py-3 text-right">
                  <PointDelta prev={share(T[prevYear]?.gmp, T[prevYear]?.rows)} cur={share(T[curYear]?.gmp, T[curYear]?.rows)} />
                </td>
              )}
              <td className="px-3 py-3 text-right">{num(T[curYear]?.rows)}</td>
              {cells(T[curYear])}
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  );
}

// รายการยาที่ไม่ใช่ GMP / ไม่มีในไฟล์ GMP ปีล่าสุด (หน่วยบริการ × รหัสยา) — ระดับหน่วยบริการอยู่ใต้ตารางรายการยา
function NonGmpTable({ items = [], q, curYear }) {
  const isHosp = q.view === 'hosp';
  const count = (k) => items.filter((d) => d.cat === k).length;
  return (
    <section className="card mb-6 overflow-hidden border border-amber-200">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-100 bg-gradient-to-r from-amber-50 to-orange-50 px-6 py-4">
        <div>
          <h2 className="text-lg font-bold text-amber-900">
            รายการยาที่ไม่ใช่ GMP ปี {curYear} ({num(items.length)} รายการ)
          </h2>
          <p className="text-xs text-amber-800/80">
            ไม่ใช่ GMP {num(count('none'))} · ไม่มีในไฟล์ GMP {num(count('missing'))} · นับตามหน่วยบริการ × รหัสยา · เรียงตามกลุ่ม แล้วตามครั้งที่จ่าย UC
          </p>
        </div>
        <ExcelButton tone="amber" tables={[{ id: 'gmp-non', name: 'ไม่ใช่ GMP' }]} filename={gmpFile(q, 'non_gmp')} />
      </div>
      {items.length ? (
        <div className="max-h-[36rem] overflow-auto">
          <table id="gmp-non" className="w-full min-w-[64rem] text-sm">
            <thead className="sticky top-0 z-10 bg-amber-50 text-left text-amber-900">
              <tr>
                <th className="px-4 py-3 font-semibold">#</th>
                {!isHosp && <th className="px-4 py-3 font-semibold">หน่วยบริการ</th>}
                <th className="px-4 py-3 font-semibold">รหัสยา 24 หลัก</th>
                <th className="px-4 py-3 font-semibold">ชื่อยา</th>
                <th className="px-4 py-3 font-semibold">ผู้ผลิต</th>
                <th className="px-4 py-3 font-semibold">มาตรฐาน</th>
                <th className="whitespace-nowrap px-4 py-3 text-right font-semibold">ครั้งที่จ่าย UC</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-amber-50">
              {items.map((d, i) => (
                <tr key={`${d.hospcode}-${d.code24}`} className="hover:bg-amber-50/50">
                  <td className="px-4 py-2 text-gray-400">{i + 1}</td>
                  {!isHosp && (
                    <td className="px-4 py-2" data-excel={`${d.hosp_name || ''} (${d.hospcode})`}>
                      <Link href={gmpHref({ view: 'hosp', hosp: d.hospcode })} className="font-semibold text-emerald-700 hover:underline">
                        {d.hosp_name || d.hospcode}
                      </Link>
                      <div className="text-xs text-gray-500">
                        <span className="mono">{d.hospcode}</span>
                        {d.district && ` · อ.${d.district}`}
                        {d.province && ` จ.${d.province}`}
                      </div>
                    </td>
                  )}
                  <td className="mono px-4 py-2 text-xs text-gray-700" data-excel={d.didstd || d.code24}>
                    {d.didstd || d.code24}
                  </td>
                  <td className="px-4 py-2 text-gray-800">{d.drug_name || <span className="text-gray-400">-</span>}</td>
                  <td className="px-4 py-2 text-gray-700">
                    {d.manufacturer || <span className="text-gray-400">-</span>}
                    {d.mcode && <div className="mono text-xs text-gray-400">{d.mcode}</div>}
                  </td>
                  <td className="px-4 py-2">
                    <Badge cat={d.cat} />
                  </td>
                  <td className="px-4 py-2 text-right text-gray-700">{num(d.vs_uc)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot className="sticky bottom-0 border-t-2 border-amber-200 bg-amber-50 font-bold text-amber-900">
              <tr>
                <td className="px-4 py-3" colSpan={isHosp ? 5 : 6}>
                  รวม {num(items.length)} รายการ
                </td>
                <td className="px-4 py-3 text-right">{num(items.reduce((s, d) => s + Number(d.vs_uc || 0), 0))}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      ) : (
        <p className="px-6 py-8 text-center text-sm text-gray-500">ไม่มีรายการยาที่ไม่ใช่ GMP ในพื้นที่นี้ 🎉</p>
      )}
    </section>
  );
}

// ระดับหน่วยบริการ: รายการยาที่จ่าย + ผู้ผลิต + มาตรฐาน (ปีล่าสุด)
function DrugTable({ drugs, q, years }) {
  const curYear = years[years.length - 1];
  const rows = drugs
    .filter((d) => d.byYear[curYear])
    .sort((a, b) => GMP_CATS.findIndex((c) => c.key === a.cat) - GMP_CATS.findIndex((c) => c.key === b.cat) || (b.byYear[curYear].vs_uc || 0) - (a.byYear[curYear].vs_uc || 0));
  return (
    <section className="card mb-6 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 px-6 py-4">
        <div>
          <h2 className="text-lg font-bold text-gray-800">รายการยาของหน่วยบริการ ปี {curYear} ({num(rows.length)} รายการ)</h2>
          <p className="text-xs text-gray-500">เรียงตามมาตรฐานผู้ผลิต แล้วตามจำนวนครั้งที่จ่าย UC</p>
        </div>
        <ExcelButton tables={[{ id: 'gmp-drugs', name: 'รายการยา' }]} filename={gmpFile(q, 'drugs')} />
      </div>
      <div className="max-h-[40rem] overflow-auto">
        <table id="gmp-drugs" className="w-full min-w-[60rem] text-sm">
          <thead className="sticky top-0 z-10 bg-emerald-50 text-left text-gray-700">
            <tr>
              <th className="px-4 py-3 font-semibold">#</th>
              <th className="px-4 py-3 font-semibold">รหัสยา 24 หลัก</th>
              <th className="px-4 py-3 font-semibold">ชื่อยา</th>
              <th className="px-4 py-3 font-semibold">ผู้ผลิต</th>
              <th className="px-4 py-3 font-semibold">มาตรฐาน</th>
              <th className="whitespace-nowrap px-4 py-3 text-right font-semibold">ครั้งที่จ่าย UC</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-50">
            {rows.map((d, i) => (
              <tr key={d.key || '-'} className="hover:bg-emerald-50/40">
                <td className="px-4 py-2 text-gray-400">{i + 1}</td>
                <td className="mono px-4 py-2 text-xs text-gray-700" data-excel={d.didstd || d.key || '(ว่าง)'}>
                  {d.didstd || d.key || '(ว่าง)'}
                </td>
                <td className="px-4 py-2 text-gray-800">{d.drug_name || <span className="text-gray-400">-</span>}</td>
                <td className="px-4 py-2 text-gray-700">
                  {d.manufacturer || <span className="text-gray-400">-</span>}
                  {d.mcode && <div className="mono text-xs text-gray-400">{d.mcode}</div>}
                </td>
                <td className="px-4 py-2">
                  <Badge cat={d.cat} />
                </td>
                <td className="px-4 py-2 text-right text-gray-700">{num(d.byYear[curYear].vs_uc)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot className="sticky bottom-0 border-t-2 border-emerald-100 bg-emerald-50 font-bold text-gray-800">
            <tr>
              <td className="px-4 py-3" colSpan={5}>
                รวม {num(rows.length)} รายการ
              </td>
              <td className="px-4 py-3 text-right">{num(rows.reduce((s, d) => s + Number(d.byYear[curYear].vs_uc || 0), 0))}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  );
}

// ผู้ผลิตในพื้นที่ — เรียงจากจำนวนรายการยาปีล่าสุด
function ManufacturerTable({ items, q, years }) {
  const curYear = years[years.length - 1];
  const rows = [...items].sort((a, b) => (b.byYear[curYear]?.rows || 0) - (a.byYear[curYear]?.rows || 0) || String(a.key).localeCompare(String(b.key)));
  const sum = (y, f) => rows.reduce((s, m) => s + Number(m.byYear[y]?.[f] || 0), 0);
  return (
    <section className="card mb-6 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 px-6 py-4">
        <div>
          <h2 className="text-lg font-bold text-gray-800">ผู้ผลิตในพื้นที่ ({num(rows.length)} ราย)</h2>
          <p className="text-xs text-gray-500">เรียงจากจำนวนรายการยาปี {curYear} มากไปน้อย</p>
        </div>
        <ExcelButton tables={[{ id: 'gmp-manufacturers', name: 'ผู้ผลิต' }]} filename={gmpFile(q, 'manufacturers')} />
      </div>
      <div className="max-h-[36rem] overflow-auto">
        <table id="gmp-manufacturers" className="w-full min-w-[52rem] text-sm">
          <thead className="sticky top-0 z-10 bg-emerald-50 text-left text-gray-700">
            <tr>
              <th className="px-4 py-3 font-semibold">#</th>
              <th className="px-4 py-3 font-semibold">ผู้ผลิต</th>
              <th className="whitespace-nowrap px-4 py-3 font-semibold">รหัสผู้ผลิต</th>
              <th className="px-4 py-3 font-semibold">มาตรฐาน</th>
              {years.map((y) => (
                <th key={y} className="whitespace-nowrap px-4 py-3 text-right font-semibold">
                  รายการยา {y}
                </th>
              ))}
              <th className="whitespace-nowrap px-4 py-3 text-right font-semibold">หน่วยบริการ {curYear}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-50">
            {rows.map((m, i) => (
              <tr key={m.key} className="hover:bg-emerald-50/40">
                <td className="px-4 py-2 text-gray-400">{i + 1}</td>
                <td className="px-4 py-2 text-gray-800">{m.name || <span className="text-gray-400">ไม่ทราบชื่อ</span>}</td>
                <td className="mono px-4 py-2 text-xs text-gray-600" data-excel={m.key}>
                  {m.key}
                </td>
                <td className="px-4 py-2">
                  <Badge cat={m.cat} />
                </td>
                {years.map((y) => (
                  <td key={y} className={`px-4 py-2 text-right ${y === curYear ? 'font-semibold text-gray-800' : 'text-gray-600'}`}>
                    {num(m.byYear[y]?.rows)}
                  </td>
                ))}
                <td className="px-4 py-2 text-right text-gray-700">{num(m.byYear[curYear]?.hosp_count)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot className="sticky bottom-0 border-t-2 border-emerald-100 bg-emerald-50 font-bold text-gray-800">
            <tr>
              <td className="px-4 py-3" colSpan={4}>
                รวม {num(rows.length)} ราย
              </td>
              {years.map((y) => (
                <td key={y} className="px-4 py-3 text-right">
                  {num(sum(y, 'rows'))}
                </td>
              ))}
              <td className="px-4 py-3 text-right text-xs font-normal text-gray-500">นับซ้ำได้ (1 หน่วยบริการมีหลายผู้ผลิต)</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  );
}
