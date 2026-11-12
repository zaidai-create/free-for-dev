import { Hourglass } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { EmptyState, PageHeader, Panel } from "@/components/ui";
import { findNavItem } from "@/lib/nav";

type Props = { params: Promise<{ section: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { section } = await params;
  return { title: findNavItem(section)?.label };
}

/** Sections that are planned but not built. Says so plainly instead of showing fake data. */
export default async function PlannedSectionPage({ params }: Props) {
  const { section } = await params;
  const item = findNavItem(section);
  if (!item?.stage) notFound();

  return (
    <>
      <PageHeader title={item.label} lead={item.description} />
      <Panel>
        <EmptyState icon={Hourglass} title={`Not built yet: this arrives in Stage ${item.stage}`}>
          Nothing on this page is working today. It is listed so you can see the whole product
          and what comes when.
        </EmptyState>
      </Panel>
    </>
  );
}
