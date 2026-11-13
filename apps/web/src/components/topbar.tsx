"use client";

import { Bell, Building2, CalendarDays, ChevronDown, CornerDownLeft, FileText, Moon, Search, Sun } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { NAV } from "@/lib/nav";
import { initials } from "./sidebar";

type Pending = { id: string; summary: string; client: string };

// The theme lives on <html data-theme>, set before paint by the root layout. Reading it from
// there keeps this button in step with any other tab or control that changes it.
function subscribeTheme(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => observer.disconnect();
}

function ThemeToggle() {
  const theme = useSyncExternalStore(
    subscribeTheme,
    () => document.documentElement.dataset.theme ?? "light",
    () => null,
  );
  const toggle = () => {
    const next = theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem("theme", next);
    } catch {
      // Not saved; the switch still applies to this visit.
    }
  };
  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
      className="card grid size-12 place-items-center rounded-full text-ink hover:text-accent"
    >
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={theme ?? "none"}
          initial={{ rotate: -90, opacity: 0, scale: 0.6 }}
          animate={{ rotate: 0, opacity: 1, scale: 1 }}
          exit={{ rotate: 90, opacity: 0, scale: 0.6 }}
          transition={{ duration: 0.25 }}
        >
          {theme === "dark" ? <Moon size={20} strokeWidth={1.75} aria-hidden /> : <Sun size={20} strokeWidth={1.75} aria-hidden />}
        </motion.span>
      </AnimatePresence>
    </button>
  );
}

