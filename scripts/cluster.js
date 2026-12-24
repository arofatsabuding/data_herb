// เปิดเว็บแบบหลาย process (1 process ต่อ CPU core) ใช้พอร์ตเดียวกัน — npm start เรียกไฟล์นี้
// Node.js ทำงานทีละคำขอต่อ process (better-sqlite3 เป็น sync) → หลาย process = ตอบคนจำนวนมากพร้อมกันได้ใช้ CPU ครบทุก core
//   process หลัก (ไฟล์นี้): แตก worker แต่ละตัวรัน `next start` (node:cluster แจกคำขอแบบ round-robin) + ส่งข้อความระหว่าง worker
//   worker 1 = "worker งาน" (JOB_WORKER=1): ตั้งเวลาดึงข้อมูล 22:00 + คิวนำเข้า/สร้างฐานข้อมูล (lib/scheduler.js) ที่เดียว
//   worker อื่นส่งคำสั่งงานมาที่ worker 1 ผ่าน process หลัก (lib/cluster.js) · worker ไหนหยุดเปิดใหม่ให้เอง (หมายเลขเดิม)
// ตั้งค่า (env): WEB_WORKERS = จำนวน worker (ค่าเริ่มต้น = จำนวน CPU) · PORT (ค่าเริ่มต้น 4000)
const cluster = require('node:cluster');
const os = require('os');

const COUNT = Math.max(1, Number(process.env.WEB_WORKERS) || os.availableParallelism());
const PORT = String(process.env.PORT || 4000);

cluster.setupPrimary({ exec: require.resolve('next/dist/bin/next'), args: ['start', '-p', PORT] });

const workers = new Map(); // หมายเลข (1..COUNT) → worker
let stopping = false;

function fork(n) {
  const w = cluster.fork({ WEB_WORKER: String(n), JOB_WORKER: n === 1 ? '1' : '0' });
  workers.set(n, w);
  w.on('message', (m) => route(n, m));
  w.on('exit', (code, signal) => {
    if (workers.get(n) === w) workers.delete(n);
    if (stopping) return;
    console.log(`[cluster] worker ${n} หยุด (${signal || code}) — เปิดใหม่`);
    setTimeout(() => fork(n), 1000);
  });
}

// ส่งต่อข้อความ: call → worker งาน · reply → worker ที่ถาม · broadcast → worker อื่นทุกตัว
function route(from, m) {
  if (!m || !m.__herb) return;
  if (m.kind === 'call') {
    const job = workers.get(1);
    if (job && job.isConnected()) job.send({ ...m, from });
    else workers.get(from)?.send({ __herb: 1, kind: 'reply', id: m.id, error: 'worker งานยังไม่พร้อม ลองใหม่อีกครั้ง' });
  } else if (m.kind === 'reply') {
    workers.get(m.to)?.send(m);
  } else if (m.kind === 'broadcast') {
    for (const [n, w] of workers) if (n !== from && w.isConnected()) w.send(m);
  }
}

function stop(signal) {
  if (stopping) return;
  stopping = true;
  console.log(`[cluster] ปิดเซิร์ฟเวอร์ (${signal})`);
  for (const w of workers.values()) w.process.kill('SIGTERM');
  const timer = setTimeout(() => process.exit(0), 10000);
  cluster.on('exit', () => {
    if (!Object.keys(cluster.workers).length) {
      clearTimeout(timer);
      process.exit(0);
    }
  });
}
process.on('SIGTERM', () => stop('SIGTERM'));
process.on('SIGINT', () => stop('SIGINT'));

console.log(`[cluster] เปิด ${COUNT} worker ที่พอร์ต ${PORT}`);
for (let n = 1; n <= COUNT; n++) fork(n);
