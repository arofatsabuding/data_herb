'use server';

import path from 'path';
import { revalidatePath } from 'next/cache';
import { userFor } from '@/lib/auth';
import { rebuildReferences } from '@/lib/scheduler';
import { reviewTarget } from '@/lib/targets';
import refs from '@/scripts/reference-files';

const MAX_SIZE = 50 * 1024 * 1024;

// อัปโหลดไฟล์อ้างอิงใหม่แทนไฟล์เดิม → ตรวจรูปแบบไฟล์ก่อน แล้วสร้างฐานข้อมูลใหม่เบื้องหลัง
// ต้อง login ด้วย ThaiD และมีสิทธิ์หน้าผู้ดูแล (ACCESS.admin)
export async function uploadReference(prevState, formData) {
  if (!(await userFor('admin'))) return { error: 'หมดเวลาเข้าสู่ระบบ — กรุณารีเฟรชหน้าแล้วเข้าสู่ระบบใหม่' };
  const ref = refs.getRef(String(formData.get('key') || ''));
  if (!ref) return { error: 'ไม่รู้จักไฟล์ที่เลือก' };
  const file = formData.get('file');
  if (!file || typeof file === 'string' || !file.size) return { error: 'กรุณาเลือกไฟล์' };

  const ext = path.extname(file.name).toLowerCase();
  if (!ref.exts.includes(ext)) return { error: `รับเฉพาะไฟล์ ${ref.exts.join(' / ')}` };
  if (file.size > MAX_SIZE) return { error: 'ไฟล์ใหญ่เกิน 50 MB' };

  const buffer = Buffer.from(await file.arrayBuffer());
  let info;
  try {
    info = refs.validateReference(ref.key, buffer);
  } catch (err) {
    return { error: `ไฟล์ไม่ถูกรูปแบบ: ${err.message} — ยังใช้ไฟล์เดิมอยู่` };
  }
  const original = path.basename(file.name).slice(0, 200);
  const dest = refs.replaceReference(ref.key, buffer, ext, { original, rows: info.rows, detail: info.detail });
  await rebuildReferences(`อัปโหลด ${path.basename(dest)}`);
  return { ok: `บันทึกเป็น ${path.basename(dest)} แล้ว (${info.detail}) — กำลังสร้างฐานข้อมูลใหม่` };
}

// อนุมัติ / ไม่อนุมัติคำขอค่าเป้าหมาย — ต้องเป็นผู้ดูแลที่เข้าสู่ระบบด้วย ThaiD (ACCESS.approve)
export async function decideTarget(formData) {
  const user = await userFor('approve');
  if (!user) return;
  const decision = formData.get('decision');
  if (decision !== 'approve' && decision !== 'reject') return; // ไม่รู้ว่ากดปุ่มไหน = ไม่ทำอะไร
  reviewTarget(Number(formData.get('id')), decision === 'approve', user.id);
  revalidatePath('/admin');
  revalidatePath('/targets');
  revalidatePath('/kpi');
}
