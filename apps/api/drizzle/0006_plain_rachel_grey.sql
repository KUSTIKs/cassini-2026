CREATE TABLE "task_routes" (
	"task_id" uuid PRIMARY KEY NOT NULL,
	"route" jsonb NOT NULL
);
--> statement-breakpoint
ALTER TABLE "task_routes" ADD CONSTRAINT "task_routes_task_id_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."tasks"("id") ON DELETE cascade ON UPDATE no action;