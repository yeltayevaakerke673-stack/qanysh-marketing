CREATE TABLE "crm_daily" (
	"id" serial PRIMARY KEY NOT NULL,
	"workspace_id" integer NOT NULL,
	"date" date NOT NULL,
	"leads" integer DEFAULT 0 NOT NULL,
	"ad_leads" integer,
	"qualified" integer,
	"sales" integer DEFAULT 0 NOT NULL,
	"source" text DEFAULT 'google_sheets' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "crm_monthly" (
	"id" serial PRIMARY KEY NOT NULL,
	"workspace_id" integer NOT NULL,
	"month" text NOT NULL,
	"revenue" numeric(14, 2),
	"sales" integer,
	"source" text DEFAULT 'google_sheets' NOT NULL
);
--> statement-breakpoint
ALTER TABLE "crm_daily" ADD CONSTRAINT "crm_daily_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crm_monthly" ADD CONSTRAINT "crm_monthly_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "crm_daily_ws_date" ON "crm_daily" USING btree ("workspace_id","date");--> statement-breakpoint
CREATE UNIQUE INDEX "crm_monthly_ws_month" ON "crm_monthly" USING btree ("workspace_id","month");