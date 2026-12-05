import { CalendarCheck2, CalendarClock } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { ClientPicker } from "@/components/agent-controls";
import { Badge, EmptyState, Figure, PageHeader, Panel, Section } from "@/components/ui";
import { pickClient, visibleClients } from "@/lib/agent-data";
import { daysBetween, formatDate, formatDateTime, formatPeriod, todayInPakistan } from "@/lib/format";
import { DEADLINE_RULES, type DeadlineRuleCode, addDays, deadlineState } from "@/lib/pk-deadlines";
import { getViewer } from "@/lib/session";
import { getSupabase } from "@/lib/supabase/server";
import { AddDeadlineForm, DoneControl, StandardDeadlinesForm } from "./forms";

export const metadata: Metadata = { title: "Compliance Calendar" };

const SHOW = [
  { key: "open", label: "To do" },
  { key: "overdue", label: "Overdue" },
  { key: "done", label: "Done" },
  { key: "all", label: "All" },
] as const;
type Show = (typeof SHOW)[number]["key"];

type Row = {
  id: string;
  client_id: string;
  title: string;
  due_date: string;
  done_at: string | null;
  note: string | null;
  source: string | null;
  clients: { name: string } | null;
};

const weekday = new Intl.DateTimeFormat("en-GB", { weekday: "short", timeZone: "UTC" });
const isMissingColumn = (code?: string) => code === "42703" || code === "PGRST204";

