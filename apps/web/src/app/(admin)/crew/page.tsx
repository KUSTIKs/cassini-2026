import type { Metadata } from "next";
import { ButtonLink } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Notice } from "@/components/ui/Notice";
import { PageHeader } from "@/components/ui/PageHeader";
import { CrewLiveRefresh } from "@/features/crew-task/CrewLiveRefresh";
import { CrewView } from "@/features/crew-task/crew-view";
import styles from "@/features/crew-task/crew.module.css";
import { api } from "@/lib/api-client";
import { redirect } from "next/navigation";
import { TaskBoard } from "@/features/crew-task/TaskBoard";
import { SegmentedLinks } from "@/components/ui/SegmentedLinks";
import { getCurrentUser } from "@/lib/current-user";
import { isOfficerOnly } from "@/lib/roles";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Tasks" };
type Props = { searchParams: Promise<{ crew?: string; municipality?: string; task?: string; view?: string }> };

/** One line per role: what you do on this screen. */
const GUIDE = {
  responder: "Accept your team's assignments or take an open task, then report On the way, On scene and Done. Can't get there? Hand it to water rescue.",
  dispatcher: "Acknowledge assistance requests, then assign a team. Assignment stays pending until the team accepts. Cut-off people need a boat team.",
  coordinator: "Every team's work in the region. Names stay with the team that has the task.",
} as const;

const Message = ({ title, text, error = false }: { title: string; text: string; error?: boolean }) => (
  <>
    <PageHeader crumbs={[{ label: "Tasks" }]} />
    <div className={styles.empty}>
      {error ? <Notice tone="error">{text}</Notice> : <EmptyState title={title} action={<ButtonLink href="/organisations">Teams and bases</ButtonLink>}>{text}</EmptyState>}
    </div>
  </>
);

/** The response queue. What each person sees and can do comes from the API's task policy. */
const CrewPageContent = async ({ searchParams }: Props) => {
  const { crew = "all", municipality, task, view } = await searchParams;
  const me = await getCurrentUser();
  // Officers follow the response on their alert page; this screen is for the teams.
  if (me.ok && isOfficerOnly(me.data.user)) redirect("/incidents");
  const [open, towns, replay, directory] = await Promise.all([
    api.openTasks(crew === "all" ? undefined : crew), api.listMunicipalities(), api.replay(), api.directory(),
  ]);
  if (!open.ok) return <Message title="Tasks unavailable" text={open.error.message} error />;
  if (!replay.ok) return <Message title="Demo time unavailable" text={replay.error.message} error />;
  const now = replay.data.enabled ? replay.data.at ?? replay.data.start! : new Date().toISOString();
  const municipalityId =
    open.data.tasks.find((v) => v.task.id === task)?.task.municipalityId ??
    open.data.tasks.find((v) => v.task.municipalityId === municipality)?.task.municipalityId ??
    open.data.tasks[0]?.task.municipalityId;
  if (!municipalityId)
    return <Message title="No tasks right now" text="Tasks appear when a municipality's officer records Needs help or three unanswered calls on an active alert." />;

  const [hazards, substations] = await Promise.all([api.routeHazards(now, municipalityId), api.crewSubstations(now, municipalityId)]);
  if (!hazards.ok) return <Message title="Tasks unavailable" text={hazards.error.message} error />;
  if (!substations.ok) return <Message title="Tasks unavailable" text={substations.error.message} error />;

  const orgs = directory.ok ? directory.data.organisations : [];
  const covering = orgs.filter((o) => o.coverage === "region" || o.coverage.includes(municipalityId));
  const baseNames = Object.fromEntries(orgs.flatMap((o) => o.teams.map((t) => [t.id, o.facilities.find((f) => f.id === t.baseFacilityId)?.name ?? "the team's base"])));
  const myTeams = me.ok ? me.data.user.roles.flatMap((r) => (r.role === "responder" && r.scopeName ? [r.scopeName] : [])) : [];
  const roles = me.ok ? me.data.user.roles.map((r) => r.role) : [];
  const guide = roles.includes("dispatcher") ? GUIDE.dispatcher : roles.includes("responder") ? GUIDE.responder : GUIDE.coordinator;
  const listHref = (taskId?: string) => `/crew?${new URLSearchParams({ municipality: municipalityId, ...(taskId ? { task: taskId } : {}) })}`;
  const municipalities = [...new Set(open.data.tasks.map((v) => v.task.municipalityId))].map((id) => ({
    id, name: towns.ok ? towns.data.items.find((m) => m.id === id)?.name ?? "Municipality" : "Municipality",
  }));

  const boardHref = `/crew?${new URLSearchParams({ municipality: municipalityId, view: "board" })}`;
  // The same switch, in the same place, on both views.
  const viewSwitch = <SegmentedLinks label="View" active={view === "board" ? 1 : 0} items={[{ label: "List", href: listHref() }, { label: "Board", href: boardHref }]} />;
  const crumbs = [{ label: "Tasks" }, ...(towns.ok && towns.data.items.some((m) => m.id === municipalityId) ? [{ label: towns.data.items.find((m) => m.id === municipalityId)!.name }] : [])];

  if (view === "board")
    return (
      <>
        <PageHeader crumbs={crumbs} actions={viewSwitch} />
        <div className={styles.top}><div><h1>{myTeams.length ? `Your team: ${myTeams.join(", ")}` : "Response tasks"}</h1><p className={styles.guide}>{guide}</p></div></div>
        <TaskBoard tasks={open.data.tasks.filter((v) => v.task.municipalityId === municipalityId)} now={now} hrefFor={listHref} />
      </>
    );

  return (
    <>
      <PageHeader crumbs={crumbs} actions={viewSwitch} />
      <CrewView
        key={municipalityId}
        now={now}
        selectedTaskId={task}
        municipalityId={municipalityId}
        initialTasks={open.data.tasks.filter((v) => v.task.municipalityId === municipalityId)}
        municipalities={municipalities}
        hazards={hazards.data}
        substations={substations.data.substations}
        teams={covering.flatMap((o) => o.teams)}
        organisations={covering.filter(o => o.canManage).map(o => ({ id: o.id, name: o.name }))}
        baseNames={baseNames}
        heading={myTeams.length ? `Your team: ${myTeams.join(", ")}` : null}
        guide={guide}
      />
    </>
  );
};

const CrewPage = (props: Props) => (
  <>
    <CrewLiveRefresh />
    <CrewPageContent {...props} />
  </>
);
export default CrewPage;
