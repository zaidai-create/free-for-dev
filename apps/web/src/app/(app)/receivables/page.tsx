import type { Metadata } from "next";
import { InvoicesView } from "../_agents/invoices-view";

export const metadata: Metadata = { title: "Accounts Receivable" };

export default async function ReceivablesPage({ searchParams }: { searchParams: Promise<{ client?: string }> }) {
  const { client } = await searchParams;
  return <InvoicesView kind="receivable" client={client} />;
}
