"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function NavLink({ href, children, count }: { href: string; children: React.ReactNode; count?: number }) {
  const path = usePathname();
  const active = href === "/" ? path === "/" : path === href || path.startsWith(`${href}/`);
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`flex items-center justify-between gap-2 rounded-lg px-3 py-1.5 text-sm font-medium whitespace-nowrap transition-colors ${
        active ? "bg-ink-100 text-ink-900" : "text-ink-600 hover:bg-ink-50 hover:text-ink-900"
      }`}
    >
      {children}
      {count ? <span className="tabular rounded-full bg-amber-100 px-1.5 text-[11px] font-semibold text-amber-800">{count}</span> : null}
    </Link>
  );
}
