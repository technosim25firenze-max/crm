"use client";
import { useState } from "react";
import NavLink from "@/components/nav-link";
import { useNav } from "@/components/nav-provider";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { CalendarDays, ChevronsLeft, ChevronsRight, Megaphone, Settings, Sun, TrendingUp, Users, Wallet } from "lucide-react";
import { cn } from "@/lib/utils";
import { t } from "@/lib/i18n/it";

const ICONS = { dashboard: Sun, sales: TrendingUp, bookings: CalendarDays, contacts: Users, finance: Wallet, marketing: Megaphone, settings: Settings };
export type NavKey = keyof typeof ICONS;
export interface NavItem { key: NavKey; href: string; match: string[] }

export function Sidebar({ items }: { items: NavItem[] }) {
  const pathname = usePathname();
  const target = useNav()?.target;
  const current = target ? target.split("?")[0] : pathname;
  const [collapsed, setCollapsed] = useState(false);
  const link = ({ key, href, match }: NavItem, mobile: boolean) => {
    const Icon = ICONS[key];
    const active = match.some((m) => current === m || current.startsWith(m + "/"));
    return (
      <NavLink key={key} href={href} title={t.nav[key]} aria-current={active ? "page" : undefined}
        className={cn("flex items-center rounded-control transition-colors duration-150",
          mobile ? "min-w-0 flex-1 flex-col gap-0.5 py-1.5 text-[9px] [&>span]:max-w-full [&>span]:truncate" : "h-10 gap-3 px-3 text-sm",
          active ? "bg-linear-to-r from-brand/16 to-brand/4 text-foreground shadow-[inset_0_0_0_1px_var(--border)]" : "text-muted hover:bg-hover hover:text-foreground")}>
        <Icon size={18} className={active ? "text-brand" : ""} />
        {(mobile || !collapsed) && <span>{t.nav[key]}</span>}
      </NavLink>
    );
  };
  return (
    <>
    <nav className="fixed inset-x-0 bottom-0 z-30 flex gap-0.5 border-t border-border bg-popover px-1 py-1 md:hidden" aria-label="Principale">{items.map((i) => link(i, true))}</nav>
    <aside className={cn("glass sticky top-3 my-3 ml-3 hidden h-[calc(100dvh-1.5rem)] shrink-0 flex-col rounded-modal border border-border shadow-card transition-[width] duration-200 ease-out md:flex", collapsed ? "w-[72px]" : "w-56")}>
      <div className="flex h-16 items-center gap-2.5 px-5">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-control bg-ink"><Image src="/logo.png" alt={t.app.name} width={24} height={24} /></span>
        {!collapsed && <span className="text-sm font-semibold tracking-wide">{t.app.name}</span>}
      </div>
      <nav className="flex-1 space-y-0.5 px-3 py-4" aria-label="Principale">{items.map((i) => link(i, false))}</nav>
      <button onClick={() => setCollapsed(!collapsed)} aria-label={collapsed ? "Espandi menu" : "Comprimi menu"}
        className="m-3 flex h-9 items-center justify-center rounded-control text-muted hover:bg-hover hover:text-foreground">
        {collapsed ? <ChevronsRight size={18} /> : <ChevronsLeft size={18} />}
      </button>
    </aside>
    </>
  );
}
