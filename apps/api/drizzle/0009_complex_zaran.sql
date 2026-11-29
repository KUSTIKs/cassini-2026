CREATE TABLE "incident_coordination" (
	"alert_id" uuid PRIMARY KEY NOT NULL,
	"coordinator_id" uuid,
	"summary" text NOT NULL,
	"version" integer NOT NULL,
	"events" jsonb NOT NULL
);
--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "revision" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "acknowledgement" jsonb;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "acceptance" jsonb;--> statement-breakpoint
ALTER TABLE "incident_coordination" ADD CONSTRAINT "incident_coordination_alert_id_alerts_id_fk" FOREIGN KEY ("alert_id") REFERENCES "public"."alerts"("id") ON DELETE cascade ON UPDATE no action;