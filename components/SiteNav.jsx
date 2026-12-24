'use client';

import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import logo from '@/public/herbcenter.png';
import { logout } from '@/app/login/actions';
import { NAV } from '@/lib/nav';

// แถบเมนูด้านข้าง (sidebar)
//   จอใหญ่ (lg ขึ้นไป) = ติดซ้ายตลอด กดโลโก้เพื่อย่อเหลือแต่ไอคอน / ขยาย (จำไว้ใน localStorage + <html data-sidebar> — ดู app/layout.jsx)
//   จอเล็ก = แถบบนบาง ๆ + ปุ่มแฮมเบอร์เกอร์ เปิดเมนูเป็นลิ้นชักจากซ้าย
// สถานะ login อ่านจาก /api/auth/me ฝั่งเบราว์เซอร์ เพื่อให้หน้าอื่นยังเป็นหน้า static ได้

const Svg = ({ children, className = 'h-5 w-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    {children}
  </svg>
);
const ICONS = {
  home: <path d="M3 10.5 12 3l9 7.5M5 9.5V20a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1V9.5" />,
  search: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5M8.5 11h5M11 8.5v5" />
    </>
  ),
  coins: (
    <>
      <ellipse cx="9" cy="7" rx="6" ry="3" />
      <path d="M3 7v5c0 1.7 2.7 3 6 3s6-1.3 6-3V7M3 12v5c0 1.7 2.7 3 6 3 1.2 0 2.3-.2 3.2-.5M15 12.5c.9-.3 2-.5 3-.5 1.7 0 3 .7 3 1.5v5c0 .8-1.3 1.5-3 1.5s-3-.7-3-1.5v-5" />
    </>
  ),
  shield: (
    <>
      <path d="M12 3 4.5 6v5.5c0 4.6 3.2 8.4 7.5 9.5 4.3-1.1 7.5-4.9 7.5-9.5V6L12 3Z" />
      <path d="m8.8 12 2.2 2.2 4.3-4.4" />
    </>
  ),
  check: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="m8 12.5 2.8 2.8L16.5 9.5" />
    </>
  ),
  stack: (
    <>
      <path d="m12 3 9 4.5-9 4.5-9-4.5L12 3Z" />
      <path d="m3 12 9 4.5 9-4.5M3 16.5 12 21l9-4.5" />
    </>
  ),
  clipboard: (
    <>
      <rect x="5" y="4" width="14" height="17" rx="2" />
      <path d="M9 4V3h6v1M9 11h6M9 15h4" />
    </>
  ),
  chart: <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />,
  analysis: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5M8 13v-2M11 13V8M14 13v-3" />
    </>
  ),
  target: (
    <>
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="5" />
      <circle cx="12" cy="12" r="1" />
    </>
  ),
  lock: (
    <>
      <rect x="4" y="11" width="16" height="10" rx="2" />
      <path d="M8 11V7a4 4 0 0 1 8 0v4" />
    </>
  ),
  code: <path d="m8 7-5 5 5 5M16 7l5 5-5 5M14 4l-4 16" />,
  logout: <path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 17l5-5-5-5M15 12H3" />,
};
const Icon = ({ name, className }) => <Svg className={className}>{ICONS[name]}</Svg>;

const isActive = (pathname, n) =>
  n.href === '/' ? pathname === '/' : [n.href, ...(n.also || [])].some((p) => pathname === p || pathname.startsWith(`${p}/`));

// สีของรายการเมนู: เมนูหลัก = เขียวไล่สี · ต้อง login = ทอง amber · ผู้พัฒนา = ฟ้า sky เส้นประ
const TONE = {
  main: {
    idle: 'text-gray-600 hover:bg-emerald-50 hover:text-emerald-800',
    active: 'bg-gradient-to-r from-emerald-500 to-teal-600 text-white shadow-lg shadow-emerald-500/25',
    icon: 'bg-emerald-50 text-emerald-600 group-hover:bg-white',
    iconActive: 'bg-white/20 text-white',
  },
  gold: {
    idle: 'text-amber-800 hover:bg-amber-50',
    active: 'bg-gradient-to-r from-amber-300 to-amber-400 text-amber-950 shadow-lg shadow-amber-400/30',
    icon: 'bg-amber-50 text-amber-600 group-hover:bg-white',
    iconActive: 'bg-white/40 text-amber-900',
  },
  dev: {
    idle: 'border border-dashed border-sky-300 text-sky-700 hover:bg-sky-50',
    active: 'border border-dashed border-sky-500 bg-sky-500 text-white shadow-lg shadow-sky-500/30',
    icon: 'bg-sky-50 text-sky-600 group-hover:bg-white',
    iconActive: 'bg-white/20 text-white',
  },
};

