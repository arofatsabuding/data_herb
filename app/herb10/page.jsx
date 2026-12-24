import AreaReportPage from '@/components/AreaReportPage';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'ยาสมุนไพรไม่น้อยกว่า 10 รายการ — HERB Center' };

// รายงานกำหนดที่ lib/area-report.js (REPORTS.herb10)
export default function Herb10Page({ searchParams }) {
  return <AreaReportPage reportKey="herb10" searchParams={searchParams} />;
}
