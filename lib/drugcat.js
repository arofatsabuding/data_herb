// วิเคราะห์ Drug Catalogue ของหน่วยบริการ (เมนู "วิเคราะห์ DrugCat") — หา Drug Group (สปสช.), ED / NED จาก TTMT Master
// และอัตราเบิกต่อ course ของ Drug Group (drug_group_rates: บาท / point) + รหัส 24 หลักที่ใช้ TTMTID นี้ (drug_codes)
// ไฟล์ Excel อ่านในเบราว์เซอร์ (ไม่อัปโหลดขึ้นเซิร์ฟเวอร์) ส่งมาเฉพาะรายการ TMTID ที่ไม่ซ้ำกัน
import { getDb, getKpiDb } from './db';
import { EXCLUDED_ZONES } from './kpi';

export const MAX_TMTIDS = 20000;

// TMTID → { found, drug_group, ed, rate, unit, code24 } (ไม่พบใน TTMT Master = found: false · Drug Group ไม่มีอัตราเบิก = rate null)
// code24 = รหัส 24 หลักจากไฟล์รหัสยาแผนไทย (sheet เดี่ยว + ตำรับ) ที่ TTMTID ตรงกัน — 1 TTMTID อาจมีหลายรหัส · ไม่พบ = []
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
  for (const c of codes) out[c].code24 = [];
  const c24 = db
    .prepare(
      `SELECT DISTINCT ttmtid, code24 FROM drug_codes
       WHERE ttmtid IN (SELECT value FROM json_each(@codes)) ORDER BY ttmtid, code24`
    )
    .all({ codes: JSON.stringify(codes) });
  for (const r of c24) out[r.ttmtid]?.code24.push(r.code24);
  return out;
}

// เทียบกับรายงานมูลค่ายาสมุนไพร: รหัสยาที่หน่วยบริการนี้จ่ายในไฟล์ข้อมูลที่เลือก (set = 1 ปี จาก resolveSets)
// → { hosp, items: [{ code24, didstd, drug_name, ttmtids, vs_uc, kpi_value }] } หรือ { error }
// TTMTID ของแต่ละรหัส 24 หลักมาจากไฟล์รหัส 24 หลัก (drug_codes — รหัสเดียวมีได้หลาย TTMTID) · ไม่พบรหัส = ttmtids []
export function hospKpiDrugs(hospcode, set) {
  const kdb = getKpiDb();
  const db = getDb();
  if (!kdb || !db || !set) return { error: 'ยังไม่มีข้อมูลรายงานมูลค่ายาสมุนไพร' };
  const hosp = kdb
    .prepare('SELECT hospcode, name, district, province, health_zone FROM kpi_hosp WHERE ds = @ds AND hospcode = @hosp')
    .get({ ds: set.ds, hosp: hospcode });
  if (!hosp) return { error: `ไม่พบหน่วยบริการรหัส ${hospcode} ในรายงานมูลค่ายาสมุนไพร ปี ${set.year}` };
  // กติกาเดียวกับรายงาน: ไม่นับเขตสุขภาพที่ 13 และหน่วยบริการที่ไม่พบเขต
  if (!hosp.health_zone || EXCLUDED_ZONES.includes(String(hosp.health_zone)))
    return { error: `หน่วยบริการรหัส ${hospcode} ไม่อยู่ในรายงานมูลค่ายาสมุนไพร (ไม่นับเขตสุขภาพที่ 13 และหน่วยบริการที่ไม่พบเขต)` };
  const rows = kdb
    .prepare(
      `SELECT COALESCE(s.did_clean, '') code24, MAX(s.didstd) didstd, m.full_name, SUM(s.vs_uc) vs_uc, SUM(s.kpi_value) kpi_value
         FROM sttm4 s LEFT JOIN herbal_drug_master_11 m ON m.code11 = s.code11
        WHERE s.ds = @ds AND s.hospcode = @hosp
        GROUP BY s.did_clean ORDER BY SUM(s.vs_uc) DESC`
    )
    .all({ ds: set.ds, hosp: hospcode });
  const ref = db.prepare('SELECT DISTINCT ttmtid, drug_name FROM drug_codes WHERE code24 = ? ORDER BY id');
  const items = rows.map((r) => {
    const found = r.code24.length === 24 ? ref.all(r.code24) : [];
    return {
      code24: r.code24,
      didstd: r.didstd || '',
      in24: found.length > 0,
      drug_name: found[0]?.drug_name || r.full_name || '',
      ttmtids: [...new Set(found.map((f) => String(f.ttmtid ?? '').trim()).filter(Boolean))],
      vs_uc: r.vs_uc || 0,
      kpi_value: r.kpi_value || 0,
    };
  });
  return { hosp, items };
}
