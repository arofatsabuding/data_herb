import { cookies } from 'next/headers';
import Link from 'next/link';
import Change from '@/components/KpiChange';
import ExcelButton from '@/components/ExcelButton';
import KpiCodeErrors from '@/components/KpiCodeErrors';
import KpiDataBar from '@/components/KpiDataBar';
import KpiFilter from '@/components/KpiFilter';
import {
  DEFAULT_HOSPCODE,
  EXCLUDED_ZONES,
  KPI_NAME,
  NOT_IN_GROUP,
  COMPARE_YEARS,
  PREF_COOKIE,
  VIEWS,
  YEARS_COOKIE,
  availableYears,
  elapsedDays,
  getAreaValues,
  getAreaOptions,
  getCodeErrors,
  getCompareReport,
  getDatasets,
  getOfficeTypes,
  getSnapshotCompare,
  kpiAvailable,
  parseKpiQuery,
  parsePrefs,
  parseYears,
  resolveSets,
  resolveSnapshots,
  snapshotYears,
  sumByYear,
  yearPairs,
} from '@/lib/kpi';
import { MAX_RETRIES, cronEnabled, ensureImported, fetchInProgress } from '@/lib/scheduler';
import kpiLib from '@/scripts/kpi-lib';
import { allowed, currentUser } from '@/lib/auth';
import { TARGET_LEVELS, TARGET_PERIODS, approvedTargets, currentPeriod } from '@/lib/targets';
import { checkFetch, fetchNow, selectFile, selectYears } from './actions';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'มูลค่ายาสมุนไพร — HERB Center' };

const num = (n) => Number(n || 0).toLocaleString('th-TH', { maximumFractionDigits: 0 });
const million = (n) => (Number(n || 0) / 1e6).toLocaleString('th-TH', { maximumFractionDigits: 2 });

function formatDateCom(s) {
  if (!s || s.length < 8) return '-';
  const d = new Date(`${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}T00:00:00`);
  return d.toLocaleDateString('th-TH', { dateStyle: 'long' });
}

// ชื่อไฟล์ Excel ตามพื้นที่ที่เลือก เช่น kpi_province_50
const kpiFile = (q, part) => `kpi_${q.view}_${q.hosp || q.district || q.province || q.zone || 'all'}_${part}`;

function kpiHref(params) {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v) sp.set(k, v);
  return `/kpi?${sp}`;
}

function ShareBar({ value, max, tone = 'emerald' }) {
  const pct = max ? Math.max((value / max) * 100, value > 0 ? 1 : 0) : 0;
  const color = tone === 'gray' ? 'bg-gray-300' : 'bg-gradient-to-r from-emerald-500 to-teal-600';
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-gray-100">
      <div className={`h-full rounded-full ${color}`} style={{ width: `${pct}%` }} />
    </div>
  );
}

function StatCard({ label, value, unit, note, accent, children }) {
  return (
    <div className="card p-5">
      <div className="text-sm text-gray-500">{label}</div>
      <div className={`text-2xl font-bold ${accent || 'text-gray-800'}`}>
        {value} {unit && <span className="text-base font-medium text-gray-500">{unit}</span>}
      </div>
      {children}
      {note && <div className="mt-1 text-xs text-gray-500">{note}</div>}
    </div>
  );
}

// ตัวเลือกไฟล์ของแต่ละปี สำหรับ dropdown
function fileLabel(f, year, imported) {
  const parts = [`${f.stamp.replace(/-/g, '/')}${f.time ? ` ${f.time} น.` : ''}`, `${num(f.rows)} แถว`];
  if (f.fetchYear && f.fetchYear !== year) parts.push(`ข้อมูลปี ${f.fetchYear} แทน`);
  if (!imported.has(f.name)) parts.push('ต้องเตรียม ~1 นาที');
  return parts.join(' · ');
}

function dataOptions(sets, prefs) {
  const imported = new Set(getDatasets().map((d) => d.file));
  return sets.map(({ year }) => {
    const files = kpiLib.listFiles(year);
    const choice = prefs[year] && files.some((f) => f.name === prefs[year]) ? prefs[year] : 'latest';
    return {
      year,
      choice,
      latestLabel: files[0] ? fileLabel(files[0], year, imported) : null,
      files: files.map((f) => ({ name: f.name, label: fileLabel(f, year, imported) })),
    };
  });
}

// สถานะการดึงอัตโนมัติรอบล่าสุด
const ROUND_STATUS = { ok: 'สำเร็จ', running: 'กำลังดึง', failed: 'ไม่สำเร็จ — รอดึงใหม่', no_report: 'ไม่มีรายงาน' };
function roundText() {
  if (!cronEnabled()) return 'ดึงข้อมูลอัตโนมัติ: ปิด (npm run dev หรือ OPENDATA_CRON=off)';
  const [date, r] = Object.entries(kpiLib.readFetchStatus().rounds).sort(([a], [b]) => b.localeCompare(a))[0] || [];
  const last = date
    ? ` · รอบล่าสุด ${new Date(`${date}T12:00:00+07:00`).toLocaleDateString('th-TH', { dateStyle: 'medium' })}: ${
        ROUND_STATUS[r.status] || r.status
      } (ดึง ${r.attempts}/${MAX_RETRIES + 1} ครั้ง)`
    : '';
  return `ดึงข้อมูลอัตโนมัติทุกวัน 22:00 น. ไม่สำเร็จจะดึงใหม่อีก ${MAX_RETRIES} ครั้ง${last}`;
}

function EmptyState() {
  return (
    <div className="mx-auto max-w-xl px-4 py-24 text-center">
      <h1 className="mb-3 text-2xl font-bold text-gray-800">ยังไม่มีข้อมูลมูลค่ายาสมุนไพร</h1>
      <p className="text-gray-600">
        รัน <code className="mono rounded bg-gray-100 px-2 py-1">npm run import:kpi</code> เพื่อนำเข้าข้อมูล
      </p>
    </div>
  );
}