function NavItem({ href, label, hint, icon, tone = 'main', active, collapsed }) {
  const t = TONE[tone];
  return (
    <Link
      href={href}
      aria-current={active ? 'page' : undefined}
      title={collapsed ? label : undefined}
      className={`group flex items-center gap-3 rounded-2xl p-2 transition-all duration-200 ${active ? t.active : t.idle} ${collapsed ? 'justify-center' : ''}`}
    >
      <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-colors ${active ? t.iconActive : t.icon}`}>
        <Icon name={icon} />
      </span>
      {!collapsed && (
        <span className="min-w-0 leading-tight">
          <span className={`block truncate text-[0.95rem] ${active ? 'font-semibold' : 'font-medium'}`}>{label}</span>
          {hint && <span className={`block truncate text-xs ${active ? 'text-white/80' : 'text-gray-400'}`}>{hint}</span>}
        </span>
      )}
    </Link>
  );
}

function SectionLabel({ children, collapsed }) {
  if (collapsed) return <div className="mx-auto my-3 h-px w-8 bg-gray-200" />;
  return <div className="mb-2 mt-6 px-3 text-[0.7rem] font-semibold uppercase tracking-[0.14em] text-gray-400">{children}</div>;
}

// โลโก้ — sidebar จอใหญ่ (มี onToggle) กดเพื่อย่อ/ขยายแถบเมนู · จอเล็กเป็นลิงก์ไปหน้าหลัก
function Brand({ collapsed, onToggle }) {
  const cls = `group flex items-center gap-3 text-left ${collapsed ? 'justify-center' : ''}`;
  const inner = (
    <>
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-white p-1.5 shadow-lg shadow-emerald-500/20 ring-1 ring-emerald-100 transition-transform duration-300 group-hover:rotate-6 group-hover:scale-105">
        <Image src={logo} alt="" className="h-full w-full object-contain" priority />
      </span>
      {!collapsed && (
        <span className="leading-tight">
          <span className="block text-lg font-bold text-gray-800">HERB Center</span>
          <span className="block text-xs text-emerald-600">ฐานข้อมูลรหัสยาสมุนไพร</span>
        </span>
      )}
    </>
  );
  if (onToggle) {
    const label = collapsed ? 'ขยายแถบเมนู' : 'ย่อแถบเมนู';
    return (
      <button type="button" onClick={onToggle} aria-label={label} title={label} aria-expanded={!collapsed} className={cls}>
        {inner}
      </button>
    );
  }
  return (
    <Link href="/" className={cls} title="HERB Center">
      {inner}
    </Link>
  );
}

// เนื้อหาในแถบเมนู — ใช้ทั้ง sidebar จอใหญ่และลิ้นชักจอเล็ก
function NavBody({ pathname, user, collapsed, onToggle }) {
  const on = (href) => pathname === href || pathname.startsWith(`${href}/`);
  const next = pathname === '/login' ? '/' : pathname;
  const staff = user
    ? [
        { href: '/stats', label: 'สรุป', icon: 'chart', tone: 'gold' },
        { href: '/analysis', label: 'วิเคราะห์รหัสยา', icon: 'analysis', tone: 'gold' },
        user.targets && { href: '/targets', label: 'ค่าเป้าหมาย', icon: 'target', tone: 'gold' },
        user.admin && { href: '/admin', label: 'ผู้ดูแลระบบ', icon: 'lock', tone: 'gold' },
        user.dev && { href: '/dev', label: 'ผู้พัฒนา', icon: 'code', tone: 'dev' },
      ].filter(Boolean)
    : [];

  return (
    <div className="relative flex h-full flex-col overflow-hidden">
      {/* แสงไล่สีตกแต่ง */}
      <div className="pointer-events-none absolute -bottom-24 -left-16 h-64 w-64 rounded-full bg-emerald-200/40 blur-3xl" />
      <div className="pointer-events-none absolute -right-20 top-40 h-48 w-48 rounded-full bg-teal-100/50 blur-3xl" />

      <div className={`relative flex items-center px-4 pb-5 pt-5 ${collapsed ? 'justify-center' : ''}`}>
        <Brand collapsed={collapsed} onToggle={onToggle} />
      </div>

      <nav aria-label="เมนูหลัก" className="relative flex-1 overflow-y-auto px-3 pb-4">
        <div className="space-y-1">
          {NAV.map((n) => (
            <NavItem key={n.href} {...n} active={isActive(pathname, n)} collapsed={collapsed} />
          ))}
        </div>

        {staff.length > 0 && (
          <>
            <SectionLabel collapsed={collapsed}>สำหรับเจ้าหน้าที่</SectionLabel>
            <div className="space-y-1">
              {staff.map((a) => (
                <NavItem key={a.href} {...a} active={on(a.href)} collapsed={collapsed} />
              ))}
            </div>
          </>
        )}
      </nav>

      {/* ล่างสุด: ผู้ใช้ / เข้าสู่ระบบ */}
      <div className="relative border-t border-emerald-100/70 p-3">
        {user === undefined ? (
          <div className="h-14 animate-pulse rounded-2xl bg-gray-100" />
        ) : user ? (
          <form action={logout} className={`flex items-center gap-3 rounded-2xl bg-white/80 p-2 ring-1 ring-gray-100 ${collapsed ? 'flex-col' : ''}`}>
            <span
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-emerald-400 to-teal-600 text-sm font-bold text-white shadow-md shadow-emerald-500/30"
              title={collapsed ? `${user.name || ''} · ${user.roleLabel}` : undefined}
            >
              {(user.name || '?').trim().charAt(0)}
            </span>
            {!collapsed && (
              <span className="min-w-0 flex-1 text-sm leading-tight">
                <span className="block truncate font-semibold text-gray-800">{user.name || 'ไม่ระบุชื่อ'}</span>
                <span className="text-xs text-gray-500">{user.roleLabel}</span>
              </span>
            )}
            <button
              type="submit"
              title="ออกจากระบบ"
              aria-label="ออกจากระบบ"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-gray-400 transition-colors hover:bg-rose-50 hover:text-rose-600"
            >
              <Icon name="logout" />
            </button>
          </form>
        ) : (
          <Link
            href={`/login?next=${encodeURIComponent(next)}`}
            title={collapsed ? 'เข้าสู่ระบบ' : undefined}
            className={`flex items-center gap-3 rounded-2xl border border-amber-300 bg-gradient-to-r from-amber-50 to-amber-100 p-2 font-semibold text-amber-800 transition-all hover:from-amber-300 hover:to-amber-400 hover:text-amber-950 ${
              on('/login') ? 'from-amber-300 to-amber-400 text-amber-950' : ''
            } ${collapsed ? 'justify-center' : ''}`}
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/70">
              <Icon name="lock" />
            </span>
            {!collapsed && (
              <span className="leading-tight">
                <span className="block">เข้าสู่ระบบ</span>
                <span className="block text-xs font-normal opacity-80">ด้วย ThaiD สำหรับเจ้าหน้าที่</span>
              </span>
            )}
          </Link>
        )}
      </div>
    </div>
  );
}

export default function SiteNav() {
  const pathname = usePathname() || '/';
  const [user, setUser] = useState(undefined);
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    setCollapsed(document.documentElement.dataset.sidebar === 'collapsed');
  }, []);

  useEffect(() => {
    let alive = true;
    fetch('/api/auth/me', { cache: 'no-store' })
      .then((r) => r.json())
      .then((j) => alive && setUser(j.user))
      .catch(() => alive && setUser(null));
    setOpen(false); // เปลี่ยนหน้าแล้วปิดลิ้นชัก
    return () => {
      alive = false;
    };
  }, [pathname]);

  // ลิ้นชักจอเล็ก: ปิดด้วย Esc + ล็อกการเลื่อนหน้าหลัก
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
    };
  }, [open]);

  function toggle() {
    const v = !collapsed;
    setCollapsed(v);
    document.documentElement.dataset.sidebar = v ? 'collapsed' : 'open';
    try {
      localStorage.setItem('sidebar', v ? 'collapsed' : 'open');
    } catch {
      // เบราว์เซอร์ไม่ให้เก็บค่า — ใช้ได้เฉพาะหน้านี้
    }
  }

  return (
    <>
      {/* จอใหญ่: sidebar ติดซ้าย */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 hidden border-r border-emerald-100/70 bg-gradient-to-b from-white via-white to-emerald-50/70 shadow-[4px_0_24px_-12px_rgba(6,95,70,0.15)] transition-[width] duration-300 lg:block ${
          collapsed ? 'w-20' : 'w-64 xl:w-72'
        }`}
      >
        <NavBody pathname={pathname} user={user} collapsed={collapsed} onToggle={toggle} />
      </aside>

      {/* จอเล็ก: แถบบน + ปุ่มเปิดลิ้นชัก */}
      <header className="sticky top-0 z-40 flex items-center justify-between gap-3 border-b border-emerald-100 bg-white/90 px-4 py-2.5 backdrop-blur lg:hidden">
        <Brand collapsed={false} />
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-expanded={open}
          aria-controls="mobile-menu"
          aria-label="เปิดเมนู"
          className="flex h-11 w-11 items-center justify-center rounded-xl border border-gray-200 text-gray-700 transition-colors hover:bg-emerald-50"
        >
          <Svg className="h-6 w-6">
            <path d="M4 7h16M4 12h16M4 17h10" />
          </Svg>
        </button>
      </header>

      <div className={`fixed inset-0 z-50 lg:hidden ${open ? '' : 'pointer-events-none'}`} aria-hidden={!open}>
        <div className={`absolute inset-0 bg-gray-900/30 backdrop-blur-sm transition-opacity duration-300 ${open ? 'opacity-100' : 'opacity-0'}`} onClick={() => setOpen(false)} />
        <div
          id="mobile-menu"
          className={`absolute inset-y-0 left-0 w-[85%] max-w-xs bg-gradient-to-b from-white via-white to-emerald-50 shadow-2xl transition-transform duration-300 ${
            open ? 'translate-x-0' : '-translate-x-full'
          }`}
        >
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="ปิดเมนู"
            className="absolute right-3 top-5 z-10 flex h-9 w-9 items-center justify-center rounded-lg text-gray-500 hover:bg-emerald-50"
          >
            <Svg>
              <path d="M6 6l12 12M18 6 6 18" />
            </Svg>
          </button>
          {open && <NavBody pathname={pathname} user={user} collapsed={false} />}
        </div>
      </div>
    </>
  );
}
