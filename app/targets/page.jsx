import Link from 'next/link';
import LoginRequired from '@/components/LoginRequired';
import TargetForm from '@/components/TargetForm';
import TargetTable from '@/components/TargetTable';
import { allowed, currentUser } from '@/lib/auth';
import { getAreaOptions, kpiAvailable } from '@/lib/kpi';
import { approvedTargets, editableTarget, listMyTargets, targetYear } from '@/lib/targets';
import { saveTarget } from './actions';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'ค่าเป้าหมาย — HERB Center' };

// กรอกค่าเป้าหมายมูลค่ายาสมุนไพรของเขตสุขภาพ / จังหวัด / อำเภอ / หน่วยบริการ (ต้องเข้าสู่ระบบด้วย ThaiD) → ผู้ดูแลอนุมัติที่หน้า /admin
// ปุ่มแก้ไขท้ายแถว → /targets?edit=<id> (ฟอร์มด้านบนเติมค่าเดิมให้)
function EditLink({ t, editing }) {
  if (editing === t.id) return <span className="badge whitespace-nowrap bg-amber-100 text-amber-800">กำลังแก้ไข</span>;
  return (
    <Link href={`/targets?edit=${t.id}#target-form`} className="whitespace-nowrap rounded-lg border border-emerald-200 px-3 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-50">
      แก้ไข
    </Link>
  );
}

export default async function TargetsPage({ searchParams }) {
  const user = await currentUser();
  if (!allowed(user, 'targets')) return <LoginRequired next="/targets" title="กำหนดค่าเป้าหมาย (เข้าสู่ระบบด้วย ThaiD)" user={user} />;

  const year = targetYear();
  const mine = listMyTargets(user.id);
  const approved = year ? approvedTargets(year) : [];
  const { zones, provinces, districts } = kpiAvailable() ? getAreaOptions() : { zones: [], provinces: [], districts: [] };
  const sp = await searchParams;
  const editing = sp.edit && year ? editableTarget(sp.edit, year) : null;
  // ส่งคำขอแก้ไขได้ทุกแถวของปีนี้ ไม่ว่าค่าเดิมเป็นของใคร
  const editAction = (t) => (t.year === year && t.status !== 'replaced' ? <EditLink t={t} editing={editing?.id} /> : null);
  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-8">
      <div>
        <h1 className="mb-1 text-2xl font-bold text-gray-800">กำหนดค่าเป้าหมายมูลค่ายาสมุนไพร</h1>
        <p className="text-sm text-gray-600">
          เลือกระดับ (หน่วยบริการ / อำเภอ / จังหวัด / เขตสุขภาพ — แต่ละพื้นที่มีค่าเป้าหมายของตัวเอง ไม่ได้รวมจากระดับล่าง) แล้วกรอกเป้าหมายมูลค่ายาสมุนไพรในสิทธิ UC (บาท) แบบยอดสะสมตั้งแต่ 1 ต.ค. ของรอบ 3 / 6 / 9 / 12 เดือน
          เมื่อบันทึกแล้วคำขอจะไปรอผู้ดูแลอนุมัติที่หน้าผู้ดูแลระบบ — ค่าที่อนุมัติล่าสุดของแต่ละพื้นที่ใช้คำนวณว่าทำได้กี่ % ของเป้าหมาย
          ในหน้า{' '}
          <Link href="/kpi" className="text-emerald-700 hover:underline">
            มูลค่ายาสมุนไพร
          </Link>{' '}
          · จะแก้ค่าเดิม กดปุ่ม <b>แก้ไข</b> ท้ายแถวในตารางด้านล่าง ฟอร์มจะเติมค่าเดิมให้ แก้เฉพาะช่องที่ต้องการแล้วส่งขออนุมัติ (ค่าเดิมยังใช้อยู่จนกว่าจะอนุมัติค่าใหม่)
        </p>
      </div>

      <section id="target-form" className={`card scroll-mt-20 p-6 ${editing ? 'ring-2 ring-amber-300' : ''}`}>
        <h2 className="mb-4 text-lg font-bold text-gray-800">
          {editing ? 'แก้ไขค่าเป้าหมาย' : 'ฟอร์มค่าเป้าหมาย'} ปีงบประมาณ {year || '-'}
        </h2>
        {year ? (
          <TargetForm action={saveTarget} year={year} zones={zones} provinces={provinces} districts={districts} initial={editing} />
        ) : (
          <p className="text-sm text-gray-500">ยังไม่มีข้อมูลปีงบประมาณ</p>
        )}
      </section>

      <TargetTable id="targets-mine" title="คำขอของฉัน" sheet="คำขอของฉัน" filename="herb_targets_mine" rows={mine} reviewer actions={editAction} />
      <TargetTable
        id="targets-approved"
        title={`ค่าเป้าหมายที่อนุมัติแล้ว ปี ${year || '-'}`}
        sheet="อนุมัติแล้ว"
        filename={`herb_targets_${year}`}
        rows={approved}
        reviewer
        actions={editAction}
        empty="ยังไม่มีค่าเป้าหมายที่อนุมัติ"
      />
    </div>
  );
}
