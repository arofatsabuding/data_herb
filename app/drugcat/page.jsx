import DrugcatChecker from '@/components/DrugcatChecker';

export const metadata = { title: 'วิเคราะห์ DrugCat — HERB Center' };

// วิเคราะห์ Drug Catalogue (ยาสมุนไพร PRODUCTCAT = 3) ของหน่วยบริการ — อ่านไฟล์ในเบราว์เซอร์ ไม่ต้อง login
export default function DrugcatPage() {
  return (
    <>
      <section className="relative overflow-hidden border-b border-emerald-100 bg-gradient-to-br from-emerald-50 via-white to-teal-50">
        <div className="absolute -right-32 -top-32 h-96 w-96 rounded-full bg-emerald-200/50 blur-3xl" />
        <div className="relative mx-auto max-w-7xl px-4 py-10 md:py-14">
          <span className="badge mb-4 border border-emerald-200 bg-emerald-100 px-4 py-1 text-sm text-emerald-700">Drug Catalogue · PRODUCTCAT = 3</span>
          <h1 className="mb-2 text-3xl font-bold text-gray-800 md:text-4xl">วิเคราะห์ DrugCat</h1>
          <p className="max-w-3xl text-lg text-gray-600">
            ตรวจยาสมุนไพรใน Drug Catalogue ของหน่วยบริการ ว่า TMTID มี <span className="font-semibold text-emerald-700">Drug Group (สปสช.)</span>{' '}
            และเป็นยา <span className="font-semibold text-emerald-700">ED / NED</span> ตาม TTMT Master หรือไม่
          </p>
        </div>
      </section>
      <DrugcatChecker />
    </>
  );
}
