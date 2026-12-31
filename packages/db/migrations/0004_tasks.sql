CREATE TABLE "tasks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"number" integer NOT NULL,
	"parent_id" uuid,
	"title" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'todo' NOT NULL,
	"priority" smallint DEFAULT 0 NOT NULL,
	"labels" text[] DEFAULT '{}' NOT NULL,
	"assignee_id" uuid,
	"due_date" date,
	"client_ticket" text,
	"finished_at" timestamp with time zone,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tasks_id_project_unique" UNIQUE("id","project_id"),
	CONSTRAINT "tasks_project_number_unique" UNIQUE("project_id","number"),
	CONSTRAINT "tasks_title_length" CHECK (char_length("tasks"."title") between 1 and 200),
	CONSTRAINT "tasks_description_length" CHECK (char_length("tasks"."description") <= 5000),
	CONSTRAINT "tasks_status_valid" CHECK ("tasks"."status" in ('todo', 'in_progress', 'in_review', 'done')),
	CONSTRAINT "tasks_priority_range" CHECK ("tasks"."priority" between 0 and 4),
	CONSTRAINT "tasks_labels_count" CHECK (cardinality("tasks"."labels") <= 10),
	CONSTRAINT "tasks_client_ticket_format" CHECK ("tasks"."client_ticket" ~ '^\S{1,50}$'),
	CONSTRAINT "tasks_finished_when_done" CHECK (("tasks"."status" = 'done') = ("tasks"."finished_at" is not null))
);
--> statement-breakpoint
ALTER TABLE "entries" ADD COLUMN "task_id" uuid;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "next_task_number" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_assignee_id_users_id_fk" FOREIGN KEY ("assignee_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_parent_fk" FOREIGN KEY ("parent_id","project_id") REFERENCES "public"."tasks"("id","project_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "tasks_parent_idx" ON "tasks" USING btree ("parent_id");--> statement-breakpoint
CREATE INDEX "tasks_open_assignee_idx" ON "tasks" USING btree ("assignee_id") WHERE "tasks"."status" <> 'done';--> statement-breakpoint
CREATE INDEX "entries_task_idx" ON "entries" USING btree ("task_id");--> statement-breakpoint
ALTER TABLE "entries" ADD CONSTRAINT "entries_task_needs_project" CHECK ("entries"."task_id" is null or "entries"."project_id" is not null);--> statement-breakpoint
ALTER TABLE "entries" ADD CONSTRAINT "entries_task_fk" FOREIGN KEY ("task_id","project_id") REFERENCES "public"."tasks"("id","project_id") ON DELETE SET NULL ("task_id");