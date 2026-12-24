'use client';

import { useEffect } from 'react';

// กดหัวคอลัมน์เพื่อเรียงข้อมูล — ใช้กับทุกตารางในเว็บ (รวมตารางใน modal) ใส่ครั้งเดียวใน app/layout.jsx
// กดครั้งที่ 1: ตัวเลข = มากไปน้อย, ข้อความ = ก–ฮ · ครั้งที่ 2: กลับด้าน · ครั้งที่ 3: ลำดับเดิม
// ค่าที่ใช้เรียง: data-sort ของเซลล์ → data-excel → บรรทัดแรกของข้อความในเซลล์ · ค่าว่าง / "-" อยู่ท้ายเสมอ
// ไม่เรียง: ตารางที่มี data-nosort, หัว "#", หัวที่คลุมหลายคอลัมน์ · แถวรวม (tfoot) อยู่ท้ายเหมือนเดิม
// แถวรายละเอียดที่กางใต้แถว (เซลล์เดียว colSpan เต็มแถว) ย้ายตามแถวด้านบน · Excel (ปุ่ม tables) ได้ลำดับตามที่เรียงบนจอ
// เรียงด้วยการย้ายแถวใน DOM (ไม่ผ่าน React) — แถวเดิมทุกแถวยังอยู่ จึงไม่กระทบ state ของแถว (เช่น modal)

// ตำแหน่งคอลัมน์ของหัวแต่ละช่อง (รองรับหัว 2 แถวที่ใช้ rowSpan / colSpan)
function headerColumns(thead) {
  const grid = [];
  const cols = new Map();
  [...thead.rows].forEach((row, r) => {
    let c = 0;
    for (const cell of row.cells) {
      while (grid[r]?.[c]) c++;
      for (let i = 0; i < cell.rowSpan; i++)
        for (let j = 0; j < cell.colSpan; j++) (grid[r + i] ??= [])[c + j] = true;
      if (cell.colSpan === 1) cols.set(cell, c);
      c += cell.colSpan;
    }
  });
  return cols;
}

const NUM = /^[▲▼+\-−]?\s*-?[\d,]*\.?\d+\s*(%|บาท|จุด|รายการ|แห่ง|รหัส|ราย|ครั้ง)?$/;
function sortValue(cell) {
  if (!cell) return null;
  const raw = (cell.dataset.sort ?? cell.dataset.excel ?? cell.innerText ?? '').split('\n')[0].trim();
  if (!raw || raw === '-' || raw === '–') return null;
  if (NUM.test(raw)) {
    const n = Number(raw.replace(/[^\d.]/g, ''));
    if (!Number.isNaN(n)) return /^[▼\-−]/.test(raw) ? -n : n;
  }
  return raw;
}

const sortable = (th) => {
  const table = th.closest('table');
  return table && !table.hasAttribute('data-nosort') && th.closest('thead') && th.colSpan === 1 && th.textContent.trim() && th.textContent.trim() !== '#';
};

// แถวข้อมูล + แถวรายละเอียดที่ติดอยู่ใต้แถว
function groups(tbody, width) {
  const out = [];
  for (const row of tbody.rows) {
    const detail = row.cells.length === 1 && row.cells[0].colSpan > 1 && row.cells[0].colSpan >= width - 1;
    if (detail && out.length) out[out.length - 1].rows.push(row);
    else out.push({ head: row, rows: [row] });
  }
  return out;
}

function sortTable(th) {
  const table = th.closest('table');
  const col = headerColumns(table.tHead).get(th);
  if (col === undefined) return;
  const width = Math.max(...[...table.tHead.rows].map((r) => [...r.cells].reduce((s, c) => s + c.colSpan, 0)));
  for (const tbody of table.tBodies) {
    const gs = groups(tbody, width);
    if (gs.length < 2) continue;
    gs.forEach((g, i) => (g.head.dataset.sortIndex ??= String(i)));
    const vals = gs.map((g) => sortValue(g.head.cells[col]));
    const numeric = vals.every((v) => v === null || typeof v === 'number');
    // ลำดับการกด: แรก → กลับด้าน → ลำดับเดิม
    const order = ['first', 'second', null];
    const now = th.dataset.sortDir || null;
    const nextDir = order[(order.indexOf(now) + 1) % order.length];
    for (const other of table.tHead.querySelectorAll('th[data-sort-dir], th[data-sort-arrow]')) {
      other.removeAttribute('data-sort-dir');
      other.removeAttribute('data-sort-arrow');
    }
    if (nextDir) th.dataset.sortDir = nextDir;
    const desc = numeric ? nextDir === 'first' : nextDir === 'second';
    if (nextDir) th.dataset.sortArrow = desc ? 'desc' : 'asc';
    const idx = gs.map((g, i) => i);
    idx.sort((a, b) => {
      if (!nextDir) return Number(gs[a].head.dataset.sortIndex) - Number(gs[b].head.dataset.sortIndex);
      const x = vals[a];
      const y = vals[b];
      if (x === null || y === null) return x === y ? a - b : x === null ? 1 : -1;
      const d = numeric ? x - y : String(x).localeCompare(String(y), 'th', { numeric: true });
      return (desc ? -d : d) || a - b;
    });
    const frag = document.createDocumentFragment();
    for (const i of idx) for (const r of gs[i].rows) frag.appendChild(r);
    tbody.appendChild(frag);
  }
}

// ทำเครื่องหมายหัวที่กดเรียงได้ (CSS แสดงไอคอน ⇅ — ดู globals.css)
// ใส่เฉพาะหัวที่ React hydrate แล้ว (มี __reactFiber) — ใส่ก่อน = HTML จากเซิร์ฟเวอร์ไม่ตรงกับฝั่ง React
const hydrated = (el) => Object.keys(el).some((k) => k.startsWith('__reactFiber$'));
function mark(root) {
  for (const th of root.querySelectorAll('thead th:not([data-sortable])')) {
    if (!sortable(th) || !hydrated(th)) continue;
    th.dataset.sortable = '1';
    th.tabIndex = 0;
    th.title ||= 'กดเพื่อเรียงข้อมูล';
  }
}

export default function TableSort() {
  useEffect(() => {
    // ตารางที่เพิ่มเข้ามา (modal, เปลี่ยนหน้า) ทำเครื่องหมายตาม · ช่วงแรกตรวจซ้ำทุก 0.5 วินาที รอ React hydrate หน้าใหญ่
    mark(document.body);
    let timer = null;
    const obs = new MutationObserver(() => {
      clearTimeout(timer);
      timer = setTimeout(() => mark(document.body), 100);
    });
    obs.observe(document.body, { childList: true, subtree: true });
    let tries = 0;
    const poll = setInterval(() => {
      mark(document.body);
      if (++tries >= 30) clearInterval(poll);
    }, 500);
    // capture: ทำงานก่อน React (modal หยุด event ไม่ให้ถึง document)
    const onClick = (e) => {
      const th = e.target.closest?.('th[data-sortable]');
      if (!th || e.target.closest('a, button, input, select')) return;
      e.preventDefault();
      sortTable(th);
    };
    const onKey = (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      const th = e.target.closest?.('th[data-sortable]');
      if (!th) return;
      e.preventDefault();
      sortTable(th);
    };
    document.addEventListener('click', onClick, true);
    document.addEventListener('keydown', onKey, true);
    return () => {
      obs.disconnect();
      clearTimeout(timer);
      clearInterval(poll);
      document.removeEventListener('click', onClick, true);
      document.removeEventListener('keydown', onKey, true);
    };
  }, []);
  return null;
}
