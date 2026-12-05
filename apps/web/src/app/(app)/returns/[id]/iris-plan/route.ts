import { getViewer } from "@/lib/session";
import { getSupabase } from "@/lib/supabase/server";
import { IRIS_FORM, incomeLines } from "@/lib/pk-tax";
import { asIndividualReturn, isMissingColumn, readCredits, readHeads, resultFor } from "../../data";

/**
 * The IRIS fill plan: the approved, taxpayer-confirmed figures of one return as a file the
 * iris-filer skill reads while it fills IRIS in the CA's own signed-in browser.
 *
 * It holds amounts and labels only: the masked CNIC, no password, no PIN, no bank details. The
 * plan says where the filling must stop, because pressing Submit and entering the PIN stay with
 * the CA.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return new Response("Not found", { status: 404 });
  const viewer = await getViewer();
  const supabase = await getSupabase();
  const full = await supabase
    .from("tax_returns")
    .select("id, client_id, tax_year, taxpayer_name, taxpayer_kind, cnic_masked, ntn, salary_paisa, income_heads, bank_profit_paisa, other_income_paisa, credits, wealth_opening_paisa, wealth_closing_paisa, personal_expenses_paisa, status, approved_at, client_confirmed_at")
    .eq("id", id)
    .is("deleted_at", null)
    .maybeSingle();
  let r = full.data;
  if (isMissingColumn(full.error)) {
    const before = await supabase
      .from("tax_returns")
      .select("id, client_id, tax_year, taxpayer_name, cnic_masked, salary_paisa, bank_profit_paisa, other_income_paisa, credits, wealth_opening_paisa, wealth_closing_paisa, personal_expenses_paisa, status, approved_at, client_confirmed_at")
      .eq("id", id)
      .is("deleted_at", null)
      .maybeSingle();
    r = before.data ? asIndividualReturn(before.data) : null;
  }
  if (!r) return new Response("Not found", { status: 404 });

  if (!viewer.isAdmin) {
    const { data: m } = await supabase.from("client_members").select("role").eq("client_id", r.client_id).eq("user_id", viewer.id).maybeSingle();
    if (m?.role !== "accountant" && m?.role !== "reviewer") return new Response("Only the firm's team can file", { status: 403 });
  }
  if (r.status !== "approved" || !r.client_confirmed_at) {
    return new Response("The fill plan is ready once a reviewer has approved the return and the taxpayer has confirmed it.", { status: 409 });
  }
  const result = resultFor(r);
  if (!result || result.needsCa.length > 0) return new Response("This return needs a CA to prepare it by hand.", { status: 409 });

  const rupees = (paisa: number) => Math.floor(paisa / 100);
  const { credits } = readCredits(r.credits);
  const claimed = (c: (typeof credits)[number]) => (c.perIris === null ? c.perCertificate : Math.min(c.perCertificate, c.perIris));
  const plan = {
    format: "financey-iris-fill-plan/1",
    generated_at: new Date().toISOString(),
    return_url: `/returns/${r.id}`,
    tax_year: r.tax_year,
    period: `1 July ${r.tax_year - 1} to 30 June ${r.tax_year}`,
    form: IRIS_FORM[r.taxpayer_kind],
    taxpayer: { name: r.taxpayer_name, kind: r.taxpayer_kind, cnic_masked: r.cnic_masked, ntn: r.ntn },
    approved_at: r.approved_at,
    taxpayer_confirmed_at: r.client_confirmed_at,
    income: incomeLines({ salary: Number(r.salary_paisa), bankProfit: Number(r.bank_profit_paisa), heads: readHeads(r.income_heads).heads })
      .map((l) => ({ key: l.key, label: l.label, rupees: rupees(l.amount), iris_labels: l.irisLabels }))
      .filter((i) => i.rupees > 0),
    tax_chargeable: result.separate.map((l) => ({ key: l.key, label: l.label, rupees: rupees(l.tax), rate: l.rate })),
    tax_deducted: credits
      .filter((c) => claimed(c) > 0)
      .map((c) => ({ section: c.section, label: c.label, rupees: rupees(claimed(c)), checked_in_iris: c.perIris !== null })),
    wealth: r.taxpayer_kind !== "individual" ? null : {
      net_assets_1_july: r.wealth_opening_paisa === null ? null : rupees(Number(r.wealth_opening_paisa)),
      net_assets_30_june: r.wealth_closing_paisa === null ? null : rupees(Number(r.wealth_closing_paisa)),
      personal_expenses: r.personal_expenses_paisa === null ? null : rupees(Number(r.personal_expenses_paisa)),
    },
    expected: {
      total_tax: rupees(result.totalTax),
      already_deducted: rupees(result.creditsClaimed),
      minimum_tax: result.minimumTax ? rupees(result.minimumTax) : null,
      super_tax: result.superTax ? rupees(result.superTax) : null,
      balance: rupees(result.balance),
      balance_means: result.balance > 0 ? "tax to pay" : result.balance < 0 ? "refund" : "nothing due",
      tolerance_rupees: 10,
    },
    stop_before: ["Submit", "PIN or OTP", "Create PSID or any payment", "Any declaration tick box"],
  };

  return new Response(JSON.stringify(plan, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="iris-plan-${r.tax_year}-${r.taxpayer_name.replace(/[^\w]+/g, "-").toLowerCase()}.json"`,
      "Cache-Control": "no-store",
    },
  });
}
