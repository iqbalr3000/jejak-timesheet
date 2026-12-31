CREATE TABLE "client_limits" (
	"user_id" uuid NOT NULL,
	"client_id" uuid NOT NULL,
	"valid_from" date NOT NULL,
	"daily_minutes" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "client_limits_user_id_client_id_valid_from_pk" PRIMARY KEY("user_id","client_id","valid_from"),
	CONSTRAINT "client_limits_range" CHECK ("client_limits"."daily_minutes" between 30 and 1440)
);
--> statement-breakpoint
ALTER TABLE "client_limits" ADD CONSTRAINT "client_limits_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "client_limits" ADD CONSTRAINT "client_limits_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
INSERT INTO "client_limits" ("user_id", "client_id", "valid_from", "daily_minutes")
SELECT "users"."id", "clients"."id", '1970-01-01', "users"."daily_target_minutes"
FROM "users" CROSS JOIN "clients"
WHERE "users"."role" = 'owner' AND (SELECT count(*) FROM "clients") = 1;