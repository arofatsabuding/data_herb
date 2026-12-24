import AreaReportPage from '@/components/AreaReportPage';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'รายงานยาสมุนไพร GMP — HERB Center' };

// รายงานกำหนดที่ lib/area-report.js (REPORTS.gmp)
export default function GmpPage({ searchParams }) {
  return <AreaReportPage reportKey="gmp" searchParams={searchParams} />;
}
