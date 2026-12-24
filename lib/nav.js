// รายการเมนูหลัก — ใช้ทั้งแถบเมนูด้านข้าง (components/SiteNav.jsx) และ footer
// เมนูที่ต้อง login (สรุป, วิเคราะห์รหัสยา, ค่าเป้าหมาย, ผู้ดูแลระบบ, ผู้พัฒนา) อยู่ใน SiteNav
// also = หน้าย่อยที่นับว่าอยู่ใต้เมนูนั้น · icon = ชื่อไอคอนใน SiteNav · hint = คำอธิบายสั้นใต้ชื่อเมนู
export const NAV = [
  { href: '/', label: 'หน้าหลัก', icon: 'home', hint: 'ภาพรวมระบบ' },
  { href: '/search', label: 'ข้อมูลยา', also: ['/drug'], icon: 'search', hint: 'ค้นหารหัส 24 หลัก · Drug Group' },
  { href: '/kpi', label: 'มูลค่ายาสมุนไพร', icon: 'coins', hint: 'สิทธิ UC ทุกระดับพื้นที่' },
  { href: '/gmp', label: 'ยาสมุนไพร GMP', icon: 'shield', hint: 'มาตรฐานผู้ผลิต' },
  { href: '/drugcat', label: 'วิเคราะห์ DrugCat', icon: 'clipboard', hint: 'ตรวจ Drug Catalogue' },
];
