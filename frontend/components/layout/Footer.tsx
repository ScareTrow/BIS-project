import Link from 'next/link';

export default function Footer() {
  return <footer className="mt-8 border-t border-gray-200 bg-white">
    <div className="container mx-auto flex flex-wrap items-center justify-between gap-2 px-4 py-4 text-sm text-gray-600">
      <p>© 2026 ASAR — платформа взаимопомощи. ASAR не заменяет экстренные службы: при угрозе жизни звоните 112.</p>
      <Link href="/about" className="text-primary hover:underline">О проекте</Link>
    </div>
  </footer>;
}