export default async function KpiPage({ searchParams }) {
  if (!kpiAvailable()) return <EmptyState />;
  const sp = await searchParams;
  const viewer = await currentUser();
  // ไฟล์ของแต่ละปีตามที่ผู้ใช้คนนี้เลือกไว้ (cookie) — ค่าเริ่มต้น = ไฟล์ล่าสุด
  const store = await cookies();
  const prefs = parsePrefs(store.get(PREF_COOKIE)?.value);
  const chosenYears = parseYears(store.get(YEARS_COOKIE)?.value);
  const sets = resolveSets(prefs, chosenYears);
  if (!sets.length) return <EmptyState />;
  // ไฟล์ที่เลือกแต่ยังไม่ได้นำเข้า → สั่งนำเข้าเบื้องหลัง ระหว่างนี้ใช้ไฟล์ล่าสุดที่มี
  for (const s of sets) if (s.pending) ensureImported(s.year, s.pending);

  // เทียบปีล่าสุดที่มีข้อมูล (ค่าเริ่มต้น 2569 → 2570) — การเปลี่ยนแปลงเทียบกับปีก่อนหน้าเสมอ
  const years = sets.map((s) => s.year);
  const curYear = years[years.length - 1];
  const prevYear = years.length > 1 ? years[years.length - 2] : null;
  const yearOf = (y) => years.indexOf(y);
  const before = (y) => (yearOf(y) > 0 ? years[yearOf(y) - 1] : null);

  const { q, missing } = parseKpiQuery(sp);
  const report = missing ? null : getCompareReport(q, sets);
  const codeErrors = report ? getCodeErrors(q, sets) : null;
  // เปรียบเทียบ 2 ช่วงเวลาในปีเดียวกัน (sy = ปี, sa / sb = ไฟล์) — ไฟล์ที่ยังไม่ได้นำเข้า → นำเข้าเบื้องหลัง
  const snap = report ? resolveSnapshots(sp.sy, sp.sa, sp.sb) : null;
  if (snap) for (const f of snap.pending) ensureImported(snap.year, f);
  const snapData = getSnapshotCompare(q, snap);
  const options = getAreaOptions();
  const types = getOfficeTypes();

  const T = (y) => report?.totals[y] || {};
  const prev = T(prevYear);
  const cur = T(curYear);
  const diff = (cur.kpi_value || 0) - (prev.kpi_value || 0);

  return (
    <>
      {/* Hero */}
      <section className="relative overflow-hidden border-b border-emerald-100 bg-gradient-to-br from-emerald-50 via-white to-teal-50">
        <div className="absolute -right-32 -top-32 h-96 w-96 rounded-full bg-emerald-200/50 blur-3xl" />
        <div className="relative mx-auto max-w-7xl px-4 py-10 md:py-14">
          <span className="badge mb-4 border border-emerald-200 bg-emerald-100 px-4 py-1 text-sm text-emerald-700">
            มูลค่ายาสมุนไพร · {VIEWS[q.view].label}
            {prevYear ? ` · เทียบปีงบประมาณ ${years.join(' · ')}` : ` · ปีงบประมาณ ${curYear}`}
          </span>
          <h1 className="mb-1 text-3xl font-bold text-gray-800 md:text-4xl">{KPI_NAME}</h1>
          {report && (
            <p className="mb-6 text-lg text-gray-600">
              <span className="font-semibold text-emerald-700">{report.area.title}</span>
              {report.area.subtitle && <span className="text-gray-500"> · {report.area.subtitle}</span>}
            </p>
          )}

          {report && (
            <div className="flex flex-col gap-4 md:flex-row md:items-center md:gap-8">
              {years.slice(0, -1).map((y) => (
                <div key={y} className="contents">
                  <div>
                    <div className="text-sm text-gray-500">ปี {y}</div>
                    <div className="text-2xl font-bold text-gray-700 md:text-3xl">
                      {num(T(y).kpi_value)} <span className="text-base font-normal text-gray-500">บาท</span>
                    </div>
                  </div>
                  <div className="hidden text-3xl text-gray-300 md:block">→</div>
                </div>
              ))}
              <div>
                <div className="text-sm text-gray-500">ปี {curYear}</div>
                <div className="bg-gradient-to-r from-emerald-600 to-teal-500 bg-clip-text text-4xl font-bold text-transparent md:text-5xl">
                  {num(cur.kpi_value)} <span className="text-base font-normal text-gray-500">บาท</span>
                </div>
              </div>
              {prevYear && (
                <div>
                  <Change prev={prev.kpi_value} cur={cur.kpi_value} size="lg" />
                  <div className="mt-1 text-sm text-gray-500">
                    {diff >= 0 ? 'เพิ่มขึ้น' : 'ลดลง'} {num(Math.abs(diff))} บาท จากปี {prevYear}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      <div className="mx-auto max-w-7xl px-4 py-8">
        <KpiDataBar
          compare={{
            all: availableYears(),
            selected: years,
            defaultYears: availableYears().slice(-COMPARE_YEARS),
            custom: chosenYears.length >= 2,
          }}
          compareAction={selectYears}
          years={dataOptions(sets, prefs)}
          fetching={fetchInProgress()}
          roundText={roundText()}
          selectAction={selectFile}
          canFetch={allowed(viewer, 'fetch')}
          loggedIn={Boolean(viewer)}
          checkAction={checkFetch}
          fetchAction={fetchNow}
        />
        {sets.some((s) => s.pending) && (
          <div className="mb-6 rounded-2xl border border-amber-200 bg-amber-50 px-5 py-3 text-sm text-amber-800">
            กำลังเตรียมไฟล์ที่เลือก ({sets.filter((s) => s.pending).map((s) => s.pending).join(', ')}) ประมาณ 1 นาที —
            ระหว่างนี้แสดงผลจาก {sets.filter((s) => s.pending).map((s) => s.file).join(', ')} ไปก่อน รีเฟรชหน้านี้ภายหลัง
          </div>
        )}
        <div className="mb-8">
          <KpiFilter
            key={JSON.stringify(q)}
            initial={q}
            options={options}
            types={types}
            defaultHosp={DEFAULT_HOSPCODE}
          />
        </div>

        {missing && (
          <div className="card p-8 text-center text-gray-600">กรุณาเลือก{missing} แล้วกด “แสดงผล”</div>
        )}
        {!missing && !report && (
          <div className="card p-8 text-center text-gray-600">
            ไม่พบข้อมูลของ
            {q.view === 'hosp' ? (
              <>
                หน่วยบริการรหัส <span className="mono font-semibold">{q.hosp}</span>
              </>
            ) : (
              'พื้นที่ที่เลือก'
            )}{' '}
            ในปีงบประมาณ {years.join(' / ')}
            <div className="mt-1 text-sm text-gray-500">
              (หน่วยบริการในเขตสุขภาพที่ {EXCLUDED_ZONES.join(', ')} และที่ไม่พบเขตสุขภาพ ไม่นำมาคำนวณ)
            </div>
          </div>
        )}

        {report && (
          <>
            <div className="mb-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {years.map((y) => {
                const b = before(y);
                const d = (T(y).kpi_value || 0) - (T(b).kpi_value || 0);
                return (
                  <StatCard
                    key={y}
                    label={`มูลค่ายาสมุนไพร ปี ${y}`}
                    value={num(T(y).kpi_value)}
                    unit="บาท"
                    accent={y === curYear ? 'text-emerald-600' : undefined}
                    note={`${million(T(y).kpi_value)} ล้านบาท`}
                  >
                    {b && (
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-gray-500">
                        <Change prev={T(b).kpi_value} cur={T(y).kpi_value} />
                        {d >= 0 ? '+' : '−'}
                        {num(Math.abs(d))} บาท จากปี {b}
                      </div>
                    )}
                  </StatCard>
                );
              })}
              <StatCard
                label="จำนวนครั้งที่จ่ายยา UC (กลุ่มที่คิดมูลค่า)"
                value={num(cur.matched_vs_uc)}
                unit="ครั้ง"
                note={
                  q.view === 'hosp'
                    ? `ปี ${curYear}`
                    : `ปี ${curYear} · หน่วยบริการ ${num(cur.hosp_count)} แห่ง`
                }
              >
                {years.slice(0, -1).map((y) => (
                  <div key={y} className="mt-1 flex items-center gap-2 text-xs text-gray-500">
                    ปี {y}: {num(T(y).matched_vs_uc)}
                    {y === prevYear && <Change prev={prev.matched_vs_uc} cur={cur.matched_vs_uc} />}
                  </div>
                ))}
              </StatCard>
            </div>

            {q.view === 'hosp' ? (
              <HospDrugs drugs={report.children.filter((d) => d.in24)} q={q} years={years} />
            ) : q.view === 'country_province' ? (
              <>
                <ProvinceRank report={report} q={q} years={years} />
                <div className="mt-6">
                  <TopGroups items={report.topGroups} q={q} years={years} />
                </div>
              </>
            ) : (
              <div className="grid gap-6 lg:grid-cols-3">
                <ChildrenTable report={report} q={q} years={years} />
                <TopGroups items={report.topGroups} q={q} years={years} />
              </div>
            )}

            {snap && <SnapshotCompare snap={snap} data={snapData} q={q} />}

            {/* ต่อจากการเปรียบเทียบ 2 ช่วงเวลา: เทียบ 2 ปีแบบค่าเฉลี่ย */}
            <KpiPace report={report} q={q} sets={sets} />

            <KpiTargets q={q} sets={sets} />

            <KpiCodeErrors
              data={codeErrors}
              years={years}
              childLabel={VIEWS[q.view].childLabel}
              childHref={(key) => childHref(q, VIEWS[q.view].child, key)}
              detailQuery={q}
              filename={kpiFile(q, 'code_errors')}
            />

            <NotFound24 items={report.notFound24} q={q} years={years} />

            {q.view === 'hosp' && report.area.hosp && <HospLinks h={report.area.hosp} />}
          </>
        )}

        <div className="mt-8 rounded-2xl border border-emerald-100 bg-emerald-50/50 p-5 text-sm text-gray-600">
          <div className="mb-1 font-semibold text-emerald-800">วิธีคำนวณ</div>
          <ul className="list-inside list-disc space-y-1">
            <li>ล้างรหัส didstd ให้เหลือแต่ตัวเลข แล้วใช้ 11 หลักแรกหากลุ่มยาใน herbal_drug_master_11</li>
            <li>มูลค่ายาสมุนไพร = จำนวนครั้ง UC (vs_uc) × ราคาต่อ course ของกลุ่มยา — {NOT_IN_GROUP} คิดเป็น 0 บาท</li>
            <li>ร้อยละการเปลี่ยนแปลง = (ปีหลัง − ปีก่อน) ÷ ปีก่อน × 100 — เทียบกับปีก่อนหน้าทีละคู่ปี</li>
            <li>
              ไม่นำมาคำนวณ: หน่วยบริการในเขตสุขภาพที่ {EXCLUDED_ZONES.join(', ')} และหน่วยบริการที่ไม่พบเขตสุขภาพ
            </li>
            <li>
              รหัส 24 หลักและรหัสที่มาของยา ตรวจกับไฟล์รหัสยาแผนไทย 24 หลัก (กรมการแพทย์แผนไทยฯ) —
              รหัสที่ไม่พบยังคิดมูลค่าตามกลุ่ม 11 หลักตามปกติ
            </li>
            <li>อัตรารหัสยาที่ผิดพลาด = จำนวนที่รหัสไม่พบในไฟล์รหัสยาแผนไทย 24 หลัก ÷ จำนวนทั้งหมด × 100 (นับตามรายการยา รหัสยา และครั้งที่จ่าย UC)</li>
            {sets.map(({ year, dataset: f }) => (
              <li key={year}>
                ปี {year}: {f.file} · {num(f.rows)} แถว · ข้อมูลล่าสุด {formatDateCom(f.max_date_com)}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </>
  );
}

// ลิงก์ไปดูภาพรวมพื้นที่ของหน่วยบริการ
function HospLinks({ h }) {
  const links = [
    h.district_code && { label: `ภาพรวมอำเภอ${h.district}`, href: kpiHref({ view: 'district', province: h.province_code, district: h.district_code }) },
    h.province_code && { label: `ภาพรวมจังหวัด${h.province}`, href: kpiHref({ view: 'province', province: h.province_code }) },
    h.health_zone && { label: `ภาพรวมเขตสุขภาพที่ ${Number(h.health_zone)}`, href: kpiHref({ view: 'zone', zone: h.health_zone }) },
  ].filter(Boolean);
  return (
    <div className="mt-6 flex flex-wrap gap-2 text-sm">
      {links.map((l) => (
        <Link key={l.href} href={l.href} className="rounded-xl border border-emerald-200 px-3 py-1.5 text-emerald-700 hover:bg-emerald-50">
          {l.label} →
        </Link>
      ))}
    </div>
  );
}

// ลิงก์เมื่อกดแถวย่อย → เปลี่ยนรูปแบบการแสดงผลเป็นระดับถัดไป
function childHref(q, child, key) {
  const type = q.type;
  if (child === 'zone') return key ? kpiHref({ view: 'zone', zone: key, type }) : null;
  if (child === 'province') return key ? kpiHref({ view: 'province', province: key, type }) : null;
  if (child === 'district') return key ? kpiHref({ view: 'district', province: q.province, district: key, type }) : null;
  return kpiHref({ view: 'hosp', hosp: key });
}

// หัวคอลัมน์ "เปลี่ยนแปลง" ของแต่ละคู่ปี — มีคู่เดียวใช้คำว่า "เปลี่ยนแปลง" เฉย ๆ
const changeLabel = (pairs, [a, b]) => (pairs.length > 1 ? `เปลี่ยนแปลง ${a}→${b}` : 'เปลี่ยนแปลง');

function ChildrenTable({ report, q, years }) {
  const V = VIEWS[q.view];
  const curYear = years[years.length - 1];
  const pairs = yearPairs(years);
  const val = (c, y) => c.byYear[y]?.kpi_value || 0;
  const newestFirst = [...years].reverse();
  const rows = [...report.children].sort((a, b) => {
    for (const y of newestFirst) if (val(b, y) !== val(a, y)) return val(b, y) - val(a, y);
    return 0;
  });
  const max = Math.max(...rows.flatMap((c) => years.map((y) => val(c, y))), 0);
  const hospLevel = V.child === 'hosp';
  const total = (y) => report.totals[y] || {};
  return (
    <section className="card overflow-hidden lg:col-span-2">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 px-6 py-4">
        <h2 className="text-lg font-bold text-gray-800">
          แยกตาม{V.childLabel} ({rows.length})
        </h2>
        <ExcelButton tables={[{ id: 'kpi-children', name: `แยกตาม${V.childLabel}` }]} filename={kpiFile(q, 'children')} />
      </div>
      <div className="overflow-x-auto">
        <table id="kpi-children" className="w-full text-sm">
          <thead className="bg-gradient-to-r from-emerald-50 to-teal-50 text-left text-emerald-900">
            <tr>
              <th className="px-4 py-3 font-semibold">#</th>
              <th className="px-4 py-3 font-semibold">{V.childLabel}</th>
              {years.map((y) => (
                <th key={y} className={`whitespace-nowrap px-4 py-3 text-right font-semibold ${y === curYear ? 'min-w-40' : ''}`}>
                  ปี {y} (บาท)
                </th>
              ))}
              {pairs.map((p) => (
                <th key={p.join()} className="whitespace-nowrap px-4 py-3 text-right font-semibold">
                  {changeLabel(pairs, p)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {rows.map((c, i) => {
              const href = childHref(q, V.child, c.key);
              return (
                <tr key={c.key || '-'} className="hover:bg-emerald-50/50">
                  <td className="px-4 py-3 text-gray-400">{i + 1}</td>
                  <td className="px-4 py-3">
                    {href ? (
                      <Link href={href} className="font-semibold text-gray-800 hover:text-emerald-600">
                        {c.label}
                      </Link>
                    ) : (
                      <span className="font-semibold text-gray-500">{c.label}</span>
                    )}
                    <div className="text-xs text-gray-500">
                      {hospLevel ? (
                        <>
                          <span className="mono">{c.key}</span> · {c.type_name || 'ไม่ระบุประเภท'}
                        </>
                      ) : (
                        `${num(newestFirst.map((y) => c.byYear[y]?.hosp_count).find((n) => n != null))} หน่วยบริการ`
                      )}
                    </div>
                  </td>
                  {years.map((y) =>
                    y === curYear ? (
                      <td key={y} className="px-4 py-3 text-right">
                        <div className="font-semibold text-gray-800">{num(val(c, y))}</div>
                        <ShareBar value={val(c, y)} max={max} />
                      </td>
                    ) : (
                      <td key={y} className="px-4 py-3 text-right">
                        <div className="text-gray-600">{num(val(c, y))}</div>
                        <ShareBar value={val(c, y)} max={max} tone="gray" />
                      </td>
                    )
                  )}
                  {pairs.map(([a, b]) => (
                    <td key={`${a}-${b}`} className="px-4 py-3 text-right">
                      <Change prev={val(c, a)} cur={val(c, b)} />
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
          <tfoot className="border-t-2 border-emerald-200 bg-emerald-50/70 font-bold text-gray-800">
            <tr>
              <td className="px-4 py-3" />
              <td className="px-4 py-3">
                รวมทั้งหมด
                <div className="text-xs font-normal text-gray-500">
                  {hospLevel
                    ? `${num(rows.length)} หน่วยบริการ`
                    : `${num(newestFirst.map((y) => total(y).hosp_count).find((n) => n != null))} หน่วยบริการ`}
                </div>
              </td>
              {years.map((y) => (
                <td key={y} className={`whitespace-nowrap px-4 py-3 text-right ${y === curYear ? 'text-emerald-700' : ''}`}>
                  {num(total(y).kpi_value)}
                </td>
              ))}
              {pairs.map(([a, b]) => (
                <td key={`${a}-${b}`} className="px-4 py-3 text-right">
                  <Change prev={total(a).kpi_value} cur={total(b).kpi_value} />
                </td>
              ))}
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  );
}

// ภาพรวมประเทศ (จังหวัด): เรียงจังหวัดจากมูลค่ายาสมุนไพรปีล่าสุดมากไปน้อย พร้อมเขตสุขภาพและสัดส่วนของประเทศ
function ProvinceRank({ report, q, years }) {
  const curYear = years[years.length - 1];
  const pairs = yearPairs(years);
  const val = (c, y) => c.byYear[y]?.kpi_value || 0;
  const newestFirst = [...years].reverse();
  const rows = [...report.children].sort((a, b) => {
    for (const y of newestFirst) if (val(b, y) !== val(a, y)) return val(b, y) - val(a, y);
    return String(a.name).localeCompare(String(b.name), 'th');
  });
  if (!rows.length) return null;
  const max = Math.max(...rows.flatMap((c) => years.map((y) => val(c, y))), 0);
  const total = (y) => report.totals[y] || {};
  const share = (v) => (total(curYear).kpi_value ? (v / total(curYear).kpi_value) * 100 : null);
  return (
    <section className="card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 px-6 py-4">
        <div>
          <h2 className="text-lg font-bold text-gray-800">แยกตามจังหวัด — เรียงตามมูลค่ายาสมุนไพร ({num(rows.length)} จังหวัด)</h2>
          <p className="text-xs text-gray-500">เรียงจากมูลค่าปี {curYear} มากที่สุดไปน้อยที่สุด · สัดส่วน = มูลค่าของจังหวัด ÷ มูลค่าทั้งประเทศ ปี {curYear}</p>
        </div>
        <ExcelButton tables={[{ id: 'kpi-provinces', name: 'เรียงจังหวัด' }]} filename={kpiFile(q, 'provinces')} />
      </div>
      <div className="max-h-[40rem] overflow-auto">
        <table id="kpi-provinces" className="w-full min-w-[52rem] text-sm">
          <thead className="sticky top-0 z-10 bg-gradient-to-r from-emerald-50 to-teal-50 text-left text-emerald-900">
            <tr>
              <th className="w-16 px-4 py-3 font-semibold">อันดับ</th>
              <th className="min-w-[12rem] px-4 py-3 font-semibold">จังหวัด</th>
              <th className="w-28 whitespace-nowrap px-4 py-3 font-semibold">เขตสุขภาพ</th>
              {years.map((y) => (
                <th key={y} className={`whitespace-nowrap px-4 py-3 text-right font-semibold ${y === curYear ? 'min-w-44' : ''}`}>
                  ปี {y} (บาท)
                </th>
              ))}
              {pairs.map((p) => (
                <th key={p.join()} className="whitespace-nowrap px-4 py-3 text-right font-semibold">
                  {changeLabel(pairs, p)}
                </th>
              ))}
              <th className="whitespace-nowrap px-4 py-3 text-right font-semibold">สัดส่วน ปี {curYear}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {rows.map((c, i) => {
              const href = childHref(q, 'province', c.key);
              const sh = share(val(c, curYear));
              return (
                <tr key={c.key || '-'} className="hover:bg-emerald-50/50">
                  <td className={`px-4 py-3 font-semibold ${i < 3 ? 'text-amber-600' : 'text-gray-400'}`}>{i + 1}</td>
                  <td className="px-4 py-3">
                    {href ? (
                      <Link href={href} className="font-semibold text-gray-800 hover:text-emerald-600">
                        {c.name || 'ไม่ระบุ'}
                      </Link>
                    ) : (
                      <span className="font-semibold text-gray-500">{c.name || 'ไม่ระบุ'}</span>
                    )}
                    <div className="text-xs text-gray-500">{num(newestFirst.map((y) => c.byYear[y]?.hosp_count).find((n) => n != null))} หน่วยบริการ</div>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-gray-600">{c.zone ? `เขต ${Number(c.zone)}` : '-'}</td>
                  {years.map((y) => (
                    <td key={y} className="px-4 py-3 text-right">
                      <div className={y === curYear ? 'font-semibold text-gray-800' : 'text-gray-600'}>{num(val(c, y))}</div>
                      <ShareBar value={val(c, y)} max={max} tone={y === curYear ? 'emerald' : 'gray'} />
                    </td>
                  ))}
                  {pairs.map(([a, b]) => (
                    <td key={`${a}-${b}`} className="px-4 py-3 text-right">
                      <Change prev={val(c, a)} cur={val(c, b)} />
                    </td>
                  ))}
                  <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-gray-700">{sh == null ? '-' : `${sh.toFixed(2)}%`}</td>
                </tr>
              );
            })}
          </tbody>
          <tfoot className="sticky bottom-0 border-t-2 border-emerald-200 bg-emerald-50 font-bold text-gray-800">
            <tr>
              <td className="px-4 py-3" colSpan={3}>
                รวมทั้งประเทศ ({num(rows.length)} จังหวัด)
              </td>
              {years.map((y) => (
                <td key={y} className={`whitespace-nowrap px-4 py-3 text-right ${y === curYear ? 'text-emerald-700' : ''}`}>
                  {num(total(y).kpi_value)}
                </td>
              ))}
              {pairs.map(([a, b]) => (
                <td key={`${a}-${b}`} className="px-4 py-3 text-right">
                  <Change prev={total(a).kpi_value} cur={total(b).kpi_value} />
                </td>
              ))}
              <td className="whitespace-nowrap px-4 py-3 text-right">{total(curYear).kpi_value ? '100.00%' : '-'}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  );
}

// วันเวลาของไฟล์ เช่น 27/10/69 22:07 น.
// ผลต่างแบบมีเครื่องหมาย เช่น +1,234 / −56 / 0
const signed = (d) => `${d > 0 ? '+' : d < 0 ? '−' : ''}${num(Math.abs(d))}`;

const fileWhen = (f) => `${f.stamp.replace(/-/g, '/')}${f.time ? ` ${f.time} น.` : ''}`;

// เปรียบเทียบ 2 ช่วงเวลาในปีเดียวกัน — เลือกไฟล์ 2 ไฟล์ (ก = ช่วงก่อน, ข = ช่วงหลัง)
function SnapshotCompare({ snap, data, q }) {
  const [A, B] = snap.sets;
  const isHosp = q.view === 'hosp';
  const V = VIEWS[q.view];
  const uc = isHosp ? 'vs_uc' : 'matched_vs_uc';
  const imported = new Set(getDatasets().map((d) => d.file));
  const years = snapshotYears();
  const stale = A.meta?.fetchYear && A.meta.fetchYear !== snap.year;
  const get = (r, k, f) => r.byYear[k]?.[f] || 0;
  const rows = data
    ? [...data.children].sort((x, y) => get(y, 'b', 'kpi_value') - get(x, 'b', 'kpi_value') || get(y, 'a', 'kpi_value') - get(x, 'a', 'kpi_value'))
    : [];
  const sums = { a: data?.totals.a || {}, b: data?.totals.b || {} };
  const diff = (sums.b.kpi_value || 0) - (sums.a.kpi_value || 0);
  const label = (c) => (isHosp ? c.drug_name || c.full_name || NOT_IN_GROUP : c.label);
  const select = 'w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm focus:border-emerald-400 focus:outline-none';

  return (
    <section id="snapshot" className="card mt-6 scroll-mt-24 overflow-hidden border border-sky-200">
      <div className="border-b border-sky-100 bg-sky-50/60 px-6 py-4">
        <h2 className="text-lg font-bold text-sky-900">เปรียบเทียบ 2 ช่วงเวลา ปี {snap.year}</h2>
        <p className="text-xs text-sky-800">
          เลือกไฟล์ข้อมูล 2 รอบที่ดึงจาก opendata ของปีเดียวกัน เพื่อดูว่าผลงานเปลี่ยนไปเท่าไรระหว่างช่วงเวลา ({V.label})
        </p>
        <form method="get" action="/kpi#snapshot" className="mt-3 grid gap-3 md:grid-cols-[auto_1fr_1fr_auto] md:items-end">
          {Object.entries(q)
            .filter(([, v]) => v)
            .map(([k, v]) => (
              <input key={k} type="hidden" name={k} value={v} />
            ))}
          <label className="text-sm">
            <span className="mb-1 block text-xs font-semibold text-gray-600">ปีงบประมาณ</span>
            <select name="sy" defaultValue={snap.year} className={select}>
              {years.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </label>
          {[
            ['sa', 'ช่วงก่อน (ก)', A],
            ['sb', 'ช่วงหลัง (ข)', B],
          ].map(([name, text, s]) => (
            <label key={name} className="min-w-0 text-sm">
              <span className="mb-1 block text-xs font-semibold text-gray-600">{text}</span>
              <select name={name} defaultValue={s.file} className={select}>
                {snap.files.map((f) => (
                  <option key={f.name} value={f.name}>
                    {fileLabel(f, snap.year, imported)}
                  </option>
                ))}
              </select>
            </label>
          ))}
          <button type="submit" className="btn-primary whitespace-nowrap">
            เปรียบเทียบ
          </button>
        </form>
        {stale && (
          <p className="mt-2 text-xs text-amber-800">
            ไฟล์ปี {snap.year} ยังเป็นข้อมูลปี {A.meta.fetchYear} จาก opendata (ยังไม่มีข้อมูลปี {snap.year}) — ตัวเลขจึงยังไม่ใช่ผลงานจริงของปี {snap.year}
          </p>
        )}
      </div>

      {!data ? (
        <div className="px-6 py-8 text-center text-sm text-amber-800">
          กำลังเตรียมไฟล์ {snap.pending.join(', ')} ประมาณ 1 นาที — รีเฟรชหน้านี้ภายหลัง
        </div>
      ) : (
        <>
          <div className="grid gap-4 px-6 py-5 sm:grid-cols-3">
            {[
              ['ก', A],
              ['ข', B],
            ].map(([t, s], i) => (
              <div key={t} className="rounded-2xl border border-gray-100 bg-white p-4">
                <div className="text-xs text-gray-500">
                  ช่วง{t}: {fileWhen(s.meta)} · ข้อมูลถึง {formatDateCom(s.dataset.max_date_com)}
                </div>
                <div className={`text-2xl font-bold ${i ? 'text-sky-700' : 'text-gray-700'}`}>
                  {num(sums[s.year].kpi_value)} <span className="text-sm font-medium text-gray-500">บาท</span>
                </div>
                <div className="text-xs text-gray-500">ครั้ง UC {num(sums[s.year][uc])}</div>
              </div>
            ))}
            <div className="rounded-2xl border border-sky-100 bg-sky-50 p-4">
              <div className="text-xs text-gray-500">ผลต่าง ข − ก</div>
              <div className={`text-2xl font-bold ${diff > 0 ? 'text-emerald-700' : diff < 0 ? 'text-rose-700' : 'text-gray-600'}`}>
                {signed(diff)} <span className="text-sm font-medium text-gray-500">บาท</span>
              </div>
              <Change prev={sums.a.kpi_value} cur={sums.b.kpi_value} />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-gray-100 px-6 py-3">
            <div className="text-sm font-semibold text-gray-700">
              แยกตาม{isHosp ? 'รายการยา (รหัส 24 หลัก)' : V.childLabel} ({num(rows.length)})
            </div>
            <ExcelButton tables={[{ id: 'kpi-snapshot', name: `เทียบ 2 ช่วงเวลา ${snap.year}` }]} filename={kpiFile(q, `snapshot_${snap.year}`)} />
          </div>
          <div className="max-h-[36rem] overflow-auto">
            <table id="kpi-snapshot" className="w-full text-sm">
              <thead className="sticky top-0 bg-sky-50 text-left text-sky-900">
                <tr>
                  <th className="px-4 py-3 font-semibold">#</th>
                  <th className="min-w-[10rem] px-4 py-3 font-semibold">{isHosp ? 'รายการยา' : V.childLabel}</th>
                  <th className="whitespace-nowrap px-4 py-3 text-right font-semibold">ครั้ง UC ก</th>
                  <th className="whitespace-nowrap px-4 py-3 text-right font-semibold">ครั้ง UC ข</th>
                  <th className="whitespace-nowrap px-4 py-3 text-right font-semibold">มูลค่า ก (บาท)</th>
                  <th className="whitespace-nowrap px-4 py-3 text-right font-semibold">มูลค่า ข (บาท)</th>
                  <th className="whitespace-nowrap px-4 py-3 text-right font-semibold">ผลต่าง (บาท)</th>
                  <th className="whitespace-nowrap px-4 py-3 text-right font-semibold">เปลี่ยนแปลง</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {rows.map((c, i) => {
                  const d = get(c, 'b', 'kpi_value') - get(c, 'a', 'kpi_value');
                  return (
                    <tr key={c.key ?? c.code24 ?? i} className="hover:bg-sky-50/40">
                      <td className="px-4 py-2 text-gray-400">{i + 1}</td>
                      <td className="px-4 py-2">
                        <div className="font-semibold text-gray-800">{label(c)}</div>
                        {isHosp && <div className="mono text-xs text-gray-500">{c.code24 || '(ว่าง)'}</div>}
                      </td>
                      <td className="px-4 py-2 text-right">{num(get(c, 'a', uc))}</td>
                      <td className="px-4 py-2 text-right">{num(get(c, 'b', uc))}</td>
                      <td className="px-4 py-2 text-right">{num(get(c, 'a', 'kpi_value'))}</td>
                      <td className="px-4 py-2 text-right font-semibold">{num(get(c, 'b', 'kpi_value'))}</td>
                      <td className={`whitespace-nowrap px-4 py-2 text-right ${d > 0 ? 'text-emerald-700' : d < 0 ? 'text-rose-700' : 'text-gray-500'}`}>
                        {signed(d)}
                      </td>
                      <td className="px-4 py-2 text-right">
                        <Change prev={get(c, 'a', 'kpi_value')} cur={get(c, 'b', 'kpi_value')} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot className="sticky bottom-0 border-t-2 border-sky-200 bg-sky-50 font-bold text-gray-800">
                <tr>
                  <td className="px-4 py-3" colSpan={2}>
                    รวมทั้งหมด ({num(rows.length)})
                  </td>
                  <td className="px-4 py-3 text-right">{num(sums.a[uc])}</td>
                  <td className="px-4 py-3 text-right">{num(sums.b[uc])}</td>
                  <td className="px-4 py-3 text-right">{num(sums.a.kpi_value)}</td>
                  <td className="px-4 py-3 text-right">{num(sums.b.kpi_value)}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-right">{signed(diff)}</td>
                  <td className="px-4 py-3 text-right">
                    <Change prev={sums.a.kpi_value} cur={sums.b.kpi_value} />
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </>
      )}
    </section>
  );
}

// แถวรวมท้ายตารางยา (รวมเฉพาะแถวในตารางนั้น)
function DrugTotalRow({ label, sums, years, before, showChange = true, showValue = true, sticky = false }) {
  const g = (y, f) => sums[y]?.[f] || 0;
  const curYear = years[years.length - 1];
  return (
    <tfoot className={`border-t-2 border-emerald-200 bg-emerald-50 font-bold text-gray-800 ${sticky ? 'sticky bottom-0' : ''}`}>
      <tr>
        <td className="px-4 py-3" colSpan={before}>
          {label}
        </td>
        {years.map((y) => (
          <td key={y} className="px-4 py-3 text-right">
            {num(g(y, 'vs_uc'))}
          </td>
        ))}
        {showValue &&
          years.map((y) => (
            <td key={y} className={`whitespace-nowrap px-4 py-3 text-right ${y === curYear ? 'text-emerald-700' : ''}`}>
              {num(g(y, 'kpi_value'))}
            </td>
          ))}
        {showChange &&
          yearPairs(years).map(([a, b]) => (
            <td key={`${a}-${b}`} className="px-4 py-3 text-right">
              <Change prev={g(a, 'kpi_value')} cur={g(b, 'kpi_value')} />
            </td>
          ))}
      </tr>
    </tfoot>
  );
}

function TopGroups({ items, q, years }) {
  const curYear = years[years.length - 1];
  const prevYear = years.length > 1 ? years[years.length - 2] : null;
  const val = (d, y) => d.byYear[y]?.kpi_value || 0;
  const sorted = [...items].sort((a, b) => val(b, curYear) - val(a, curYear));
  const top = sorted.slice(0, 10);
  const max = Math.max(...top.map((d) => val(d, curYear)), 0);
  // Excel ใส่ทุกกลุ่มยา (บนหน้าแสดง 10 อันดับ)
  const sheet = [
    ['อันดับ', 'กลุ่มยา 11 หลัก', 'ชื่อกลุ่มยา', 'ราคา/course', ...years.flatMap((y) => [`ครั้ง UC ${y}`, `มูลค่า ${y} (บาท)`])],
    ...sorted.map((d, i) => [
      i + 1,
      d.code11,
      d.full_name,
      d.price,
      ...years.flatMap((y) => [d.byYear[y]?.vs_uc || 0, d.byYear[y]?.kpi_value || 0]),
    ]),
  ];
  return (
    <section className="card p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold text-gray-800">10 กลุ่มยามูลค่าสูงสุด ปี {curYear}</h2>
        <ExcelButton sheets={[{ name: 'กลุ่มยา', rows: sheet }]} filename={kpiFile(q, 'drug_groups')} label="Excel ทุกกลุ่ม" />
      </div>
      <ol className="space-y-4">
        {top.map((d, i) => (
          <li key={d.code11}>
            <div className="mb-1 flex items-baseline justify-between gap-2 text-sm">
              <span className="font-semibold text-gray-800">
                {i + 1}. {d.full_name}
              </span>
              <span className="whitespace-nowrap text-emerald-700">{num(val(d, curYear))} บาท</span>
            </div>
            <ShareBar value={val(d, curYear)} max={max} />
            <div className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-gray-500">
              <span className="mono">{d.code11}</span>
              {years.slice(0, -1).map((y) => (
                <span key={y}>· ปี {y}: {num(val(d, y))} บาท</span>
              ))}
              {prevYear && <Change prev={val(d, prevYear)} cur={val(d, curYear)} />}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

function Code24({ d }) {
  return (
    <>
      <div className="mono text-gray-800">{d.code24 || '(ว่าง)'}</div>
      {d.didstd && d.didstd !== d.code24 && (
        <div className="mono text-xs text-amber-700" title="รหัสที่หน่วยบริการส่งมา ก่อนล้างอักขระ">
          ส่งมา: {d.didstd}
        </div>
      )}
    </>
  );
}

function HospDrugs({ drugs, q, years }) {
  const curYear = years[years.length - 1];
  const pairs = yearPairs(years);
  const get = (d, y, f) => d.byYear[y]?.[f] || 0;
  const rows = [...drugs].sort(
    (a, b) =>
      (a.price === null) - (b.price === null) ||
      get(b, curYear, 'kpi_value') - get(a, curYear, 'kpi_value') ||
      get(b, curYear, 'vs_uc') - get(a, curYear, 'vs_uc')
  );
  return (
    <section className="card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 px-6 py-4">
        <h2 className="text-lg font-bold text-gray-800">รายการยาที่จ่าย ({rows.length} รหัส 24 หลัก)</h2>
        <ExcelButton tables={[{ id: 'kpi-hosp-drugs', name: 'รายการยาที่จ่าย' }]} filename={kpiFile(q, 'drugs')} />
      </div>
      <div className="overflow-x-auto">
        <table id="kpi-hosp-drugs" className="w-full text-sm">
          <thead className="bg-gradient-to-r from-emerald-50 to-teal-50 text-left text-emerald-900">
            <tr>
              <th className="px-4 py-3 font-semibold">รหัส 24 หลัก</th>
              <th className="px-4 py-3 font-semibold">ชื่อยา</th>
              <th className="whitespace-nowrap px-4 py-3 text-center font-semibold">รหัสที่มาของยา</th>
              <th className="px-4 py-3 font-semibold">กลุ่มยา (11 หลัก)</th>
              {years.map((y) => (
                <th key={y} className="whitespace-nowrap px-4 py-3 text-right font-semibold">
                  ครั้ง UC {y}
                </th>
              ))}
              {years.map((y) => (
                <th key={y} className="whitespace-nowrap px-4 py-3 text-right font-semibold">
                  มูลค่า {y}
                </th>
              ))}
              {pairs.map((p) => (
                <th key={p.join()} className="whitespace-nowrap px-4 py-3 text-right font-semibold">
                  {changeLabel(pairs, p)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {rows.map((d) => {
              const unmatched = d.price === null;
              return (
                <tr key={d.code24} className={unmatched ? 'bg-gray-50 text-gray-500' : 'hover:bg-emerald-50/50'}>
                  <td className="px-4 py-3">
                    <Code24 d={d} />
                  </td>
                  <td className="px-4 py-3">{d.drug_name || '-'}</td>
                  <td className="mono px-4 py-3 text-center">{d.source_code || '-'}</td>
                  <td className="px-4 py-3">
                    <div className="font-semibold">{d.full_name || NOT_IN_GROUP}</div>
                    <div className="text-xs text-gray-500">
                      <span className="mono">{d.code11 || '-'}</span>
                      {!unmatched && ` · ${num(d.price)} บาท/course`}
                    </div>
                  </td>
                  {years.map((y) => (
                    <td key={y} className="px-4 py-3 text-right">
                      {num(get(d, y, 'vs_uc'))}
                    </td>
                  ))}
                  {years.map((y) => (
                    <td key={y} className={`whitespace-nowrap px-4 py-3 text-right ${y === curYear ? 'font-semibold' : ''}`}>
                      {num(get(d, y, 'kpi_value'))}
                    </td>
                  ))}
                  {pairs.map(([a, b]) => (
                    <td key={`${a}-${b}`} className="px-4 py-3 text-right">
                      {unmatched ? '-' : <Change prev={get(d, a, 'kpi_value')} cur={get(d, b, 'kpi_value')} />}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
          <DrugTotalRow
            label={`รวม (${num(rows.length)} รหัส)`}
            sums={sumByYear(rows, ['vs_uc', 'kpi_value'])}
            years={years}
            before={4}
          />
        </table>
      </div>
    </section>
  );
}

// รหัส 24 หลักที่ไม่พบในไฟล์รหัสยาแผนไทย 24 หลัก — แยกแสดงต่างหาก
function NotFound24({ items, q, years }) {
  const curYear = years[years.length - 1];
  const total = items.total ?? items.length;
  const isHosp = q.view === 'hosp';
  const get = (d, y, f) => d.byYear[y]?.[f] || 0;
  const xlsx = `/api/kpi/not-found-24?${new URLSearchParams(Object.entries(q).filter(([, v]) => v))}`;
  return (
    <section className="card mt-6 overflow-hidden border border-amber-200">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-100 bg-amber-50/60 px-6 py-4">
        <div>
          <h2 className="text-lg font-bold text-amber-900">รหัส 24 หลักที่ไม่พบข้อมูล ({num(total)} รหัส)</h2>
          <p className="text-xs text-amber-800">
            ไม่พบในไฟล์รหัสยาแผนไทย 24 หลัก จึงไม่มีชื่อยาและรหัสที่มาของยา
            {total > items.length && ` · แสดง ${num(items.length)} รหัสแรก (เรียงตามครั้ง UC ปี ${curYear})`}
          </p>
        </div>
        {total > 0 && (
          <ExcelButton href={xlsx} tone="amber" label="ดาวน์โหลด Excel ทั้งหมด" />
        )}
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
                    <Code24 d={d} />
                  </td>
                  <td className="px-4 py-2">
                    {d.price === null ? <span className="text-gray-400">{NOT_IN_GROUP}</span> : d.full_name}
                    <div className="mono text-xs text-gray-500">{d.code11 || '-'}</div>
                  </td>
                  {!isHosp && (
                    <td className="px-4 py-2 text-right">
                      {num(Math.max(...years.map((y) => get(d, y, 'hosp_count'))))}
                    </td>
                  )}
                  {years.map((y) => (
                    <td key={y} className="px-4 py-2 text-right">
                      {num(get(d, y, 'vs_uc'))}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
            <DrugTotalRow
              label={`รวมทั้งหมด (${num(total)} รหัส)`}
              sums={items.sums || sumByYear(items, ['vs_uc', 'kpi_value'])}
              years={years}
              before={isHosp ? 3 : 4}
              showChange={false}
              showValue={false}
              sticky
            />
          </table>
        </div>
      )}
    </section>
  );
}

// ผลงาน (มูลค่ายาสมุนไพร) ปีล่าสุดที่ยังไม่ครบปี เทียบกับค่าเฉลี่ยของปีก่อนในจำนวนวันเท่ากัน — แสดงทุกระดับพื้นที่
// ค่าเฉลี่ยปีก่อน = มูลค่าทั้งปี ÷ 365 × จำนวนวันที่ผ่านไปของปีล่าสุด (นับจาก 1 ต.ค.)
// แยกตามพื้นที่ย่อย (เขต / จังหวัด / อำเภอ / หน่วยบริการ) · ระดับหน่วยบริการ = หน่วยบริการนั้น 1 แถว
function KpiPace({ report, q, sets }) {
  const prevSet = sets[sets.length - 2];
  const curSet = sets[sets.length - 1];
  const e = curSet && elapsedDays(curSet);
  if (!prevSet || !e) return null;
  const [py, cy] = [prevSet.year, curSet.year];
  const V = VIEWS[q.view];
  const val = (byYear, y) => byYear?.[y]?.kpi_value || 0;
  const pace = (n) => (n / 365) * e.days;
  const rows = V.child
    ? [...report.children].sort((a, b) => val(b.byYear, cy) - val(a.byYear, cy) || val(b.byYear, py) - val(a.byYear, py))
    : [{ key: '', label: report.area.title, byYear: report.totals }];
  const head = 'whitespace-nowrap px-4 py-3 text-right font-semibold';
  const cells = (byYear, cls = 'px-4 py-2') => {
    const p = val(byYear, py);
    const c = val(byYear, cy);
    const d = c - pace(p);
    return (
      <>
        <td className={`${cls} text-right`}>{num(p)}</td>
        <td className={`${cls} text-right`}>{num(pace(p))}</td>
        <td className={`${cls} text-right font-semibold text-emerald-700`}>{num(c)}</td>
        <td className={`${cls} whitespace-nowrap text-right ${d < 0 ? 'text-rose-600' : 'text-emerald-700'}`}>
          {d > 0 ? '+' : ''}
          {num(d)}
        </td>
        <td className={`${cls} text-right`}>
          <Change prev={pace(p)} cur={c} />
        </td>
      </>
    );
  };
  return (
    <section className="card mt-6 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-emerald-100 bg-emerald-50/60 px-6 py-4">
        <div>
          <h2 className="text-lg font-bold text-gray-800">
            ผลงานปี {cy} เทียบกับค่าเฉลี่ยปี {py} ในช่วง {e.days} วันเท่ากัน
          </h2>
          <p className="text-xs text-gray-600">
            มูลค่ายาสมุนไพร (บาท) · ปี {cy} ข้อมูลถึง {e.asOf} = {e.days} วันนับจาก 1 ต.ค. · ค่าเฉลี่ยปี {py} = มูลค่าทั้งปี ÷ 365 × {e.days}{' '}
            วัน · ▲ = ผลงานปัจจุบันสูงกว่าค่าเฉลี่ย, ▼ = ต่ำกว่าค่าเฉลี่ย
          </p>
        </div>
        <ExcelButton tables={[{ id: 'kpi-pace', name: `เทียบค่าเฉลี่ย ${py}` }]} filename={kpiFile(q, 'pace')} />
      </div>
      <div className="max-h-[36rem] overflow-auto">
        <table id="kpi-pace" className="w-full text-sm">
          <thead className="sticky top-0 bg-emerald-50 text-left text-gray-700">
            <tr>
              <th className="px-4 py-3 font-semibold">#</th>
              <th className="px-4 py-3 font-semibold">{V.child ? V.childLabel : 'หน่วยบริการ'}</th>
              <th className={head}>มูลค่า {py} (ทั้งปี)</th>
              <th className={head}>ค่าเฉลี่ย {py} ({e.days} วัน)</th>
              <th className={head}>มูลค่า {cy} (ถึง {e.asOf})</th>
              <th className={head}>ส่วนต่างจากค่าเฉลี่ย</th>
              <th className={head}>เทียบค่าเฉลี่ย</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {rows.map((r, i) => (
              <tr key={r.key || i} className="hover:bg-emerald-50/40">
                <td className="px-4 py-2 text-gray-400">{i + 1}</td>
                <td className="px-4 py-2">
                  {V.child ? (
                    <Link href={childHref(q, V.child, r.key)} className="text-emerald-700 hover:underline">
                      {r.label}
                    </Link>
                  ) : (
                    r.label
                  )}
                </td>
                {cells(r.byYear)}
              </tr>
            ))}
          </tbody>
          {V.child && (
            <tfoot className="sticky bottom-0 border-t-2 border-emerald-200 bg-emerald-50 font-bold text-gray-800">
              <tr>
                <td className="px-4 py-3" colSpan={2}>
                  รวมทั้งหมด ({num(rows.length)} {V.childLabel})
                </td>
                {cells(report.totals, 'px-4 py-3')}
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </section>
  );
}

// ระดับของค่าเป้าหมายที่แสดงในแต่ละมุมมอง = พื้นที่ที่เลือก + ระดับถัดลงไป 1 ระดับ (เฉพาะพื้นที่ที่อยู่ในพื้นที่ที่เลือก)
// ประเทศ = ทุกเขต + ทุกจังหวัด · เขต = เขตนั้น + จังหวัดในเขต · จังหวัด = จังหวัดนั้น + อำเภอในจังหวัด
// อำเภอ = อำเภอนั้น + หน่วยบริการในอำเภอ · หน่วยบริการ = หน่วยบริการนั้น
const TARGET_VIEW_LEVELS = {
  country: ['zone'],
  country_province: ['province'],
  zone: ['zone', 'province'],
  province: ['province', 'district'],
  district: ['district', 'hosp'],
  hosp: ['hosp'],
};

// ผลงานปีล่าสุดเทียบค่าเป้าหมาย (รอบ 3 / 6 / 9 / 12 เดือน) แยกตารางตามระดับ: เขตสุขภาพ / จังหวัด / อำเภอ / หน่วยบริการ
// แต่ละพื้นที่มีค่าเป้าหมายของตัวเอง (ไม่ได้รวมจากระดับล่าง) — แสดงเฉพาะพื้นที่ที่มีค่าเป้าหมายที่อนุมัติแล้ว
function KpiTargets({ q, sets }) {
  const curSet = sets[sets.length - 1];
  if (!curSet) return null;
  const e = elapsedDays(curSet);
  const cy = curSet.year;
  const now = e && currentPeriod(e.days);
  const groups = TARGET_VIEW_LEVELS[q.view]
    .map((level) => {
      const targets = approvedTargets(cy, level);
      const values = getAreaValues(q, curSet.ds, level, targets.map((t) => t.code));
      const rows = targets
        .filter((t) => values[t.code])
        .map((t) => ({ ...t, ...values[t.code], name: values[t.code].name || t.area_name, value: values[t.code].kpi_value || 0 }))
        .sort((a, b) => b.value / (b.target_12m || 1) - a.value / (a.target_12m || 1));
      return { level, rows };
    })
    .filter((g) => g.rows.length);
  return (
    <section className="card mt-6 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-emerald-100 bg-emerald-50/60 px-6 py-4">
        <div>
          <h2 className="text-lg font-bold text-gray-800">ผลงานปี {cy} เทียบค่าเป้าหมาย</h2>
          <p className="text-xs text-gray-600">
            มูลค่ายาสมุนไพร (บาท){e && ` ถึง ${e.asOf} (${e.days} วัน)`} ÷ ค่าเป้าหมายสะสมที่ผู้ดูแลอนุมัติแล้ว × 100 · แยกตามระดับ เขตสุขภาพ /
            จังหวัด / อำเภอ / หน่วยบริการ (แต่ละพื้นที่มีค่าเป้าหมายของตัวเอง) · แถบสีเหลือง = รอบที่กำลังนับอยู่ —{' '}
            <Link href="/targets" className="text-emerald-700 hover:underline">
              กำหนดค่าเป้าหมาย (เข้าสู่ระบบด้วย ThaiD)
            </Link>
          </p>
        </div>
        {groups.length > 0 && (
          <ExcelButton
            tables={groups.map((g) => ({ id: `kpi-targets-${g.level}`, name: `เป้าหมาย${TARGET_LEVELS[g.level].label} ${cy}` }))}
            filename={kpiFile(q, 'targets')}
          />
        )}
      </div>
      {groups.length === 0 ? (
        <p className="px-6 py-6 text-sm text-gray-500">ยังไม่มีค่าเป้าหมายปี {cy} ที่อนุมัติแล้วในพื้นที่นี้</p>
      ) : (
        <div className="divide-y divide-emerald-100">
          {groups.map((g) => (
            <TargetLevelTable key={g.level} level={g.level} rows={g.rows} q={q} cy={cy} now={now} />
          ))}
        </div>
      )}
    </section>
  );
}

function TargetLevelTable({ level, rows, q, cy, now }) {
  const L = TARGET_LEVELS[level];
  const pct = (v, t) => (Number(t) > 0 ? (v / t) * 100 : null);
  const sum = (k) => rows.reduce((s, r) => s + Number(r[k] || 0), 0);
  // ผลรวมเป้าหมายของรอบที่บางพื้นที่ยังไม่ได้กำหนด (เช่น รอบ 9 เดือนของค่าที่อนุมัติก่อนมีรอบนี้) → "-" ไม่คิด %
  const sumTarget = (k) => (rows.some((r) => r[k] == null) ? null : sum(k));
  const head = 'whitespace-nowrap px-4 py-3 text-right font-semibold';
  const hl = (k) => (k === now ? 'bg-amber-50/60' : '');
  const cells = (r, cls = 'px-4 py-2') => (
    <>
      <td className={`${cls} whitespace-nowrap text-right font-semibold tabular-nums text-emerald-700`}>{num(r.value)}</td>
      {TARGET_PERIODS.map((p) => {
        const v = pct(r.value, r[p.key]);
        return [
          <td key={p.key} className={`${cls} whitespace-nowrap border-l border-gray-100 text-right tabular-nums ${hl(p.key)}`}>
            {r[p.key] == null ? '-' : num(r[p.key])}
          </td>,
          <td key={`${p.key}-pct`} className={`${cls} whitespace-nowrap text-right tabular-nums ${hl(p.key)}`}>
            {v === null ? '-' : <span className={v >= 100 ? 'font-semibold text-emerald-700' : 'text-gray-700'}>{v.toFixed(2)}%</span>}
          </td>,
        ];
      })}
    </>
  );
  return (
    <div>
      <h3 className="px-6 pb-1 pt-4 text-sm font-bold text-emerald-800">
        ระดับ{L.label} ({num(rows.length)} {{ hosp: 'แห่ง', zone: 'เขต', province: 'จังหวัด', district: 'อำเภอ' }[level]})
      </h3>
      <div className="max-h-[32rem] overflow-auto">
        <table id={`kpi-targets-${level}`} className="w-full min-w-[66rem] text-sm">
          <thead className="sticky top-0 bg-emerald-50 text-left text-gray-700">
            <tr>
              <th rowSpan={2} className="w-12 px-4 py-2 align-bottom font-semibold">#</th>
              <th rowSpan={2} className="min-w-[14rem] px-4 py-2 align-bottom font-semibold">{L.label}</th>
              <th rowSpan={2} className={`${head} align-bottom`}>
                มูลค่า {cy}
                <div className="text-xs font-normal text-gray-500">(บาท)</div>
              </th>
              {TARGET_PERIODS.map((p) => (
                <th
                  key={p.key}
                  colSpan={2}
                  className={`border-b border-l border-emerald-100 px-4 pb-1 pt-2 text-center font-semibold ${p.key === now ? 'bg-amber-100' : ''}`}
                >
                  {p.label}
                  {p.key === now && <span className="ml-1 text-xs font-normal text-amber-700">(รอบปัจจุบัน)</span>}
                </th>
              ))}
            </tr>
            <tr>
              {/* แถวหัวตารางที่ 2 ใน Excel: เว้น 3 คอลัมน์แรกให้ตรงกับข้อมูล */}
              <th className="hidden" colSpan={3}></th>
              {TARGET_PERIODS.map((p) => [
                <th key={p.key} className={`border-l border-emerald-100 ${head} pb-2 pt-1 ${p.key === now ? 'bg-amber-100' : ''}`} data-excel={`เป้าหมาย ${p.label}`}>
                  เป้าหมาย
                </th>,
                <th key={`${p.key}-pct`} className={`${head} pb-2 pt-1 ${p.key === now ? 'bg-amber-100' : ''}`} data-excel={`% ของเป้า ${p.label}`}>
                  % ของเป้า
                </th>,
              ])}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {rows.map((r, i) => (
              <tr key={r.code} className="hover:bg-emerald-50/40">
                <td className="px-4 py-2 text-gray-400">{i + 1}</td>
                <td className="px-4 py-2">
                  <Link href={level === 'district' ? kpiHref({ view: 'district', province: r.province, district: r.code }) : childHref(q, level, r.code)} className="text-emerald-700 hover:underline">
                    {r.name}
                  </Link>
                  {level === 'hosp' && <span className="mono ml-1 text-xs text-gray-500">{r.code}</span>}
                </td>
                {cells(r)}
              </tr>
            ))}
          </tbody>
          <tfoot className="sticky bottom-0 border-t-2 border-emerald-200 bg-emerald-50 font-bold text-gray-800">
            <tr>
              <td className="px-4 py-3" colSpan={2}>
                รวม ({num(rows.length)} {L.label})
              </td>
              {cells({ value: sum('value'), ...Object.fromEntries(TARGET_PERIODS.map((p) => [p.key, sumTarget(p.key)])) }, 'px-4 py-3')}
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}
