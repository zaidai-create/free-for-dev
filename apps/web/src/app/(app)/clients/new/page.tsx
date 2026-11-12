import { Lock } from "lucide-react";
import type { Metadata } from "next";
import { EmptyState, PageHeader, Panel } from "@/components/ui";
import { getViewer } from "@/lib/session";
import { NewClientForm } from "./new-client-form";

export const metadata: Metadata = { title: "New client" };

export default async function NewClientPage() {
  const viewer = await getViewer();
  return (
    <>
      <PageHeader
        title="New client"
        lead="The client starts in onboarding with no staff assigned and its own empty records."
      />
      {viewer.isAdmin ? (
        <NewClientForm />
      ) : (
        <Panel>
          <EmptyState icon={Lock} title="Only a partner can add clients">
            Ask a partner to add the client and assign you to it.
          </EmptyState>
        </Panel>
      )}
    </>
  );
}
