"use client";

import {
  ArrowDownLeft, ArrowUpRight, BookOpen, Bot, Building2, ChartColumn, ChartLine, ClipboardCheck,
  FileText, FolderSearch, History, Landmark, LayoutDashboard, LogOut, Menu, Scale, Settings, X,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { NAV, type NavItem } from "@/lib/nav";

const ICONS: Record<NavItem["icon"], LucideIcon> = {
  overview: LayoutDashboard,
  clients: Building2,
  agents: Bot,
  documents: FileText,
  books: BookOpen,
  bank: Landmark,
  payable: ArrowUpRight,
  receivable: ArrowDownLeft,
  reports: ChartColumn,
  cfo: ChartLine,
  tax: Scale,
  audit: FolderSearch,
  approvals: ClipboardCheck,
  activity: History,
  settings: Settings,
};

export function Sidebar({
  userName,
  userRole,
  pendingApprovals,
}: {
  userName: string;
  userRole: string;
  pendingApprovals: number;
}) {
  const pathname = usePathname();
  // On a phone the menu is closed until asked for, so the page content comes first.
  const [open, setOpen] = useState(false);
  const collapse = open ? "flex" : "hidden md:flex";
  const isActive = (href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));

  return (
    <aside className="flex w-full shrink-0 flex-col border-b border-line bg-surface md:sticky md:top-0 md:h-dvh md:w-64 md:border-r md:border-b-0">
      <div className="flex h-16 items-center gap-2.5 border-line px-5 md:border-b">
        <span className="grid size-7 place-items-center rounded-md bg-accent font-mono text-[13px] font-semibold text-accent-ink">
          F
        </span>
        <span className="flex-1 font-semibold tracking-tight">Finance Operations</span>
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          aria-controls="sections"
          className="-mr-2 inline-flex h-11 items-center gap-2 rounded-control px-3 text-sm font-medium hover:bg-sunken md:hidden"
        >
          {open ? <X size={18} strokeWidth={1.75} aria-hidden /> : <Menu size={18} strokeWidth={1.75} aria-hidden />}
          Menu
        </button>
      </div>

      <nav id="sections" aria-label="Sections" className={`${collapse} flex-1 flex-col overflow-y-auto px-3 py-4`}>
        {NAV.map((group) => (
          <div key={group.group} className="mb-5">
            <p className="mb-1 px-2 text-[11px] font-semibold tracking-wider text-faint uppercase">
              {group.group}
            </p>
            <ul>
              {group.items.map((item) => {
                const Icon = ICONS[item.icon];
                const active = isActive(item.href);
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      aria-current={active ? "page" : undefined}
                      onClick={() => setOpen(false)}
                      className={`flex h-9 items-center gap-2.5 rounded-control px-2 text-sm transition-colors ${
                        active
                          ? "bg-accent-soft font-medium text-accent"
                          : "text-ink hover:bg-sunken"
                      }`}
                    >
                      <Icon size={17} strokeWidth={1.75} aria-hidden className="shrink-0" />
                      <span className="min-w-0 flex-1 truncate">{item.label}</span>
                      {item.href === "/approvals" && pendingApprovals > 0 ? (
                        <span className="num rounded-full bg-warn-soft px-1.5 text-xs font-medium text-warn">
                          {pendingApprovals}
                          <span className="sr-only"> pending</span>
                        </span>
                      ) : null}
                      {item.stage ? (
                        <span className="font-mono text-[10px] text-faint">Stage {item.stage}</span>
                      ) : null}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className={`${collapse} items-center gap-3 border-t border-line px-4 py-3`}>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{userName}</p>
          <p className="truncate text-xs text-muted">{userRole}</p>
        </div>
        <form action="/auth/signout" method="post">
          <button
            type="submit"
            className="grid size-9 place-items-center rounded-control text-muted hover:bg-sunken hover:text-ink"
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
