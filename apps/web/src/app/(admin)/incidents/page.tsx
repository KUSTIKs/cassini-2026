import type { Metadata } from "next";
import { ButtonLink } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Notice } from "@/components/ui/Notice";
import { PageHeader } from "@/components/ui/PageHeader";
import { IncidentList } from "@/features/incidents/IncidentList";
import { api } from "@/lib/api-client";
import styles from "@/features/incidents/IncidentList.module.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Incidents" };

const IncidentsPage = async () => {
  const result = await api.listIncidents();
  const items = result.ok ? result.data.items : [];
  return (
    <>
      <PageHeader crumbs={[{ label: "Incidents" }]} actions={<ButtonLink href="/municipalities" size="sm">Municipalities</ButtonLink>} />
      <header className={styles.intro}>
        <h1>Active incidents</h1>
        <p>Flood alerts in the municipalities you can view. Open an incident to work its ranked list.</p>
      </header>
      {!result.ok ? <div className={styles.pad}><Notice tone="error">{result.error.message}</Notice></div> :
        items.length === 0 ? <div className={styles.pad}><EmptyState title="No active incidents"
          action={<ButtonLink href="/municipalities">View municipalities</ButtonLink>}>
          No flood alerts are active in your municipalities. Names stay sealed until an alert opens.
        </EmptyState></div> : <IncidentList items={items} />}
    </>
  );
};
export default IncidentsPage;
