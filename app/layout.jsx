import '@fontsource/sarabun/300.css';
import '@fontsource/sarabun/400.css';
import '@fontsource/sarabun/600.css';
import '@fontsource/sarabun/700.css';
import './globals.css';
import { Suspense } from 'react';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import HideOnPaths from '@/components/HideOnPaths';
import NavProgress from '@/components/NavProgress';
import TableSort from '@/components/TableSort';

export const metadata = {
  title: 'HERB Center — ค้นหารหัสยาสมุนไพร',
  description: 'รวมรหัสยาแผนไทย 24 หลัก (กรมการแพทย์แผนไทยฯ) กับ TTMT Master (สมสท.) และ Drug Group',
};

// ตั้งความกว้าง sidebar ที่ผู้ใช้ย่อไว้ก่อนหน้าแสดงผล (กันหน้ากระตุก) — ค่าจาก localStorage ที่ SiteNav บันทึก
const SIDEBAR_SCRIPT = `try{if(localStorage.getItem('sidebar')==='collapsed')document.documentElement.dataset.sidebar='collapsed'}catch(e){}`;

export default function RootLayout({ children }) {
  return (
    <html lang="th" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: SIDEBAR_SCRIPT }} />
      </head>
      <body className="min-h-screen">
        <Suspense fallback={null}>
          <NavProgress />
        </Suspense>
        <Header />
        {/* กดหัวคอลัมน์ของทุกตารางเพื่อเรียงข้อมูล */}
        <TableSort />
        {/* เนื้อหาเว้นที่ให้ sidebar ด้านซ้าย (จอใหญ่) — ความกว้างตาม <html data-sidebar> ดู globals.css */}
        <div className="app-shell flex min-h-screen flex-col">
          <main className="flex-1">{children}</main>
          {/* หน้า login ไม่แสดง footer */}
          <HideOnPaths paths={['/login']}>
            <Footer />
          </HideOnPaths>
        </div>
      </body>
    </html>
  );
}
