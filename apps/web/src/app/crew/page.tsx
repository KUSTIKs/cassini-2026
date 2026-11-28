import type { Metadata, Viewport } from "next";
import { CrewView } from "@/features/crew-task/crew-view";
import { DEFAULT_CREW_ID, DEFAULT_REPLAY_NOW } from "@/features/crew-task/replay";
import { api } from "@/lib/api-client";
import { getCurrentUser } from "@/lib/current-user";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Crew" };
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#0f172a" };

type Props = { searchParams: Promise<{ now?: string; crew?: string; municipality?: string; task?: string }> };

const Message = ({ title, text }: { title: string; text: string }) => (
  <main style={{ padding: 24 }}>
    <h1>{title}</h1>
    <p>{text}</p>
    <a href="/incidents">Back to incidents</a>
  </main>
);

const CrewPage = async ({ searchParams }: Props) => {
  await getCurrentUser(); // no session: redirects to /sign-in
  const { now = DEFAULT_REPLAY_NOW, crew = DEFAULT_CREW_ID, municipality, task } = await searchParams;

  const [open, towns] = await Promise.all([api.openTasks(crew === "all" ? undefined : crew), api.listMunicipalities()]);
  if (!open.ok) return <Message title="Crew view unavailable" text={open.error.message} />;
  // Tasks only include municipalities this user may view (the team's roles), so the first one sets the map.
  const municipalityId = open.data.tasks.find((v) => v.task.id === task)?.task.municipalityId ?? open.data.tasks.find((v) => v.task.municipalityId === municipality)?.task.municipalityId ?? open.data.tasks[0]?.task.municipalityId;
  if (!municipalityId)
    return (
      <Message
        title="No crew tasks"
        text="No open tasks yet. Record a call as Needs help, or three times as Not reached, on an active incident."
      />
    );

  const [hazards, substations] = await Promise.all([api.routeHazards(now, municipalityId), api.crewSubstations(now, municipalityId)]);
  if (!hazards.ok) return <Message title="Crew view unavailable" text={hazards.error.message} />;
  if (!substations.ok) return <Message title="Crew view unavailable" text={substations.error.message} />;

  return (
    <CrewView
      now={now}
      selectedTaskId={task}
      crewId={crew}
      municipalityId={municipalityId}
      initialTasks={open.data.tasks.filter((v) => v.task.municipalityId === municipalityId)}
      municipalities={[...new Set(open.data.tasks.map((v) => v.task.municipalityId))].map((id) => ({ id, name: towns.ok ? towns.data.items.find((m) => m.id === id)?.name ?? "Municipality" : "Municipality" }))}
      hazards={hazards.data}
      substations={substations.data.substations}
    />
  );
};

export default CrewPage;
