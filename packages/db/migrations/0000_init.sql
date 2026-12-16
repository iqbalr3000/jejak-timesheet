CREATE EXTENSION IF NOT EXISTS btree_gist;--> statement-breakpoint
CREATE TABLE "entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"title" text NOT NULL,
	"ticket" text,
	"note" text DEFAULT '' NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"ended_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "entries_ends_after_start" CHECK ("entries"."ended_at" > "entries"."started_at"),
	CONSTRAINT "entries_title_length" CHECK (char_length("entries"."title") between 1 and 200),
	CONSTRAINT "entries_ticket_format" CHECK ("entries"."ticket" ~ '^\S{1,50}$'),
	CONSTRAINT "entries_note_length" CHECK (char_length("entries"."note") <= 5000)
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text DEFAULT '' NOT NULL,
	"client" text DEFAULT '' NOT NULL,
	"daily_target_minutes" integer DEFAULT 240 NOT NULL,
	"work_days" smallint[] DEFAULT '{1,2,3,4,5}' NOT NULL,
	"timezone" text DEFAULT 'Asia/Jakarta' NOT NULL,
	"theme" text DEFAULT 'system' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_name_length" CHECK (char_length("users"."name") <= 100),
	CONSTRAINT "users_client_length" CHECK (char_length("users"."client") <= 100),
	CONSTRAINT "users_daily_target_range" CHECK ("users"."daily_target_minutes" between 30 and 1440),
	CONSTRAINT "users_work_days_valid" CHECK (cardinality("users"."work_days") >= 1 and "users"."work_days" <@ '{1,2,3,4,5,6,7}'::smallint[]),
	CONSTRAINT "users_theme_valid" CHECK ("users"."theme" in ('system', 'light', 'dark'))
);
--> statement-breakpoint
ALTER TABLE "entries" ADD CONSTRAINT "entries_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "entries_one_running" ON "entries" USING btree ("user_id") WHERE "entries"."ended_at" is null;--> statement-breakpoint
CREATE INDEX "entries_user_started_idx" ON "entries" USING btree ("user_id","started_at");--> statement-breakpoint
ALTER TABLE "entries" ADD CONSTRAINT "entries_no_overlap" EXCLUDE USING gist ("user_id" WITH =, tstzrange("started_at", coalesce("ended_at", 'infinity'), '[)') WITH &&);