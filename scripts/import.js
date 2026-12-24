// อ่านไฟล์ Excel ในโฟลเดอร์ publicfiles/ แล้วสร้างฐานข้อมูล SQLite ใหม่ที่ data/herb.db
// ใช้งาน: npm run import
//   --no-swap  สร้างไว้ที่ data/herb.db.tmp แล้วให้เซิร์ฟเวอร์สลับไฟล์เอง (ใช้ตอนผู้ดูแลอัปโหลดไฟล์ใหม่)
const path = require('path');
const fs = require('fs');
const XLSX = require('xlsx');
const Database = require('better-sqlite3');
const { refPath, requireRefPath } = require('./reference-files');

const ROOT = path.join(__dirname, '..');
const DB_PATH = path.join(ROOT, 'data', 'herb.db');
const NO_SWAP = process.argv.includes('--no-swap');

const CODES_FILE = requireRefPath('dtam_codes');
const MASTER_FILE = requireRefPath('ttmt_master');
const RATES_FILE = requireRefPath('drug_group_rates');
const GMP_FILE = refPath('gmp_manufacturers'); // ไม่บังคับ — ไม่มีไฟล์ = ตาราง gmp_manufacturers ว่าง

// ล้างช่องว่าง/ขึ้นบรรทัด และแปลงทุกค่าเป็นข้อความ (กันเลข 0 นำหน้าหาย)
const clean = (v) => {
  if (v === undefined || v === null) return null;
  const s = String(v).replace(/\s+/g, ' ').trim();
  return s === '' ? null : s;
};

// sheet ที่ใช้: เดี่ยว และ ตำรับ (ไม่ใช้ sheet ยกเลิก)
const SHEETS = [
  { prefix: 'เดี่ยว', type: 'เดี่ยว' },
  { prefix: 'ตำรับ', type: 'ตำรับ' },
];

// หัวคอลัมน์ในไฟล์ DTAM → ชื่อคอลัมน์ในฐานข้อมูล
const CODE_COLUMNS = {
  'ประเภทตำรับยา': 'formula_type',
  'รหัสตัวยาสำคัญ': 'key_ingredient_code',
  'ชื่อยา': 'drug_name',
  'ชื่อการค้า/ชื่อเดิม': 'trade_name',
  'สรรพคุณยา-ข้อบ่งใช้': 'indication',
  'ขนาดความแรง': 'strength',
  'รหัสขนาดความแรงยา': 'strength_code',
  'รูปแบบยา': 'dosage_form',
  'รหัสรูปแบบยา': 'dosage_form_code',
  'ผู้ผลิต': 'manufacturer',
  'รหัสผู้ผลิต': 'manufacturer_code',
  'เลขทะเบียนยา': 'registration_no',
  'รหัสทำงาน': 'work_code',
  'รหัสยาแผนไทย 24 หลัก': 'code24',
  'รหัสที่มาของยา': 'source_code',
  'สรรพคุณยาตามทฤษฎีแพทย์แผนไทย': 'thai_theory_code',
  'หมายเหตุ': 'remark',
  'ครั้งที่กำหนด': 'assigned_round',
  'ขนาดบรรจุ': 'pack_size',
  'TTMTID': 'ttmtid',
};

function readCodes() {
  const wb = XLSX.readFile(CODES_FILE);
  const rows = [];
  for (const { prefix, type } of SHEETS) {
    const name = wb.SheetNames.find((n) => n.trim().startsWith(prefix));
    if (!name) throw new Error(`ไม่พบ sheet "${prefix}"`);
    const data = XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, defval: null });
    const headerIdx = data.findIndex((r) => r.some((c) => clean(c) === 'TTMTID'));
    const header = data[headerIdx].map((h) => CODE_COLUMNS[clean(h)]);
    let count = 0;
    for (const r of data.slice(headerIdx + 1)) {
      const row = { drug_type: type };
      header.forEach((col, i) => {
        if (col) row[col] = clean(r[i]);
      });
      if (row.code24) {
        rows.push(row);
        count++;
      }
    }
    console.log(`  sheet ${name.trim()}: ${count} แถว`);
  }
  return rows;
}

function readMaster() {
  const wb = XLSX.readFile(MASTER_FILE);
  const data = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: null });
  return data
    .map((r) => ({
      ttmt_code: clean(r.TTMTCode),
      active_ingredient: clean(r.ActiveIngredient),
      strength: clean(r.Strength),
      dosage_form: clean(r.Dosageform),
      cont_value: clean(r.Contvalue),
      cont_unit: clean(r.Contunit),
      disp_unit: clean(r.DispUnit),
      trade_name: clean(r.TradeName),
      manufacturer: clean(r.Manufacturer),
      fsn: clean(r.FSN),
      status: clean(r.Status),
      ttmt_type: clean(r.TTMTType),
      change_date: clean(r.Changedate),
      ed: clean(r.ED),
      drug_group_nhso: clean(r.Drug_Group_Nhso),
    }))
    .filter((r) => r.ttmt_code);
}

