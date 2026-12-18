CREATE TABLE "ad_history" (
	"id" serial PRIMARY KEY NOT NULL,
	"workspace_id" integer NOT NULL,
	"ad_meta_id" text NOT NULL,
	"name" text NOT NULL,
	"campaign_name" text,
	"adset_name" text,
	"object_type" text,
	"image_url" text,
	"title" text,
	"body" text,
	"date_start" date,
	"date_stop" date,
	"spend" numeric(14, 2) DEFAULT 0 NOT NULL,
	"impressions" bigint DEFAULT 0 NOT NULL,
	"clicks" bigint DEFAULT 0 NOT NULL,
	"leads" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "ad_history" ADD CONSTRAINT "ad_history_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "ad_history_ws_ad" ON "ad_history" USING btree ("workspace_id","ad_meta_id");