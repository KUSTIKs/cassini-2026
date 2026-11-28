"use client";

import type { FacilityDto, OrganisationDto } from "@firstreach/contracts";
import { useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { FacilityEditor } from "./FacilityEditor";
import { EQUIPMENT_LABEL, FACILITY_KIND_LABEL, FACILITY_STATUS_LABEL, ORG_KIND_LABEL } from "./labels";
import styles from "./organisations.module.css";

type Editing = { facility: FacilityDto | null } | null;

/** One organisation: its area, teams and bases. Managers can add and edit bases. */
export const OrganisationCard = ({ org, coverageNames }: { org: OrganisationDto; coverageNames: string }) => {
  const [editing, setEditing] = useState<Editing>(null);
  return (
    <section className={styles.card} aria-labelledby={`org-${org.id}`}>
      <header className={styles.head}>
        <div>
          <h2 id={`org-${org.id}`}>{org.name}</h2>
          <p className={styles.muted}>{ORG_KIND_LABEL[org.kind]} · covers {coverageNames}</p>
        </div>
        {org.canManage && !editing && <Button size="sm" onClick={() => setEditing({ facility: null })}>Add base</Button>}
      </header>

      {editing && <FacilityEditor organisationId={org.id} facility={editing.facility} others={org.facilities} onClose={() => setEditing(null)} />}

      <h3>Teams</h3>
      <ul className={styles.list}>
        {org.teams.map((t) => (
          <li key={t.id}>
            <span className={styles.name}>{t.name}</span>
            <span className={styles.muted}>
              {t.capabilities.map((c) => EQUIPMENT_LABEL[c]).join(", ")} · base: {org.facilities.find((f) => f.id === t.baseFacilityId)?.name ?? "none"}
            </span>
            <span className={styles.muted}>{t.members.length ? t.members.map((m) => m.name).join(", ") : "No members yet"}</span>
          </li>
        ))}
      </ul>

      <h3>Bases</h3>
      <ul className={styles.list}>
        {org.facilities.map((f) => (
          <li key={f.id}>
            <span className={styles.name}>
              {f.name} <Badge tone={f.status === "operational" ? "success" : "neutral"}>{FACILITY_STATUS_LABEL[f.status]}</Badge>
            </span>
            <span className={styles.muted}>{FACILITY_KIND_LABEL[f.kind]} · {f.equipment.map((e) => EQUIPMENT_LABEL[e]).join(", ") || "no equipment listed"}</span>
            {org.canManage && !editing && <Button size="sm" variant="ghost" onClick={() => setEditing({ facility: f })}>Edit</Button>}
          </li>
        ))}
      </ul>
    </section>
  );
};
