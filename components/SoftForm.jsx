'use client';

import { useEffect, useTransition } from 'react';
import { useRouter } from 'next/navigation';

// ฟอร์ม GET ที่เปลี่ยนแค่ข้อมูลในหน้า (ค้นหา/เลือกพื้นที่) — ส่งแบบ client navigation (router.push ใน transition)
// ไม่โหลดทั้งหน้าใหม่: sidebar/ส่วนหัวคงอยู่ ส่งเฉพาะข้อมูลของหน้า (เล็กกว่าโหลดทั้งหน้า ~45%) · หน้าไม่เลื่อนกลับขึ้นบน
// ระหว่างรอ: <html data-soft-loading> → เนื้อหาหลังฟอร์มจางลง + ปุ่มส่งกดไม่ได้ (globals.css) · แถบโหลดด้านบน (NavProgress)
// ปิด JavaScript ก็ยังส่งฟอร์มแบบปกติได้ · action ใส่ #hash ได้ (เช่น /kpi#snapshot)
export function useSoftSubmit(action) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (!pending) return;
    document.documentElement.dataset.softLoading = '1';
    return () => delete document.documentElement.dataset.softLoading;
  }, [pending]);

  function onSubmit(e) {
    const form = e.currentTarget;
    if (!form.checkValidity()) return;
    e.preventDefault();
    const [path, hash] = String(action).split('#');
    const params = new URLSearchParams();
    for (const [k, v] of new FormData(form)) if (String(v)) params.set(k, String(v));
    const qs = params.toString();
    document.dispatchEvent(new Event('herb:navstart'));
    startTransition(() => router.push(`${path}${qs ? `?${qs}` : ''}${hash ? `#${hash}` : ''}`, { scroll: false }));
  }
  return { pending, onSubmit };
}

export default function SoftForm({ action, children, ...props }) {
  const { pending, onSubmit } = useSoftSubmit(action);
  return (
    <form {...props} action={action} method="get" data-soft-form="" data-soft-pending={pending ? '' : undefined} onSubmit={onSubmit}>
      {children}
    </form>
  );
}
