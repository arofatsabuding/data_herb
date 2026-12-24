// คำนวณรายงานที่คนเปิดบ่อยรอไว้ล่วงหน้า (เก็บใน lib/memo.js) — ผู้ใช้คนแรกของวันจะได้ไม่ต้องรอ
// เรียกตอนเปิดเซิร์ฟเวอร์ (instrumentation.js) และหลังนำเข้าข้อมูลเสร็จ (lib/scheduler.js)
// ใช้ไฟล์/ปีค่าเริ่มต้น (ผู้ใช้ที่ไม่ได้เลือกเอง) · ภาพรวมประเทศ 2 แบบ + ทุกเขต + ทุกจังหวัด ของทุกเมนูรายงาน
// คืนการทำงานให้ request อื่นทุกรายการ (setImmediate) จึงไม่บล็อกผู้ใช้นานกว่ารายงาน 1 ชิ้น
// ปิดได้ด้วย WARM_CACHE=off · npm run dev ไม่ทำ (memo ปิดอยู่)
import { getStats } from './drugs';
import { REPORTS, getAreaReport, reportAvailable } from './area-report';
import {
  getAreaOptions,
  getCodeErrors,
  getCompareReport,
  getNotFound24,
  getOfficeTypes,
  getSnapshotCompare,
  kpiAvailable,
  resolveSets,
  resolveSnapshots,
} from './kpi';
import { memoEnabled, memoStats } from './memo';

const pause = () => new Promise((r) => setImmediate(r));

export async function warmCaches(reason = '') {
  if (!memoEnabled || process.env.WARM_CACHE === 'off') return;
  // กำลังทำอยู่ → ทำใหม่อีกรอบเมื่อเสร็จ (ข้อมูลอาจเปลี่ยนระหว่างนั้น)
  if (globalThis.__warming) {
    globalThis.__warmAgain = reason;
    return;
  }
  globalThis.__warming = true;
  const started = Date.now();
  try {
    try {
      getStats();
    } catch {
      // ยังไม่มี herb.db
    }
    if (!kpiAvailable()) return;
    const sets = resolveSets({}, []);
    if (!sets.length || sets.some((s) => s.pending)) return;
    const opts = getAreaOptions();
    getOfficeTypes();
    const snap = resolveSnapshots();
    const reports = Object.values(REPORTS).filter(reportAvailable);
    const areas = [
      { view: 'country' },
      { view: 'country_province' },
      ...opts.zones.map((z) => ({ view: 'zone', zone: z.code })),
      ...opts.provinces.map((p) => ({ view: 'province', province: p.code })),
    ];
    for (const a of areas) {
      const q = { zone: '', province: '', district: '', hosp: '', type: '', ...a };
      const jobs = [
        () => getCompareReport(q, sets),
        () => getCodeErrors(q, sets),
        () => getNotFound24(q, sets),
        () => getSnapshotCompare(q, snap),
        ...reports.map((R) => () => getAreaReport(R, q, sets)),
      ];
      for (const job of jobs) {
        job();
        await pause();
      }
    }
    console.log(`[cache] คำนวณรายงานรอไว้ ${areas.length} พื้นที่ (${reason}) ใช้เวลา ${Math.round((Date.now() - started) / 1000)} วินาที`, memoStats());
  } catch (err) {
    console.error('[cache] คำนวณรายงานรอไว้ไม่สำเร็จ', err);
  } finally {
    globalThis.__warming = false;
    const again = globalThis.__warmAgain;
    globalThis.__warmAgain = null;
    if (again) warmCaches(again);
  }
}
