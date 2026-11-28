import Link from "next/link";
import { api } from "@/lib/api-client";
import { PageHeader } from "@/components/ui/PageHeader";
import { ButtonLink } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Notice";
import { CrewLiveRefresh } from "@/features/crew-task/CrewLiveRefresh";
import { CoordinationPanel } from "@/features/incidents/CoordinationPanel";
import { BRING_LABEL, RESPONSE_STATE_LABEL } from "@/features/crew-task/response-labels";
import { when } from "@/features/alert/labels";
import styles from "@/features/incidents/Workspace.module.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Incident workspace" };
export default async function IncidentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const result = await api.incidentWorkspace(id);
  if (!result.ok) return <><PageHeader crumbs={[{ label: "Incidents", href: "/incidents" }]} /><Notice tone="error">{result.error.message}</Notice></>;
  const i = result.data;
  const attention = i.attention;
  const requests = [...i.requests].sort((a, b) => Number(a.task.state === "done") - Number(b.task.state === "done") || Number(!!a.task.acknowledgement) - Number(!!b.task.acknowledgement));
  return <>
    <CrewLiveRefresh />
    <PageHeader crumbs={[{ label: "Incidents", href: "/incidents" }, { label: i.municipalityName }]} actions={i.canCall ? <ButtonLink href={`/alerts/${id}`} size="sm">Work the call list</ButtonLink> : undefined} />
    <header className={styles.intro}><h1>{i.municipalityName} · Flood response</h1>
      <p className={styles.muted}>Copernicus flood warning · {i.status === "active" ? "Active" : "Closed"} · Opened {when(i.openedAt)}</p>
      <p>{i.people} people affected · {i.notContacted} not yet contacted · {i.needsHelp} requested help</p>
      <p className={styles.muted}>Forecast exposure and modelled battery time guide preparation; they do not confirm a power outage.</p>
    </header>
    {i.canSeeRequests && <nav className={styles.metrics} aria-label="Needs attention">
      <a href="#requests"><strong>{attention.awaitingAcknowledgement}</strong><span>Awaiting dispatch acknowledgement</span></a>
      <a href="#requests"><strong>{attention.awaitingAssignment}</strong><span>Acknowledged, needs a team</span></a>
      <a href="#requests"><strong>{attention.awaitingAcceptance}</strong><span>Awaiting team acceptance</span></a>
      <a href="#requests"><strong>{attention.inProgress}</strong><span>Accepted / in progress</span></a>
    </nav>}
    <div className={styles.columns}>
      <div>
        <section id="requests" className={styles.panel} aria-label="Assistance requests"><h2>Assistance requests</h2>
          <p className={styles.muted}>{i.canSeeRequests ? `${attention.completed} completed · ${attention.cutOff} awaiting water rescue. Assignment alone does not mean the team has accepted.` : "Your role can view aggregate incident information. Individual requests are restricted to the response participants."}</p>
          {requests.length === 0 ? <p>No requests visible to your role yet.</p> : <ul>{requests.map(({ task, organisationName, teamName }) => <li key={task.id}>
            <strong>{task.bring.map(b => BRING_LABEL[b] ?? b).join(" + ") || "Door check"} · Request {task.id.slice(0, 8)}</strong>
            <p>{task.state === "open" ? task.acknowledgement ? "Dispatch acknowledged · awaiting assignment" : "Awaiting dispatch acknowledgement" : task.state === "assigned" ? task.acceptance ? "Accepted · preparing to set off" : "Assigned · awaiting team acceptance" : RESPONSE_STATE_LABEL[task.state]}</p>
            <p className={styles.muted}>{organisationName ?? "No organisation has acknowledged"}{teamName ? ` · ${teamName}` : ""}</p>
            {task.acknowledgement && <p className={styles.muted}>Acknowledged {when(task.acknowledgement.at)}</p>}
            {task.acceptance && <p className={styles.muted}>Team accepted {when(task.acceptance.at)}{task.acceptance.expectedArrivalAt ? ` · ETA ${when(task.acceptance.expectedArrivalAt)}` : " · ETA not provided"}</p>}
            {task.escalation && <p>Water rescue required</p>}
            {task.state !== "done" && !i.canCall && <Link href={`/crew?task=${encodeURIComponent(task.id)}`}>Open response task →</Link>}
          </li>)}</ul>}
        </section>
        <section className={styles.panel} aria-label="Coordination timeline"><h2>Coordination timeline</h2>
          {i.coordination.events.length === 0 ? <p className={styles.muted}>Coordination decisions will appear here.</p> : <ol>{[...i.coordination.events].reverse().map(e => <li key={e.id}><p>{e.text}</p><p className={styles.muted}>{e.actorName} · {when(e.at)}</p></li>)}</ol>}
        </section>
      </div>
      <div><CoordinationPanel incident={i} />
        {i.canSeeRequests && <section className={styles.panel} aria-label="Participating organisations"><h2>Participating organisations</h2>
          {i.participants.length === 0 ? <p className={styles.muted}>An organisation joins this response when it acknowledges or takes a request.</p> : <ul>{i.participants.map(p => <li key={p.id}><strong>{p.name}</strong><p className={styles.muted}>{p.requests} requests · {p.accepted} accepted by teams</p></li>)}</ul>}
        </section>}
      </div>
    </div>
  </>;
}
