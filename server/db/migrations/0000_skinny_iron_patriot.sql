CREATE TABLE "daily_logs" (
	"ppl_id" text NOT NULL,
	"date" date NOT NULL,
	"kec" text NOT NULL,
	"pml" text NOT NULL,
	"ppl_name" text NOT NULL,
	"amount" integer NOT NULL,
	"note" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "daily_logs_ppl_id_date_pk" PRIMARY KEY("ppl_id","date")
);
--> statement-breakpoint
CREATE TABLE "kecamatans" (
	"kec" text PRIMARY KEY NOT NULL,
	"target" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "pmls" (
	"id" text NOT NULL,
	"kec" text NOT NULL,
	"name" text NOT NULL,
	"target" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pmls_id_pk" PRIMARY KEY("id")
);
--> statement-breakpoint
CREATE TABLE "ppls" (
	"id" text NOT NULL,
	"kec" text NOT NULL,
	"pml" text NOT NULL,
	"name" text NOT NULL,
	"target" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ppls_id_pk" PRIMARY KEY("id")
);
--> statement-breakpoint
CREATE TABLE "settings" (
	"id" smallint PRIMARY KEY NOT NULL,
	"daily_pct" text NOT NULL,
	"census_start" date NOT NULL,
	"census_end" date NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "pmls_kec_name_unique" ON "pmls" USING btree ("kec","name");--> statement-breakpoint
CREATE UNIQUE INDEX "ppls_name_kec_unique" ON "ppls" USING btree ("kec","name");