'use server';

import { cookies } from 'next/headers';
import { MAX_TMTIDS, hospKpiDrugs, lookupTtmt } from '@/lib/drugcat';
import { elapsedDays, setsFromCookies } from '@/lib/kpi';

// รับรายการ TMTID จากหน้า /drugcat → Drug Group + ED/NED (ไม่บันทึกข้อมูลที่ส่งมา)
export async function lookupDrugcat(ids) {
  if (!Array.isArray(ids)) return { error: 'ข้อมูลไม่ถูกต้อง' };
  if (ids.length > MAX_TMTIDS) return { error: `TMTID เกิน ${MAX_TMTIDS.toLocaleString('th-TH')} รายการ` };
  return { result: lookupTtmt(ids) };
}

// รหัสยาที่หน่วยบริการจ่ายในรายงานมูลค่ายาสมุนไพร — ปีล่าสุดของปีที่เทียบในเมนูมูลค่ายาสมุนไพร (ไฟล์ตามที่ผู้ใช้เลือกไว้)
export async function kpiDrugsOfHosp(hospcode) {
  const code = String(hospcode ?? '').trim();
  if (!/^\d{5}$/.test(code)) return { error: 'กรุณากรอกรหัสหน่วยบริการ 5 หลัก' };
  const set = setsFromCookies(await cookies()).at(-1);
  const res = hospKpiDrugs(code, set);
  if (res.error) return res;
  return { ...res, year: set.year, asOf: elapsedDays(set)?.asOf || null };
}