export default async function CompliancePage({ searchParams }: { searchParams: Promise<{ client?: string; show?: string }> }) {
  const sp = await searchParams;
  const viewer = await getViewer();
  const clients = await visibleClients();
  const client = pickClient(clients, sp.client);
  const show: Show = SHOW.find((s) => s.key === sp.show)?.key ?? "open";
  const today = todayInPakistan();
  const supabase = await getSupabase();

  const query = (columns: string) => {
    let q = supabase.from("compliance_deadlines").select(columns).order("due_date").order("title").limit(2000);
    if (client) q = q.eq("client_id", client);
    return q;
  };
  let needsUpdate = false;
  let result = await query("id, client_id, title, due_date, done_at, note, source, clients(name)");
  if (isMissingColumn(result.error?.code)) {
    // The live database before its update has no source column; the calendar still shows dates.
    needsUpdate = true;
    result = await query("id, client_id, title, due_date, done_at, note, clients(name)");
  }
  if (result.error) throw new Error("The calendar could not be loaded.");
  const all = (result.data as unknown as Row[]).map((r) => ({ ...r, source: r.source ?? null }));

  const open = all.filter((d) => !d.done_at);
  const overdue = open.filter((d) => d.due_date < today);
  const week = open.filter((d) => d.due_date >= today && d.due_date <= addDays(today, 7));
  const month = open.filter((d) => d.due_date >= today && d.due_date <= addDays(today, 30));
  const rows =
    show === "open" ? open : show === "overdue" ? overdue : show === "done" ? all.filter((d) => d.done_at).reverse() : all;

  // Group by month, in the order the rows are in.
  const groups: { month: string; rows: typeof rows }[] = [];
  for (const r of rows) {
    const key = `${r.due_date.slice(0, 7)}-01`;
    const last = groups.at(-1);
    if (last?.month === key) last.rows.push(r);
    else groups.push({ month: key, rows: [r] });
  }

  const href = (s: Show) => `/compliance?${new URLSearchParams({ ...(client ? { client } : {}), show: s }).toString()}`;
  const canEdit = viewer.isFirmUser && !needsUpdate;
  const chosen = client ? await clientFacts(client) : null;

  return (
    <>
      <PageHeader
        title="Compliance Calendar"
        lead="Every client's tax due dates in one place. Mark each one done with a note, such as the CPR or PSID number."
        action={<ClientPicker clients={clients} value={client} />}
      />
      {needsUpdate ? (
        <Panel className="mb-5 p-5 text-sm">
          The calendar needs a database update before deadlines can be added or marked done. A partner runs it once (README:
          database updates). Dates already entered are shown below.
        </Panel>
      ) : null}

      <Panel className="mb-6">
        <dl className="grid grid-cols-3 divide-x divide-line">
          <Figure label="Overdue" value={String(overdue.length)} tone={overdue.length ? "bad" : undefined} />
          <Figure label="Due in 7 days" value={String(week.length)} tone={week.length ? "warn" : undefined} />
          <Figure label="Due in 30 days" value={String(month.length)} />
        </dl>
      </Panel>

      <div className="mb-5 flex flex-wrap gap-2" role="tablist" aria-label="Which deadlines">
        {SHOW.map((s) => (
          <Link
            key={s.key}
            href={href(s.key)}
            role="tab"
            aria-selected={show === s.key}
            className={`rounded-full px-4 py-2 text-sm font-medium ${show === s.key ? "glow-button text-white" : "card hover:text-accent"}`}
          >
            {s.label}
            {s.key === "overdue" && overdue.length ? <span className="num ms-1.5">{overdue.length}</span> : null}
          </Link>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div>
          {groups.length === 0 ? (
            <Panel>
              <EmptyState icon={CalendarCheck2} title={show === "overdue" ? "Nothing overdue" : show === "done" ? "Nothing marked done yet" : "No deadlines here"}>
                {viewer.isFirmUser
                  ? client
                    ? "Add this client's standard due dates with the form on this page."
                    : "Choose a client to add its standard due dates."
                  : "Your accountants add your due dates here."}
              </EmptyState>
            </Panel>
          ) : (
            groups.map((g) => (
              <Section key={g.month} title={formatPeriod(g.month)}>
                <Panel>
                  <ul className="divide-y divide-line">
                    {g.rows.map((d) => {
                      const state = deadlineState(d.due_date, today, d.done_at);
                      const days = daysBetween(today, d.due_date);
                      return (
                        <li key={d.id} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-start">
                          <div className="flex w-20 shrink-0 flex-col">
                            <span className="num text-sm font-semibold">{formatDate(d.due_date)}</span>
                            <span className="text-xs text-muted">{weekday.format(new Date(`${d.due_date}T00:00:00Z`))}</span>
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="font-medium">{d.title}</p>
                            {!client ? <p className="text-sm text-muted">{d.clients?.name}</p> : null}
                            {d.source ? <p className="text-xs text-muted">Source: {d.source}</p> : null}
                            {d.note ? <p className="text-sm">Note: {d.note}</p> : null}
                            {d.done_at ? <p className="text-xs text-muted">Done {formatDateTime(d.done_at)}</p> : null}
                          </div>
                          <div className="flex shrink-0 flex-col items-start gap-2 sm:items-end">
                            <Badge tone={state === "done" ? "good" : state === "overdue" ? "bad" : state === "soon" ? "warn" : "neutral"}>
                              {state === "done"
                                ? "Done"
                                : state === "overdue"
                                  ? `${-days} day${days === -1 ? "" : "s"} late`
                                  : days === 0
                                    ? "Due today"
                                    : `In ${days} day${days === 1 ? "" : "s"}`}
                            </Badge>
                            {canEdit ? <DoneControl id={d.id} title={d.title} done={Boolean(d.done_at)} /> : null}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </Panel>
              </Section>
            ))
          )}
        </div>

        {canEdit ? (
          <aside className="flex flex-col gap-6">
            {chosen ? (
              <>
                <Section title="Add the standard due dates">
                  <Panel className="p-5">
                    <p className="mb-4 text-sm text-muted">
                      Dates from FBR&apos;s due-date pages, worked out for {chosen.name}. Those marked in amber are not on an FBR
                      page: a CA confirms them. Withholding statements (s.165) are not included; add them below once confirmed.
                    </p>
                    <StandardDeadlinesForm clientId={client} rules={DEADLINE_RULES} checked={chosen.defaults} />
                  </Panel>
                </Section>
                <Section title="Add a deadline">
                  <Panel className="p-5">
                    <AddDeadlineForm clientId={client} today={today} />
                  </Panel>
                </Section>
              </>
            ) : (
              <Panel className="p-5">
                <p className="flex items-start gap-3 text-sm text-muted">
                  <CalendarClock size={18} strokeWidth={1.75} className="mt-0.5 shrink-0 text-accent" aria-hidden />
                  Choose a client at the top to add its standard due dates or one of your own.
                </p>
              </Panel>
            )}
          </aside>
        ) : null}
      </div>
    </>
  );
}

/** What the form ticks by default: sales tax only with an STRN; the company or the individual return. */
async function clientFacts(id: string): Promise<{ name: string; defaults: DeadlineRuleCode[] } | null> {
  const supabase = await getSupabase();
  const { data } = await supabase.from("clients").select("name, legal_name, strn").eq("id", id).maybeSingle();
  if (!data) return null;
  const company = /\b(ltd|limited|pvt|smc)\b/i.test(data.legal_name ?? data.name);
  const defaults: DeadlineRuleCode[] = [
    ...(data.strn ? (["st_annex_c", "st_payment", "st_return"] as const) : []),
    "advance_tax",
    company ? "it_return_company" : "it_return_individual",
  ];
  return { name: data.name, defaults };
}
