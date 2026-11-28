import type { Metadata } from "next";
import { EmptyState } from "@/components/ui/EmptyState";
import { Notice } from "@/components/ui/Notice";
import { PageHeader } from "@/components/ui/PageHeader";
import { OrganisationCard } from "@/features/organisations/OrganisationCard";
import styles from "@/features/organisations/organisations.module.css";
import { api } from "@/lib/api-client";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Teams and bases" };

/** Response organisations the viewer may see: everyone for coordinators, their own for members. */
const OrganisationsPage = async () => {
  const [directory, towns] = await Promise.all([api.directory(), api.listMunicipalities()]);
  const townName = (id: string) => (towns.ok ? towns.data.items.find((m) => m.id === id)?.name ?? "a municipality" : "a municipality");
  return (
    <>
      <PageHeader crumbs={[{ label: "Teams and bases" }]} />
      <div className={styles.page}>
        <header>
          <h1 className={styles.title}>Teams and bases</h1>
          <p className={styles.lead}>Who responds, from where, with what. Routes start from a team&apos;s base; a flooded base is skipped.</p>
        </header>
        {!directory.ok ? (
          <Notice tone="error">{directory.error.message}</Notice>
        ) : directory.data.organisations.length === 0 ? (
          <EmptyState title="No response organisations yet">The regional admin adds organisations and invites their dispatchers.</EmptyState>
        ) : (
          directory.data.organisations.map((org) => (
            <OrganisationCard key={org.id} org={org} coverageNames={org.coverage === "region" ? "the whole region" : org.coverage.map(townName).join(", ")} />
          ))
        )}
      </div>
    </>
  );
};
export default OrganisationsPage;
