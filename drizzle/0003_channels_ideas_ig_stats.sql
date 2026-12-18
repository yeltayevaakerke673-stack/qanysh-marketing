CREATE TABLE "channel_briefs" (
	"id" serial PRIMARY KEY NOT NULL,
	"workspace_id" integer NOT NULL,
	"channel" text NOT NULL,
	"account" text,
	"profile_url" text,
	"prompt" text DEFAULT '' NOT NULL,
	"data" text DEFAULT '' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ideas" (
	"id" serial PRIMARY KEY NOT NULL,
	"workspace_id" integer NOT NULL,
	"channel" text NOT NULL,
	"kind" text DEFAULT 'idea' NOT NULL,
	"title" text NOT NULL,
	"body" text DEFAULT '' NOT NULL,
	"basis" text,
	"status" text DEFAULT 'new' NOT NULL,
	"source" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ig_post_stats" (
	"id" serial PRIMARY KEY NOT NULL,
	"workspace_id" integer NOT NULL,
	"post_id" text NOT NULL,
	"username" text NOT NULL,
	"caption" text,
	"post_type" text,
	"published_at" timestamp with time zone,
	"permalink" text,
	"duration_sec" integer,
	"views" integer,
	"reach" integer,
	"likes" integer,
	"shares" integer,
	"follows" integer,
	"comments" integer,
	"saves" integer,
	"imported_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "channel_briefs" ADD CONSTRAINT "channel_briefs_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ideas" ADD CONSTRAINT "ideas_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ig_post_stats" ADD CONSTRAINT "ig_post_stats_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "channel_briefs_ws_channel" ON "channel_briefs" USING btree ("workspace_id","channel");--> statement-breakpoint
CREATE INDEX "ideas_ws_status" ON "ideas" USING btree ("workspace_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "ig_post_stats_ws_post" ON "ig_post_stats" USING btree ("workspace_id","post_id");