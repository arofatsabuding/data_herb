import AreaReportPage from '@/components/AreaReportPage';
import KpiCodeErrors from '@/components/KpiCodeErrors';
import NotFound24 from '@/components/NotFound24';
import { VIEWS, getCodeErrors, getNotFound24 } from '@/lib/kpi';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'ความถูกต้องของรหัสยา — HERB Center' };

// รายงานกำหนดที่ lib/area-report.js (REPORTS.accuracy) + อัตรารหัสยาที่ผิดพลาด และรหัส 24 หลักที่ไม่พบข้อมูล (ย้ายมาจาก /kpi)
function CodeErrorSections({ q, sets, years }) {
  const file = `accuracy_${q.view}_${q.hosp || q.district || q.province || q.zone || 'all'}_code_errors`;
  return (
    <>
      <div className="mb-6">
        <KpiCodeErrors data={getCodeErrors(q, sets)} years={years} childLabel={VIEWS[q.view].childLabel} detailQuery={q} filename={file} byCode />
      </div>
      <NotFound24 items={getNotFound24(q, sets)} q={q} years={years} />
    </>
  );
}

export default function AccuracyPage({ searchParams }) {
  return <AreaReportPage reportKey="accuracy" searchParams={searchParams} extra={(p) => <CodeErrorSections {...p} />} />;
}
