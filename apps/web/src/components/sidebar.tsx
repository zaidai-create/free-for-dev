"use client";

import {
  ArrowDownLeft, ArrowUpRight, BookOpen, BookText, Bot, Building2, CalendarClock, ChartColumn, ChartLine, ChevronRight,
  ClipboardCheck, FileCheck2, FileText, ListTodo, Wallet, FolderSearch, History, Landmark, LayoutDashboard, LogOut, Menu, Scale,
  Settings, Target, X, type LucideIcon,
} from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { NAV, type NavIcon } from "@/lib/nav";

const ICONS: Record<NavIcon, LucideIcon> = {
  today: ListTodo, forecast: Wallet, overview: LayoutDashboard, clients: Building2, agents: Bot, documents: FileText, books: BookOpen, ledger: BookText,
  bank: Landmark, payable: ArrowUpRight, receivable: ArrowDownLeft, reports: ChartColumn, budget: Target,
  cfo: ChartLine, tax: Scale, returns: FileCheck2, calendar: CalendarClock, audit: FolderSearch, approvals: ClipboardCheck, activity: History,
  settings: Settings,
};

export function initials(name: string): string {
  return (
    name
      .replace(/,.*$/, "")
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join("") || "?"
  );
}

export function Logo() {
  return (
    <svg viewBox="0 0 40 40" className="size-10 shrink-0" aria-hidden>
      <defs>
        <linearGradient id="logo-a" x1="0" x2="1" y1="0" y2="1">
          <stop offset="0%" stopColor="#60a5fa" />
          <stop offset="100%" stopColor="#2563eb" />
        </linearGradient>
      </defs>
      <path d="M9 6h22a3 3 0 0 1 0 6H15v5h12a3 3 0 0 1 0 6H15v11a3 3 0 0 1-6 0V6Z" fill="url(#logo-a)" />
      <path d="M9 6h22a3 3 0 0 1 0 6H9Z" fill="#93c5fd" opacity="0.55" />
    </svg>
  );
}

export function Sidebar({
  userName,
  userRole,
  counts,
}: {
  userName: string;
  userRole: string;
  counts: { approvals: number; clients: number };
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const isActive = (href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));
  const collapse = open ? "flex" : "hidden lg:flex";

  return (
    <aside className="navy-panel relative z-20 flex w-full shrink-0 flex-col text-white lg:sticky lg:top-0 lg:h-dvh lg:w-[264px] lg:rounded-r-[28px]">
      <div className="flex h-20 items-center gap-3 px-6">
        <Logo />
        <span className="flex-1 text-[22px] leading-7 font-bold tracking-tight">
          Financey
        </span>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-controls="sections"
          className="inline-flex h-11 items-center gap-2 rounded-xl px-3 text-sm font-medium hover:bg-white/10 lg:hidden"
        >
          {open ? <X size={18} strokeWidth={1.75} aria-hidden /> : <Menu size={18} strokeWidth={1.75} aria-hidden />}
          Menu
        </button>
      </div>
      <div className="mx-5 hidden h-px bg-white/10 lg:block" />

      <nav id="sections" aria-label="Sections" className={`${collapse} flex-1 flex-col overflow-y-auto px-4 pt-5 pb-4`}>
        {NAV.map((group) => (
          <div key={group.group ?? "main"} className="mb-4">
            {group.group ? (
              <p className="mt-2 mb-2 px-3 text-[11px] font-semibold tracking-[0.12em] text-white/45 uppercase">
                {group.group}
              </p>
            ) : null}
            <ul className="flex flex-col gap-0.5">
              {group.items.map((item) => {
                const Icon = ICONS[item.icon];
                const active = isActive(item.href);
                const badge = item.badge ? counts[item.badge] : 0;
                return (
                  <li key={item.href} className="relative">
                    {active ? (
                      <motion.span
                        layoutId="nav-active"
                        className="glow-button absolute inset-0 rounded-2xl ring-1 ring-white/20"
                        transition={{ type: "spring", stiffness: 420, damping: 34 }}
                      />
                    ) : null}
                    <Link
                      href={item.href}
                      aria-current={active ? "page" : undefined}
                      onClick={() => setOpen(false)}
                      className={`relative flex h-11 items-center gap-3 rounded-2xl px-3 text-[14.5px] transition-colors ${
                        active ? "font-medium text-white" : "text-white/80 hover:bg-white/6 hover:text-white"
                      }`}
                    >
                      <span
                        className={`grid size-8 place-items-center rounded-xl ${active ? "bg-white/20" : ""}`}
                      >
                        <Icon size={18} strokeWidth={1.75} aria-hidden />
                      </span>
                      <span className="min-w-0 flex-1 truncate">{item.label}</span>
                      {badge > 0 ? (
                        <span className="num grid h-5 min-w-5 place-items-center rounded-full bg-orange px-1.5 text-[11px] font-semibold text-white">
                          {badge}
                          <span className="sr-only"> {item.badge === "approvals" ? "pending" : "need attention"}</span>
                        </span>
                      ) : null}
                      {item.chevron ? <ChevronRight size={16} className="text-white/50" aria-hidden /> : null}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className={`${collapse} m-4 mt-0 items-center gap-3 rounded-2xl border border-white/10 bg-white/6 p-3`}>
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-gradient-to-br from-blue-300 to-blue-600 text-sm font-semibold text-white">
          {initials(userName)}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{userName}</p>
          <p className="truncate text-xs text-white/60">{userRole}</p>
        </div>
        <form action="/auth/signout" method="post">
          <button
            type="submit"
            className="grid size-9 place-items-center rounded-xl text-white/70 hover:bg-white/10 hover:text-white"
            aria-label="Sign out"
            title="Sign out"
          >
            <LogOut size={17} strokeWidth={1.75} aria-hidden />
          </button>
        </form>
      </div>
    </aside>
  );
}
