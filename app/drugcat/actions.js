'use server';

import { MAX_TMTIDS, lookupTtmt } from '@/lib/drugcat';

// รับรายการ TMTID จากหน้า /drugcat → Drug Group + ED/NED (ไม่บันทึกข้อมูลที่ส่งมา)
export async function lookupDrugcat(ids) {
  if (!Array.isArray(ids)) return { error: 'ข้อมูลไม่ถูกต้อง' };
  if (ids.length > MAX_TMTIDS) return { error: `TMTID เกิน ${MAX_TMTIDS.toLocaleString('th-TH')} รายการ` };
  return { result: lookupTtmt(ids) };
}
