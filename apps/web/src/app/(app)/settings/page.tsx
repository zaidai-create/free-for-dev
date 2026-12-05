import type { Metadata } from "next";
import { Badge, PageHeader, Panel, Section, td, th } from "@/components/ui";
import { formatDate } from "@/lib/format";
import { firmRole, providerLabel } from "@/lib/labels";
import { getViewer } from "@/lib/session";
import { describeModel } from "@/lib/ai-models";
import { getSupabase } from "@/lib/supabase/server";
import { AiKeyForm } from "./ai-form";
import { AiUsage } from "./ai-usage";

export const metadata: Metadata = { title: "Settings" };

const RULES: [string, string][] = [
  ["Partner (admin)", "Sees every client. Adds clients, assigns staff, changes roles and review amounts. Can approve for any client."],
  ["Accountant", "Works only on assigned clients. Uploads documents and queues agent work. Cannot approve."],
  ["Reviewer", "Works only on assigned clients. Approves or rejects what agents propose, and closes periods."],
  ["Client user", "Sees only their own company. Can add documents. Cannot see agent work, approvals or the activity log."],
];

export default async function SettingsPage() {
  const viewer = await getViewer();
  const supabase = await getSupabase();
  const { data: people } = await supabase
    .from("profiles")
    .select("id, full_name, email, firm_role, is_active")
    .order("full_name");
  const { data: aiRows, error: aiError } = viewer.isFirmUser ? await supabase.rpc("ai_settings_status") : { data: null, error: null };
  const ai = aiRows?.[0] ?? null;
  // PGRST202: the AI settings functions are not in this database yet.
  const aiNeedsUpdate = aiError?.code === "PGRST202";

  return (
    <>
      <PageHeader title="Settings" lead="Your account, the firm's people, and what each role can do." />

      <Section title="Your account">
        <Panel>
          <dl className="divide-y divide-line text-sm">
            <div className="flex justify-between gap-6 px-5 py-2.5">
              <dt className="text-muted">Name</dt>
              <dd className="font-medium">{viewer.full_name || "–"}</dd>
            </div>
            <div className="flex justify-between gap-6 px-5 py-2.5">
              <dt className="text-muted">Email</dt>
              <dd className="font-medium">{viewer.email}</dd>
            </div>
            <div className="flex justify-between gap-6 px-5 py-2.5">
              <dt className="text-muted">Role</dt>
              <dd className="font-medium">{firmRole[viewer.firm_role]}</dd>
            </div>
            <div className="flex justify-between gap-6 px-5 py-2.5">
              <dt className="text-muted">Two-step sign-in</dt>
              <dd className="text-muted">Switched on in the sign-in service; the setup screen arrives in Stage 10</dd>
            </div>
          </dl>
        </Panel>
      </Section>

      {viewer.isFirmUser ? (
        <Section title="AI for the agents" aside={ai ? providerLabel(ai.provider) : "Sandbox"}>
          <Panel>
            <div className="border-b border-line px-5 py-4 text-sm">
              {aiNeedsUpdate ? (
                <p>
                  This needs a database update first: a partner runs <span className="num">supabase/migrations/20261206100000_ai_settings.sql</span> once in the Supabase SQL Editor. Until then the agents run in Sandbox.
                </p>
              ) : ai ? (
                <p>
                  The agents read documents and answer questions with <span className="font-medium">{providerLabel(ai.provider)}</span> (<span className="num">{describeModel(ai.provider, ai.model)}</span>)
                  {ai.key_hint ? <>, key ending <span className="num font-medium">{ai.key_hint}</span>, saved {ai.updated_at ? formatDate(ai.updated_at) : ""}</> : null}.
                </p>
              ) : (
                <p>No AI key is saved, so the agents run in <span className="font-medium">Sandbox</span>: fixed rules that read only digital files and say so on every result. Add a key to use a real AI model.</p>
              )}
              <p className="mt-1 text-[13px] text-faint">
                The key is stored encrypted in the database vault. Nobody can read it back, not even a partner; only the agent worker uses it. Whatever the AI reads is still checked by the rules and approved by a person before it reaches the books.
              </p>
            </div>
            {viewer.isAdmin ? <AiKeyForm current={ai ? { provider: ai.provider, model: ai.model } : null} /> : <p className="px-5 py-4 text-[13px] text-muted">A partner sets or changes the key.</p>}
          </Panel>
        </Section>
      ) : null}

      {viewer.isAdmin ? (
        <Section title="AI use">
          <AiUsage />
        </Section>
      ) : null}

      <Section title="People" aside={viewer.isFirmUser ? `${people?.length ?? 0} accounts` : undefined}>
        <Panel>
          <table className="w-full text-sm">
            <thead className="border-b border-line">
              <tr>
                <th className={th}>Name</th>
                <th className={`${th} max-sm:hidden`}>Email</th>
                <th className={th}>Role</th>
                <th className={th}>Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {(people ?? []).map((person) => (
                <tr key={person.id}>
                  <td className={`${td} font-medium`}>{person.full_name || "–"}</td>
                  <td className={`${td} text-muted max-sm:hidden`}>{person.email}</td>
                  <td className={td}>{firmRole[person.firm_role]}</td>
                  <td className={td}>
                    <Badge tone={person.is_active ? "good" : "neutral"}>
                      {person.is_active ? "Active" : "Deactivated"}
                    </Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
        <p className="mt-3 text-[13px] text-faint">
          Inviting people and changing roles from this screen arrives in Stage 10. Until then a
          partner does it in the sign-in service.
        </p>
      </Section>

      <Section title="What each role can do">
        <Panel>
          <dl className="divide-y divide-line">
            {RULES.map(([role, rule]) => (
              <div key={role} className="grid gap-1 px-5 py-3 text-sm sm:grid-cols-[180px_1fr] sm:gap-6">
                <dt className="font-medium">{role}</dt>
                <dd className="text-muted">{rule}</dd>
              </div>
            ))}
          </dl>
        </Panel>
        <p className="mt-3 text-[13px] text-faint">
          These rules are enforced in the database for every request, not only by what the
          screens show.
        </p>
      </Section>
    </>
  );
}
