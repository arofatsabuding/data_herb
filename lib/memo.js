// เก็บผลการคำนวณไว้ในหน่วยความจำ (ใช้ซ้ำได้จนกว่าข้อมูลในฐานข้อมูลจะเปลี่ยน)
// ข้อมูลเปลี่ยนวันละครั้ง (ดึง opendata 22:00) แต่หน้ารายงานคำนวณจากข้อมูลหลักล้านแถว — เก็บผลไว้ = หน้าเว็บตอบเร็ว
// และไม่บล็อกผู้ใช้คนอื่น (better-sqlite3 ทำงานแบบ sync ระหว่าง query ทั้ง process ต้องรอ)
//
// ล้างเองอัตโนมัติเมื่อ
//   - process อื่น (สคริปต์นำเข้า) เขียนฐานข้อมูล → PRAGMA data_version ของการเชื่อมต่อนี้เปลี่ยน
//   - เปิดฐานข้อมูลใหม่ (สลับไฟล์ herb.db) → ตัวเชื่อมต่อ (db) เปลี่ยน
// npm run dev ไม่เก็บ (globalThis อยู่ข้าม hot reload → ได้ผลจากโค้ดรุ่นเก่า) — บังคับเปิดด้วย MEMO=on
const ENABLED = process.env.MEMO ? process.env.MEMO === 'on' : process.env.NODE_ENV === 'production';
export const memoEnabled = ENABLED;

export function memo(name, db, key, compute, max = 200) {
  if (!ENABLED || !db) return compute();
  const store = (globalThis.__memo ??= {});
  const ver = db.pragma('data_version', { simple: true });
  let entry = store[name];
  if (!entry || entry.db !== db || entry.ver !== ver) entry = store[name] = { db, ver, map: new Map() };
  const k = typeof key === 'string' ? key : JSON.stringify(key);
  if (entry.map.has(k)) {
    // ใช้ล่าสุด → ย้ายไปท้าย (ลบตัวที่ไม่ได้ใช้นานที่สุดก่อนเมื่อเต็ม)
    const v = entry.map.get(k);
    entry.map.delete(k);
    entry.map.set(k, v);
    return v;
  }
  const v = compute();
  if (entry.map.size >= max) entry.map.delete(entry.map.keys().next().value);
  entry.map.set(k, v);
  return v;
}

// key มาตรฐานของรายงานตามพื้นที่ + ไฟล์ข้อมูลที่เลือก
// (ค่าว่าง / undefined ถือว่าเท่ากัน — หน้าเว็บกับ lib/warm.js สร้าง q ต่างกันเล็กน้อย)
export const areaKey = (q, sets, ...extra) => [
  ...['view', 'zone', 'province', 'district', 'hosp', 'type'].map((f) => String(q[f] ?? '')),
  (sets || []).map((s) => s.ds),
  ...extra,
];

// จำนวนผลที่เก็บอยู่ (ใช้ตรวจ/แสดงสถานะ)
export const memoStats = () => Object.fromEntries(Object.entries(globalThis.__memo || {}).map(([k, e]) => [k, e.map.size]));