// อัตราเบิกต่อ Drug Group (course = จำนวนที่เบิกได้, unit = บาท / point)
function readRates() {
  const wb = XLSX.readFile(RATES_FILE);
  return XLSX.utils
    .sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: null })
    .map((r) => ({
      drug_group: clean(r.drug_group),
      course: r.course === null || r.course === '' ? null : Number(r.course),
      unit: clean(r.unit),
      type: r.type === null ? null : Number(r.type),
      subtype: r.subtype === null ? null : Number(r.subtype),
    }))
    .filter((r) => r.drug_group);
}

// รหัสผู้ผลิต GMP — รหัสที่เป็นตัวเลขเติม 0 ให้ครบ 5 หลัก (Excel ตัด 0 ข้างหน้า) ให้ตรงกับ drug_codes.manufacturer_code
function readGmp() {
  if (!GMP_FILE) return [];
  const wb = XLSX.readFile(GMP_FILE);
  return XLSX.utils
    .sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: null })
    .map((r) => {
      const raw = clean(r['รหัสผู้ผลิต']);
      return {
        manufacturer: clean(r['ผู้ผลิต']),
        manufacturer_code: raw && /^\d{1,5}$/.test(raw) ? raw.padStart(5, '0') : null,
        code_raw: raw,
        standard: clean(r['มาตรฐาน']),
        is_gmp: r.ISGMP === null || r.ISGMP === '' ? null : Number(r.ISGMP),
      };
    })
    .filter((r) => r.manufacturer || r.code_raw);
}

function insertAll(db, table, columns, rows) {
  const stmt = db.prepare(
    `INSERT INTO ${table} (${columns.join(',')}) VALUES (${columns.map((c) => '@' + c).join(',')})`
  );
  db.transaction(() => {
    for (const r of rows) stmt.run(Object.fromEntries(columns.map((c) => [c, r[c] ?? null])));
  })();
}

function main() {
  console.log('อ่านไฟล์รหัส 24 หลัก...');
  const codes = readCodes();
  console.log(`อ่าน ${path.basename(MASTER_FILE)}...`);
  const master = readMaster();
  console.log(`  master: ${master.length} แถว`);
  console.log(`อ่าน ${path.basename(RATES_FILE)}...`);
  const rates = readRates();
  console.log(`  อัตราเบิก: ${rates.length} Drug Group`);
  const gmp = readGmp();
  console.log(GMP_FILE ? `  รหัสผู้ผลิต GMP: ${gmp.length} แถว (${path.basename(GMP_FILE)})` : '  ไม่มีไฟล์รหัสผู้ผลิต GMP — ข้าม');

  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  const tmp = DB_PATH + '.tmp';
  if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
  const db = new Database(tmp);
  db.exec(fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8'));

  insertAll(db, 'drug_codes', ['drug_type', ...Object.values(CODE_COLUMNS)], codes);
  insertAll(db, 'ttmt_master', Object.keys(master[0]), master);
  insertAll(db, 'drug_group_rates', Object.keys(rates[0]), rates);
  insertAll(db, 'gmp_manufacturers', ['manufacturer', 'manufacturer_code', 'code_raw', 'standard', 'is_gmp'], gmp);
  const meta = db.prepare('INSERT INTO meta (key, value) VALUES (?, ?)');
  meta.run('imported_at', new Date().toISOString());
  meta.run('codes_file', path.basename(CODES_FILE));
  meta.run('master_file', path.basename(MASTER_FILE));
  meta.run('rates_file', path.basename(RATES_FILE));
  if (GMP_FILE) meta.run('gmp_file', path.basename(GMP_FILE));

  const s = db
    .prepare('SELECT COUNT(*) total, SUM(in_master) in_master, SUM(has_drug_group) with_group, SUM(reimburse_unit IS NOT NULL) with_rate FROM drug_lookup')
    .get();
  db.close();
  if (!NO_SWAP) {
    try {
      fs.renameSync(tmp, DB_PATH);
    } catch (err) {
      if (err.code === 'EPERM' || err.code === 'EBUSY') {
        console.error(
          '\nเขียนทับ data/herb.db ไม่ได้ — ไฟล์ถูกเปิดอยู่ ให้ปิดเซิร์ฟเวอร์ (npm run dev / npm start) แล้วรันใหม่' +
            '\nหรืออัปโหลดไฟล์จากหน้า /admin ระหว่างที่เซิร์ฟเวอร์เปิดอยู่'
        );
        process.exit(1);
      }
      throw err;
    }
  }

  console.log(`\nสร้าง ${path.relative(ROOT, NO_SWAP ? tmp : DB_PATH)} เรียบร้อย${NO_SWAP ? ' (รอเซิร์ฟเวอร์สลับไฟล์)' : ''}`);
  console.log(`  รายการทั้งหมด      : ${s.total}`);
  console.log(`  พบใน Master        : ${s.in_master}`);
  console.log(`  มี Drug Group       : ${s.with_group}`);
  console.log(`  ไม่มี Drug Group     : ${s.total - s.with_group}`);
  console.log(`  มีอัตราเบิก         : ${s.with_rate}`);
}

main();
