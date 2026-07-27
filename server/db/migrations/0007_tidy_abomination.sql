CREATE TABLE "anomali_pertanian_tindak_lanjut" (
	"assignment_id" text PRIMARY KEY NOT NULL,
	"status" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
