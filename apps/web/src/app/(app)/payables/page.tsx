import type { Metadata } from "next";
import { InvoicesView } from "../_agents/invoices-view";

export const metadata: Metadata = { title: "Accounts Payable" };

export default async function PayablesPage({ searchParams }: { searchParams: Promise<{ client?: string }> }) {
  const { client } = await searchParams;
  return <InvoicesView kind="payable" client={client} />;
}
