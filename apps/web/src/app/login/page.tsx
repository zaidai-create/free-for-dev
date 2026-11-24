import type { Metadata } from "next";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };

/** One real-looking entry from a ledger page: a supplier bill, booked and balanced. */
const ROWS = [
  { date: "13/11", account: "5400 Freight and Cartage", dr: "21,340", cr: "" },
  { date: "", account: "    2100 Trade Payables", dr: "", cr: "21,340" },
];

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ reason?: string }>;
}) {
  const { reason } = await searchParams;
  return (
    <main className="grid min-h-dvh lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <section className="flex flex-col justify-between px-6 py-8 sm:px-12 lg:px-16">
        <div className="flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-[12px] bg-ink font-bold text-canvas" aria-hidden>
            F
          </span>
          <span className="text-[22px] font-bold tracking-tight">Financey</span>
        </div>

        <div className="mx-auto w-full max-w-sm py-12">
          <p className="mb-3 text-[13px] font-semibold tracking-[0.14em] text-accent uppercase">For CA firms</p>
          <h1 className="text-[34px] leading-[40px] font-bold tracking-tight">Sign in to your firm&apos;s books</h1>
          <p className="mt-2 mb-8 text-muted">
            Accounts are created by a partner at your firm. There is no public sign-up.
          </p>
          {reason === "inactive" ? (
            <p role="alert" className="mb-4 rounded-control bg-warn-soft px-3 py-2 text-sm text-warn">
              This account is not active. Ask a partner to restore it.
            </p>
          ) : null}
          <LoginForm />
          <p className="mt-6 text-[13px] text-muted">
            Forgot your password? Ask a partner at your firm to reset it.
          </p>
        </div>

        <p className="text-[13px] text-faint">Every entry is approved by a person before it reaches the books.</p>
      </section>

      <aside className="navy-panel relative hidden overflow-hidden lg:flex lg:flex-col lg:justify-center lg:px-14" aria-hidden>
        <div className="login-ledger mx-auto w-full max-w-[520px] rounded-[18px] bg-[#f7f3ea] p-7 text-[#1f2430] shadow-[0_40px_80px_rgba(0,0,0,0.35)]">
          <div className="mb-4 flex items-baseline justify-between border-b-2 border-[#1f2430] pb-2">
            <span className="font-semibold">General journal</span>
            <span className="num text-sm">November 2026</span>
          </div>
          <div className="num grid grid-cols-[52px_1fr_88px_88px] gap-y-0 font-mono text-[14px]">
            <span className="border-b border-[#d9d1c0] py-2 text-[12px] text-[#6b6558]">Date</span>
            <span className="border-b border-[#d9d1c0] py-2 text-[12px] text-[#6b6558]">Account</span>
            <span className="border-b border-[#d9d1c0] py-2 text-right text-[12px] text-[#6b6558]">Debit</span>
            <span className="border-b border-[#d9d1c0] py-2 text-right text-[12px] text-[#6b6558]">Credit</span>
            {ROWS.map((r, i) => (
              <div key={r.account} className="login-row contents" style={{ ["--i" as string]: i }}>
                <span className="login-ink border-b border-[#e6dfd0] py-3">{r.date}</span>
                <span className="login-ink border-b border-[#e6dfd0] py-3 whitespace-pre">{r.account}</span>
                <span className="login-ink border-b border-[#e6dfd0] py-3 text-right">{r.dr}</span>
                <span className="login-ink border-b border-[#e6dfd0] py-3 text-right">{r.cr}</span>
              </div>
            ))}
            <span className="col-span-2 pt-3 text-[12px] text-[#6b6558]">Totals</span>
            <span className="login-total pt-3 text-right font-bold">21,340</span>
            <span className="login-total pt-3 text-right font-bold">21,340</span>
          </div>
          <div className="mt-6 flex items-center justify-between">
            <span className="text-[13px] text-[#6b6558]">Leopards Courier · LCS-11238</span>
            <span className="login-stamp rounded-[6px] border-2 border-[#1d7a4f] px-3 py-1 text-[13px] font-bold tracking-[0.12em] text-[#1d7a4f] uppercase">
              Balanced · Approved
            </span>
          </div>
        </div>
        <p className="mx-auto mt-10 max-w-[520px] text-[15px] leading-relaxed text-white/75">
          Eight AI agents read the bills, write the entries and match the bank. Your reviewer approves every one before it
          is posted.
        </p>
      </aside>
    </main>
  );
}
