// วิเคราะห์ Drug Catalogue ของหน่วยบริการ (เมนู "วิเคราะห์ DrugCat") — หา Drug Group (สปสช.), ED / NED จาก TTMT Master
// และอัตราเบิกต่อ course ของ Drug Group (drug_group_rates: บาท / point)
// ไฟล์ Excel อ่านในเบราว์เซอร์ (ไม่อัปโหลดขึ้นเซิร์ฟเวอร์) ส่งมาเฉพาะรายการ TMTID ที่ไม่ซ้ำกัน
import { getDb } from './db';

export const MAX_TMTIDS = 20000;

// TMTID → { found, drug_group, ed, rate, unit } (ไม่พบใน TTMT Master = found: false · Drug Group ไม่มีอัตราเบิก = rate null)
export function lookupTtmt(ids) {
  const db = getDb();
  const codes = [...new Set((ids || []).map((v) => String(v ?? '').trim()).filter((v) => /^\d{1,20}$/.test(v)))].slice(0, MAX_TMTIDS);
  const out = {};
  if (!db || !codes.length) return out;
  const rows = db
    .prepare(
      `SELECT m.ttmt_code, m.drug_group_nhso, m.ed, r.course, r.unit FROM ttmt_master m
       LEFT JOIN drug_group_rates r ON r.drug_group = m.drug_group_nhso
       WHERE m.ttmt_code IN (SELECT value FROM json_each(@codes))`
    )
    .all({ codes: JSON.stringify(codes) });
  for (const r of rows)
    out[r.ttmt_code] = {
      found: true,
      drug_group: (r.drug_group_nhso || '').trim(),
      ed: (r.ed || '').trim(),
      rate: r.course ?? null,
      unit: r.unit || '',
    };
  for (const c of codes) out[c] ??= { found: false, drug_group: '', ed: '', rate: null, unit: '' };
  return out;
}