function Notifications({ pending, total }: { pending: Pending[]; total: number }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);
  return (
    <div className="relative" ref={ref}>
      <motion.button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label={`${total} approvals waiting`}
        className="card relative grid size-12 place-items-center rounded-full text-ink hover:text-accent"
        animate={total > 0 ? { rotate: [0, -14, 12, -8, 6, 0] } : undefined}
        transition={{ delay: 1, duration: 0.7 }}
      >
        <Bell size={20} strokeWidth={1.75} aria-hidden />
        {total > 0 ? (
          <span className="num absolute -top-0.5 -right-0.5 grid h-5 min-w-5 place-items-center rounded-full bg-bad px-1 text-[11px] font-semibold text-white ring-2 ring-canvas">
            {total > 99 ? "99+" : total}
          </span>
        ) : null}
      </motion.button>
      <AnimatePresence>
        {open ? (
          <motion.div
            initial={{ opacity: 0, y: -6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.98 }}
            transition={{ duration: 0.18 }}
            className="card absolute right-0 z-40 mt-3 w-[min(360px,calc(100vw-32px))] overflow-hidden bg-surface p-2"
          >
            <p className="px-3 pt-2 pb-1 text-xs font-semibold tracking-wide text-muted uppercase">Waiting for you</p>
            {pending.length === 0 ? (
              <p className="px-3 py-4 text-sm text-muted">Nothing is waiting for a decision.</p>
            ) : (
              <ul>
                {pending.map((p) => (
                  <li key={p.id}>
                    <Link
                      href="/approvals"
                      onClick={() => setOpen(false)}
                      className="block rounded-xl px-3 py-2.5 hover:bg-sunken"
                    >
                      <p className="line-clamp-1 text-sm font-medium">{p.summary}</p>
                      <p className="text-xs text-muted">{p.client}</p>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            <Link href="/approvals" onClick={() => setOpen(false)} className="block rounded-xl px-3 py-2 text-sm font-medium text-accent hover:bg-sunken">
              Open the Approval Center
            </Link>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

type Entry = { label: string; hint: string; href: string; kind: "page" | "client" };

function CommandPalette({ clients }: { clients: { id: string; name: string }[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);

  const entries: Entry[] = useMemo(
    () => [
      ...NAV.flatMap((g) => g.items).map((i) => ({ label: i.label, hint: "Page", href: i.href, kind: "page" as const })),
      ...clients.map((c) => ({ label: c.name, hint: "Client", href: `/clients/${c.id}`, kind: "client" as const })),
    ],
    [clients],
  );
  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (q ? entries.filter((e) => e.label.toLowerCase().includes(q)) : entries).slice(0, 8);
  }, [entries, query]);

  const go = useCallback(
    (entry: Entry | undefined) => {
      if (!entry) return;
      setOpen(false);
      setQuery("");
      router.push(entry.href);
    },
    [router],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((v) => !v);
      }
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="card flex h-12 w-full max-w-md items-center gap-3 rounded-full px-5 text-left text-muted hover:text-ink"
      >
        <Search size={19} strokeWidth={1.75} aria-hidden />
        <span className="flex-1 text-[15px]">Search anything...</span>
        <kbd className="hidden rounded-lg bg-sunken px-2 py-0.5 font-sans text-xs text-muted sm:inline">⌘ K</kbd>
      </button>
      <AnimatePresence>
        {open ? (
          <motion.div
            className="fixed inset-0 z-50 grid place-items-start bg-navy/30 px-4 pt-[12vh] backdrop-blur-sm"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onMouseDown={(e) => e.target === e.currentTarget && setOpen(false)}
          >
            <motion.div
              role="dialog"
              aria-label="Search"
              className="card mx-auto w-full max-w-xl overflow-hidden bg-surface"
              initial={{ y: -12, scale: 0.98 }}
              animate={{ y: 0, scale: 1 }}
              exit={{ y: -12, scale: 0.98 }}
              transition={{ duration: 0.18 }}
            >
              <div className="flex items-center gap-3 border-b border-line px-5">
                <Search size={19} strokeWidth={1.75} className="text-muted" aria-hidden />
                <input
                  autoFocus
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setIndex(0);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "ArrowDown") setIndex((i) => Math.min(i + 1, results.length - 1));
                    if (e.key === "ArrowUp") setIndex((i) => Math.max(i - 1, 0));
                    if (e.key === "Enter") go(results[index]);
                  }}
                  placeholder="Go to a page or a client"
                  aria-label="Search pages and clients"
                  className="h-14 flex-1 bg-transparent text-[16px] outline-none placeholder:text-faint"
                />
              </div>
              <ul className="max-h-80 overflow-y-auto p-2">
                {results.length === 0 ? <li className="px-3 py-6 text-center text-sm text-muted">No matches</li> : null}
                {results.map((r, i) => (
                  <li key={r.href}>
                    <button
                      type="button"
                      onMouseEnter={() => setIndex(i)}
                      onClick={() => go(r)}
                      className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left ${i === index ? "bg-accent-soft text-accent" : ""}`}
                    >
                      {r.kind === "client" ? <Building2 size={17} aria-hidden /> : <FileText size={17} aria-hidden />}
                      <span className="flex-1 font-medium">{r.label}</span>
                      <span className="text-xs text-muted">{r.hint}</span>
                      {i === index ? <CornerDownLeft size={15} aria-hidden /> : null}
                    </button>
                  </li>
                ))}
              </ul>
            </motion.div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </>
  );
}

export function Topbar({
  userName,
  pending,
  pendingTotal,
  clients,
  today,
}: {
  userName: string;
  pending: Pending[];
  pendingTotal: number;
  clients: { id: string; name: string }[];
  today: string;
}) {
  return (
    <div className="mb-6 flex flex-wrap items-center gap-3">
      <div className="min-w-0 flex-1">
        <CommandPalette clients={clients} />
      </div>
      <div className="flex items-center gap-3">
        <span className="card hidden h-12 items-center gap-2.5 rounded-full px-4 text-sm font-medium md:inline-flex">
          <CalendarDays size={18} strokeWidth={1.75} className="text-accent" aria-hidden />
          <span className="num">{today}</span>
          <ChevronDown size={15} className="text-muted" aria-hidden />
        </span>
        <ThemeToggle />
        <Notifications pending={pending} total={pendingTotal} />
        <Link
          href="/settings"
          aria-label="Your account"
          className="relative grid size-12 place-items-center rounded-full bg-gradient-to-br from-blue-100 to-blue-300 text-[15px] font-semibold text-navy ring-2 ring-white dark:from-blue-500 dark:to-blue-800 dark:text-white"
        >
          {initials(userName)}
          <span className="absolute right-0.5 bottom-0.5 size-3 rounded-full bg-good ring-2 ring-white" aria-hidden />
        </Link>
      </div>
    </div>
  );
}
