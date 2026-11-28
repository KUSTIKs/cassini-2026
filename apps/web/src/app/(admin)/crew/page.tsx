import type { Metadata } from "next";
import { ButtonLink } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Notice } from "@/components/ui/Notice";
import { PageHeader } from "@/components/ui/PageHeader";
import { CrewView } from "@/features/crew-task/crew-view";
import { CrewLiveRefresh } from "@/features/crew-task/CrewLiveRefresh";
import { api } from "@/lib/api-client";
import styles from "@/features/crew-task/crew.module.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Crew tasks" };
type Props = { searchParams: Promise<{ crew?: string; municipality?: string; task?: string }> };

const Message = ({ title, text, error = false }: { title: string; text: string; error?: boolean }) => (
  <>
    <PageHeader crumbs={[{ label: "Crew tasks" }]} />
    <div className={styles.empty}>
      {error ? <Notice tone="error">{text}</Notice> :
        <EmptyState title={title} action={<ButtonLink href="/incidents">View incidents</ButtonLink>}>{text}</EmptyState>}
    </div>
  </>
);

const CrewPageContent = async ({ searchParams }: Props) => {
  const { crew = "all", municipality, task } = await searchParams;
  const [open, towns, replay] = await Promise.all([
    api.openTasks(crew === "all" ? undefined : crew), api.listMunicipalities(), api.replay(),
  ]);
  if (!open.ok) return <Message title="Crew tasks unavailable" text={open.error.message} error />;
  if (!replay.ok) return <Message title="Demo time unavailable" text={replay.error.message} error />;
  // URL dates no longer override the app's shared clock.
  const now = replay.data.enabled ? replay.data.at ?? replay.data.start! : new Date().toISOString();
  const municipalityId = open.data.tasks.find((v) => v.task.id === task)?.task.municipalityId ??
    open.data.tasks.find((v) => v.task.municipalityId === municipality)?.task.municipalityId ??
    open.data.tasks[0]?.task.municipalityId;
  if (!municipalityId) return <Message title="No crew tasks" text="Tasks appear here when an officer records Needs help or three unanswered calls on an active incident." />;
  const [hazards, substations] = await Promise.all([api.routeHazards(now, municipalityId), api.crewSubstations(now, municipalityId)]);
  if (!hazards.ok) return <Message title="Crew tasks unavailable" text={hazards.error.message} error />;
  if (!substations.ok) return <Message title="Crew tasks unavailable" text={substations.error.message} error />;
  const municipalities = [...new Set(open.data.tasks.map((v) => v.task.municipalityId))].map((id) => ({
    id, name: towns.ok ? towns.data.items.find((m) => m.id === id)?.name ?? "Municipality" : "Municipality",
  }));
  return (
    <>
      <PageHeader crumbs={[{ label: "Crew tasks" }, { label: municipalities.find((m) => m.id === municipalityId)?.name ?? "Municipality" }]} />
      <CrewView key={municipalityId} now={now} selectedTaskId={task} municipalityId={municipalityId}
        initialTasks={open.data.tasks.filter((v) => v.task.municipalityId === municipalityId)}
        municipalities={municipalities} hazards={hazards.data} substations={substations.data.substations} />
    </>
  );
};
export default function CrewPage(props: Props) {
  return <><CrewLiveRefresh /><CrewPageContent {...props} /></>;
}
