// สื่อสารระหว่าง worker เมื่อเปิดเว็บแบบหลาย process (scripts/cluster.js) — ไม่ได้รันแบบ cluster (npm run dev) = ทำในตัวเองทั้งหมด
//   callJobWorker(fn, args)   เรียกฟังก์ชันที่ลงทะเบียนด้วย handle() ใน worker งาน (worker 1) แล้วรอผล
//   broadcast(event, ...args) แจ้ง worker อื่นทุกตัว (เช่น ข้อมูลเปลี่ยน → คำนวณรายงานรอไว้ใหม่) · รับด้วย onBroadcast()
// สถานะเก็บใน globalThis (Next.js bundle โมดูลเดียวกันได้หลายชุดใน process เดียว)
const S = (globalThis.__herbIpc ??= { seq: 0, pending: new Map(), handlers: {}, listening: false });

export const inCluster = () => typeof process.send === 'function' && Boolean(process.env.WEB_WORKER);
export const isJobWorker = () => !inCluster() || process.env.JOB_WORKER === '1';

function listen() {
  if (S.listening || !inCluster()) return;
  S.listening = true;
  process.on('message', async (m) => {
    if (!m || !m.__herb) return;
    if (m.kind === 'reply') {
      const p = S.pending.get(m.id);
      if (!p) return;
      S.pending.delete(m.id);
      clearTimeout(p.timer);
      if (m.error) p.reject(new Error(m.error));
      else p.resolve(m.value);
    } else if (m.kind === 'call') {
      let value = null;
      let error = null;
      try {
        const fn = S.handlers[m.fn];
        if (!fn) throw new Error(`ไม่พบคำสั่ง ${m.fn}`);
        value = (await fn(...(m.args || []))) ?? null;
      } catch (err) {
        error = err.message || String(err);
      }
      process.send({ __herb: 1, kind: 'reply', id: m.id, to: m.from, value, error });
    } else if (m.kind === 'broadcast') {
      try {
        await S.handlers[`on:${m.event}`]?.(...(m.args || []));
      } catch (err) {
        console.error('[cluster]', err);
      }
    }
  });
}

export function handle(name, fn) {
  S.handlers[name] = fn;
  listen();
}

export function onBroadcast(event, fn) {
  S.handlers[`on:${event}`] = fn;
  listen();
}

export function callJobWorker(fn, args = []) {
  listen();
  return new Promise((resolve, reject) => {
    const id = `${process.pid}:${++S.seq}`;
    const timer = setTimeout(() => {
      S.pending.delete(id);
      reject(new Error('worker งานไม่ตอบ'));
    }, 15000);
    S.pending.set(id, { resolve, reject, timer });
    process.send({ __herb: 1, kind: 'call', id, fn, args });
  });
}

export function broadcast(event, ...args) {
  if (inCluster()) process.send({ __herb: 1, kind: 'broadcast', event, args });
}
