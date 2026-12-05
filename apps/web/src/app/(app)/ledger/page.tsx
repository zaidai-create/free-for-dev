import { BookText, FileText, Lock, Scale } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { ClientPicker } from "@/components/agent-controls";
import { Badge, EmptyState, PageHeader, Panel, inputClass, td, th } from "@/components/ui";
import { journalStatus, pickClient, visibleClients } from "@/lib/agent-data";
import { formatDate, formatPaisa, todayInPakistan } from "@/lib/format";
import { ACCOUNT_TYPES, type AccountType, type MovementRow, natural, normalSide, openingBalance, trialBalance, withRunningBalance } from "@/lib/ledger";
import { getViewer } from "@/lib/session";
import { getSupabase } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Ledger" };

const VIEWS = [
  { key: "trial", label: "Trial balance" },
  { key: "gl", label: "General ledger" },
  { key: "accounts", label: "Chart of accounts" },
] as const;
type View = (typeof VIEWS)[number]["key"];

const isDay = (v: string | undefined): v is string => /^\d{4}-\d{2}-\d{2}$/.test(v ?? "") && !Number.isNaN(Date.parse(v ?? ""));
const dayBefore = (day: string) => new Date(Date.parse(`${day}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
// Lines shown in one general-ledger view; a longer range says so and asks for a shorter one.
const GL_LIMIT = 500;

type Params = { client?: string; view?: string; as_at?: string; account?: string; from?: string; to?: string };

export default async function LedgerPage({ searchParams }: { searchParams: Promise<Params> }) {
  const sp = await searchParams;
  const viewer = await getViewer();
  if (!viewer.isFirmUser) {
    return (
      <>
        <PageHeader title="Ledger" />
        <Panel>
          <EmptyState icon={BookText} title="The ledger is kept by your accountants">
            Your profit and loss, balance sheet and cash flow are under Financial Reports.
          </EmptyState>
        </Panel>
      </>
    );
  }
  const clients = await visibleClients();
  const client = pickClient(clients, sp.client, true);
  const view: View = VIEWS.find((v) => v.key === sp.view)?.key ?? "trial";
  const today = todayInPakistan();
  const href = (extra: Record<string, string>) => `/ledger?${new URLSearchParams({ client, ...extra }).toString()}`;

  return (
    <>
      <PageHeader
        title="Ledger"
        lead="Posted entries only. Drafts waiting for approval are never counted. Every line opens its entry and source document."
        action={<ClientPicker clients={clients} value={client} all={false} />}
      />
      <div className="mb-5 flex flex-wrap gap-2" role="tablist" aria-label="Ledger view">
        {VIEWS.map((v) => (
          <Link
            key={v.key}
            href={href({ view: v.key })}
            role="tab"
            aria-selected={view === v.key}
            className={`rounded-full px-4 py-2 text-sm font-medium ${view === v.key ? "glow-button text-white" : "card hover:text-accent"}`}
          >
            {v.label}
          </Link>
        ))}
      </div>
      {!client ? (
        <Panel>
          <EmptyState icon={BookText} title="No client to show">
            Add a client, or ask a partner to put you on a client&apos;s team.
          </EmptyState>
        </Panel>
      ) : view === "trial" ? (
        <TrialBalanceView client={client} asAt={isDay(sp.as_at) ? sp.as_at : today} href={href} />
      ) : view === "gl" ? (
        <GeneralLedgerView client={client} account={sp.account} from={isDay(sp.from) ? sp.from : `${today.slice(0, 4)}-01-01`} to={isDay(sp.to) ? sp.to : today} />
      ) : (
        <AccountsView client={client} today={today} href={href} />
      )}
    </>
  );
}

async function movements(client: string, to?: string): Promise<MovementRow[]> {
  const supabase = await getSupabase();
  const { data, error } = await supabase.rpc("ledger_monthly", { p_client_id: client, ...(to ? { p_to: to } : {}) });
  if (error) throw new Error("The ledger could not be loaded.");
  return data.map((r) => ({ ...r, debit_paisa: Number(r.debit_paisa), credit_paisa: Number(r.credit_paisa) }));
}

async function TrialBalanceView({ client, asAt, href }: { client: string; asAt: string; href: (extra: Record<string, string>) => string }) {
  const tb = trialBalance(await movements(client, asAt));
  return (
    <>
      <Panel className="mb-5 flex flex-wrap items-end gap-3 p-5">
        <form action="/ledger" className="flex flex-wrap items-end gap-3">
          <input type="hidden" name="client" value={client} />
          <input type="hidden" name="view" value="trial" />
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            As at
            <input type="date" name="as_at" defaultValue={asAt} className={`${inputClass} w-44`} />
          </label>
          <button type="submit" className="h-11 rounded-xl border border-line-strong bg-surface px-4 text-sm font-semibold hover:bg-sunken">
            Show
          </button>
        </form>
        <p className="ms-auto flex items-center gap-2 text-sm" role="status">
          <Scale size={16} strokeWidth={1.75} aria-hidden />
          {tb.balanced ? (
            <Badge tone="good">Balances</Badge>
          ) : (
            <Badge tone="bad">Out by {formatPaisa(Math.abs(tb.totalDebit - tb.totalCredit))}</Badge>
          )}
        </p>
      </Panel>
      {tb.lines.length === 0 ? (
        <Panel>
          <EmptyState icon={Scale} title={`Nothing posted up to ${formatDate(asAt)}`}>
            Entries appear here once they are approved and posted.
          </EmptyState>
        </Panel>
      ) : (
        <Panel className="overflow-x-auto">
          <table className="w-full min-w-[340px] text-sm" aria-label={`Trial balance as at ${formatDate(asAt)}`}>
            <thead className="border-b border-line">
              <tr>
                <th className={th}>Account</th>
                <th className={`${th} hidden sm:table-cell`}>Type</th>
                <th className={`${th} text-right`}>Debit</th>
                <th className={`${th} text-right`}>Credit</th>
              </tr>
            </thead>
            <tbody>
              {tb.lines.map((l) => (
                <tr key={l.accountId} className="border-b border-line last:border-0 hover:bg-sunken/40">
                  <td className={td}>
                    <Link href={href({ view: "gl", account: l.accountId, to: asAt })} className="hover:text-accent hover:underline">
                      <span className="font-mono text-xs text-muted">{l.code}</span> {l.name}
                    </Link>
                  </td>
                  <td className={`${td} hidden text-muted sm:table-cell`}>{ACCOUNT_TYPES.find((t) => t.key === l.type)?.label}</td>
                  <td className={`${td} num text-right`}>{l.debit ? formatPaisa(l.debit) : ""}</td>
                  <td className={`${td} num text-right`}>{l.credit ? formatPaisa(l.credit) : ""}</td>
                </tr>
              ))}
            </tbody>
            <tfoot className="border-t-2 border-line-strong font-semibold">
              <tr>
                <td className={`${td} sm:hidden`}>Total</td>
                <td className={`${td} hidden sm:table-cell`} colSpan={2}>Total</td>
                <td className={`${td} num text-right`}>{formatPaisa(tb.totalDebit)}</td>
                <td className={`${td} num text-right`}>{formatPaisa(tb.totalCredit)}</td>
              </tr>
            </tfoot>
          </table>
        </Panel>
      )}
    </>
  );
}

async function GeneralLedgerView({ client, account, from, to }: { client: string; account?: string; from: string; to: string }) {
  const supabase = await getSupabase();
  const { data: accounts, error: accountsError } = await supabase
    .from("accounts")
    .select("id, code, name, type, is_group")
    .eq("client_id", client)
    .eq("is_group", false)
    .order("code");
  if (accountsError) throw new Error("The accounts could not be loaded.");
  const before = await movements(client, dayBefore(from));
  const active = new Set((await movements(client, to)).map((m) => m.account_id));
  const chosen = accounts.find((a) => a.id === account) ?? accounts.find((a) => active.has(a.id)) ?? accounts[0];

  const picker = (
    <Panel className="mb-5 p-5">
      <form action="/ledger" className="flex flex-wrap items-end gap-3">
        <input type="hidden" name="client" value={client} />
        <input type="hidden" name="view" value="gl" />
        <label className="flex min-w-60 flex-1 flex-col gap-1.5 text-sm font-medium">
          Account
          <select name="account" defaultValue={chosen?.id} className={inputClass}>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.code} {a.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          From
          <input type="date" name="from" defaultValue={from} className={`${inputClass} w-44`} />
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          To
          <input type="date" name="to" defaultValue={to} className={`${inputClass} w-44`} />
        </label>
        <button type="submit" className="h-11 rounded-xl border border-line-strong bg-surface px-4 text-sm font-semibold hover:bg-sunken">
          Show
        </button>
      </form>
    </Panel>
  );
  if (!chosen) {
    return (
      <>
        {picker}
        <Panel>
          <EmptyState icon={BookText} title="This client has no accounts yet">
            The chart of accounts is set up when the client is added.
          </EmptyState>
        </Panel>
      </>
    );
  }

  const type = chosen.type as AccountType;
  const { data: entries, error } = await supabase
    .from("journal_entries")
    .select("id, entry_date, memo, status, reversal_of, source_document_id, posted_at, journal_lines!inner(id, debit_paisa, credit_paisa, description, account_id)")
    .eq("client_id", client)
    .in("status", ["posted", "reversed"])
    .eq("journal_lines.account_id", chosen.id)
    .gte("entry_date", from)
    .lte("entry_date", to)
    .order("entry_date")
    .order("posted_at")
    .limit(GL_LIMIT);
  if (error) throw new Error("The ledger could not be loaded.");

  const opening = openingBalance(before, chosen.id);
  const lines = withRunningBalance(
    type,
    opening,
    entries.flatMap((e) =>
      e.journal_lines.map((l) => ({ entry: e, id: l.id, description: l.description, debit: Number(l.debit_paisa), credit: Number(l.credit_paisa) })),
    ),
  );
  const closing = lines.at(-1)?.balance ?? opening;
  const side = normalSide(type) === "debit" ? "Dr" : "Cr";
  const show = (n: number) => `${formatPaisa(Math.abs(n))} ${n < 0 ? (side === "Dr" ? "Cr" : "Dr") : side}`;

  return (
    <>
      {picker}
      <Panel className="overflow-x-auto">
        <table className="w-full min-w-[720px] text-sm" aria-label={`General ledger: ${chosen.code} ${chosen.name}`}>
          <thead className="border-b border-line">
            <tr>
              <th className={th}>Date</th>
              <th className={th}>Entry</th>
              <th className={`${th} text-right`}>Debit</th>
              <th className={`${th} text-right`}>Credit</th>
              <th className={`${th} text-right`}>Balance</th>
            </tr>
          </thead>
          <tbody>
            <tr className="border-b border-line bg-sunken/40">
              <td className={`${td} num text-muted`}>{formatDate(from)}</td>
              <td className={`${td} font-medium`}>Opening balance</td>
              <td className={td} />
              <td className={td} />
              <td className={`${td} num text-right font-medium`}>{show(opening)}</td>
            </tr>
            {lines.map((l) => (
              <tr key={l.id} className="border-b border-line hover:bg-sunken/40">
                <td className={`${td} num text-muted`}>{formatDate(l.entry.entry_date)}</td>
                <td className={td}>
                  <Link href={`/bookkeeping?entry=${l.entry.id}`} className="hover:text-accent hover:underline">
                    {l.entry.memo}
                  </Link>
                  <span className="ms-2 inline-flex flex-wrap items-center gap-2 align-middle">
                    {l.entry.status === "reversed" ? <Badge tone={journalStatus.reversed?.tone}>Reversed</Badge> : null}
                    {l.entry.reversal_of ? <Badge tone="neutral">Reversal</Badge> : null}
                    {l.entry.source_document_id ? (
                      <Link href={`/documents/${l.entry.source_document_id}`} className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline">
                        <FileText size={13} aria-hidden /> Document
                      </Link>
                    ) : null}
                  </span>
                  {l.description ? <span className="block text-xs text-muted">{l.description}</span> : null}
                </td>
                <td className={`${td} num text-right`}>{l.debit ? formatPaisa(l.debit) : ""}</td>
                <td className={`${td} num text-right`}>{l.credit ? formatPaisa(l.credit) : ""}</td>
                <td className={`${td} num text-right`}>{show(l.balance)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot className="border-t-2 border-line-strong font-semibold">
            <tr>
              <td className={td} colSpan={2}>
                Closing balance, {formatDate(to)}
              </td>
              <td className={`${td} num text-right`}>{formatPaisa(lines.reduce((s, l) => s + l.debit, 0))}</td>
              <td className={`${td} num text-right`}>{formatPaisa(lines.reduce((s, l) => s + l.credit, 0))}</td>
              <td className={`${td} num text-right`}>{show(closing)}</td>
            </tr>
          </tfoot>
        </table>
        {entries.length === GL_LIMIT ? (
          <p className="border-t border-line px-5 py-3 text-sm text-warn" role="status">
            Showing the first {GL_LIMIT} entries. Choose a shorter range to see the rest; the closing balance above covers only these.
          </p>
        ) : lines.length === 0 ? (
          <p className="border-t border-line px-5 py-3 text-sm text-muted">Nothing posted to this account in this range.</p>
        ) : null}
      </Panel>
    </>
  );
}

async function AccountsView({ client, today, href }: { client: string; today: string; href: (extra: Record<string, string>) => string }) {
  const supabase = await getSupabase();
  const [{ data: accounts, error }, rows] = await Promise.all([
    supabase.from("accounts").select("id, code, name, type, is_group, is_active, parent_id").eq("client_id", client).order("code"),
    movements(client, today),
  ]);
  if (error) throw new Error("The accounts could not be loaded.");
  if (accounts.length === 0) {
    return (
      <Panel>
        <EmptyState icon={BookText} title="This client has no accounts yet">
          The chart of accounts is set up when the client is added.
        </EmptyState>
      </Panel>
    );
  }
  const balance = new Map<string, number>();
  for (const r of rows) balance.set(r.account_id, (balance.get(r.account_id) ?? 0) + natural(r.account_type, r.debit_paisa, r.credit_paisa));

  return (
    <div className="flex flex-col gap-5">
      {ACCOUNT_TYPES.map((t) => {
        const inType = accounts.filter((a) => a.type === t.key);
        if (inType.length === 0) return null;
        return (
          <Panel key={t.key} className="overflow-x-auto">
            <table className="w-full text-sm" aria-label={t.label}>
              <caption className="border-b border-line px-5 py-3 text-left font-semibold">
                {t.label} <span className="font-normal text-muted">· normal balance {normalSide(t.key)}</span>
              </caption>
              <thead className="border-b border-line">
                <tr>
                  <th className={th}>Code</th>
                  <th className={th}>Name</th>
                  <th className={`${th} text-right`}>Balance today</th>
                </tr>
              </thead>
              <tbody>
                {inType.map((a) => (
                  <tr key={a.id} className="border-b border-line last:border-0 hover:bg-sunken/40">
                    <td className={`${td} font-mono text-xs text-muted`}>{a.code}</td>
                    <td className={td}>
                      {a.is_group ? (
                        <span className="font-semibold">{a.name}</span>
                      ) : (
                        <Link href={href({ view: "gl", account: a.id })} className="hover:text-accent hover:underline">
                          {a.name}
                        </Link>
                      )}
                      {a.is_group ? <span className="ms-2 text-xs text-muted">Group: not posted to</span> : null}
                      {!a.is_active ? (
                        <span className="ms-2 inline-flex items-center gap-1 text-xs text-muted">
                          <Lock size={12} aria-hidden /> Inactive
                        </span>
                      ) : null}
                    </td>
                    <td className={`${td} num text-right`}>{a.is_group ? "" : formatPaisa(balance.get(a.id) ?? 0)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Panel>
        );
      })}
    </div>
  );
}
