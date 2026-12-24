// Next.js เรียกฟังก์ชันนี้ครั้งเดียวตอนเซิร์ฟเวอร์เริ่มทำงาน — ใช้เริ่มตัวตั้งเวลาดึงข้อมูล opendata
// ต้องเขียนเป็น if (=== 'nodejs') ครอบ import ตามแบบของ Next.js ไม่เช่นนั้นตอน dev จะ bundle
// lib/scheduler (ใช้ fs/path) ไปให้ edge runtime ด้วยแล้ว compile ไม่ผ่าน
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { startOpendataScheduler } = await import('./lib/scheduler');
    startOpendataScheduler();
    // คำนวณรายงานที่เปิดบ่อยรอไว้ (เฉพาะ npm start — ดู lib/warm.js)
    const { warmCaches } = await import('./lib/warm');
    setTimeout(() => warmCaches('เปิดเซิร์ฟเวอร์'), 5000);
    // เปิดแบบหลาย process (scripts/cluster.js): worker งานนำเข้าข้อมูลเสร็จ / สลับ herb.db → worker นี้ทำตาม
    const { onBroadcast } = await import('./lib/cluster');
    const { reopenHerbDb } = await import('./lib/db');
    onBroadcast('data-changed', (reason) => warmCaches(reason));
    onBroadcast('herb-swapped', reopenHerbDb);
  }
}
