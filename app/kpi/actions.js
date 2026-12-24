'use server';

import { cookies } from 'next/headers';
import {
  PREF_COOKIE,
  VIEWS,
  YEARS_COOKIE,
  availableYears,
  getCodeErrorDetail,
  getDatasets,
  parseKpiQuery,
  parsePrefs,
  parseYears,
  setsFromCookies,
} from '@/lib/kpi';
import { ensureImported, fetchInProgress, runFetchNow } from '@/lib/scheduler';
import { userFor } from '@/lib/auth';
import kpiLib from '@/scripts/kpi-lib';

// เลือกไฟล์ข้อมูลของปีนั้น (เก็บใน cookie ของเบราว์เซอร์ — ไม่กระทบผู้ใช้คนอื่น)
// การตั้ง cookie ใน server action ทำให้หน้า /kpi แสดงผลใหม่เอง
export async function selectFile(prevState, formData) {
  const year = Number(formData.get('year'));
  const choice = String(formData.get('file') || 'latest');
  const files = kpiLib.listFiles(year);
  if (!availableYears().includes(year)) return { error: 'ไม่พบปีที่เลือก' };
  if (choice !== 'latest' && !files.some((f) => f.name === choice)) return { error: 'ไม่พบไฟล์ที่เลือก' };

  const store = await cookies();
  const prefs = { ...parsePrefs(store.get(PREF_COOKIE)?.value), [year]: choice };
  store.set(PREF_COOKIE, JSON.stringify(prefs), { maxAge: 365 * 24 * 3600, path: '/', sameSite: 'lax', httpOnly: true });

  const target = choice === 'latest' ? files[0]?.name : choice;
  if (target && !getDatasets().some((d) => d.file === target)) {
    await ensureImported(year, target);
    return { ok: true, preparing: target };
  }
  return { ok: true };
}

// เลือกปีที่จะเทียบ (อย่างน้อย 2 ปี) — เก็บใน cookie ของเบราว์เซอร์, reset = กลับไปใช้ค่าเริ่มต้น
export async function selectYears(prevState, formData) {
  const store = await cookies();
  if (formData.get('reset')) {
    store.delete(YEARS_COOKIE);
    return { ok: true };
  }
  const all = availableYears();
  const years = parseYears(formData.getAll('year')).filter((y) => all.includes(y));
  if (years.length < 2) return { error: 'กรุณาเลือกอย่างน้อย 2 ปี' };
  store.set(YEARS_COOKIE, years.join(','), { maxAge: 365 * 24 * 3600, path: '/', sameSite: 'lax', httpOnly: true });
  return { ok: true };
}

// ตรวจก่อนเปิดช่องกรอกรหัส: มีคนกำลังดึงอยู่ไหม
export async function checkFetch() {
  return { busy: await fetchInProgress() };
}

// ดึงรายงาน ณ ปัจจุบัน โดยไม่รอ 22:00 — เฉพาะผู้ดูแลขึ้นไป (ACCESS.fetch)
export async function fetchNow() {
  if (!(await userFor('fetch'))) return { error: 'ดึงรายงานได้เฉพาะผู้ดูแลระบบ' };
  const busy = await fetchInProgress();
  if (busy) return { busy };
  // ตรวจซ้ำอีกครั้งตอนสั่ง เผื่อมีคนกดพร้อมกัน
  if (!(await runFetchNow())) return { busy: (await fetchInProgress()) || { by: 'ผู้ใช้อื่น' } };
  return { started: true };
}

// รายละเอียดอัตรารหัสยาที่ผิดพลาดของแถวที่กด (พื้นที่ย่อย) แยกตามหน่วยบริการ — ใช้ปี/ไฟล์ตามที่ผู้ใช้เลือกไว้ (cookie)
export async function codeErrorDetail(params, childKey) {
  const { q, missing } = parseKpiQuery(params && typeof params === 'object' ? params : {});
  if (missing || !VIEWS[q.view].child) return { error: 'ข้อมูลไม่ถูกต้อง' };
  const sets = setsFromCookies(await cookies());
  const data = getCodeErrorDetail(q, childKey, sets);
  if (!data) return { error: 'ยังไม่มีข้อมูลมูลค่ายาสมุนไพร' };
  return { ...data, years: sets.map((s) => s.year) };
}
