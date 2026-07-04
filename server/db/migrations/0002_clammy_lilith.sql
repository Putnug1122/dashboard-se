CREATE TABLE "anomali" (
	"id" text PRIMARY KEY NOT NULL,
	"source_table" text NOT NULL,
	"source_type" text NOT NULL,
	"anomali_no" integer NOT NULL,
	"id_indikator" integer NOT NULL,
	"anomali_title" text NOT NULL,
	"assignment_id" text,
	"nama_tercantum" text,
	"link_fasih" text,
	"id_petugas" text,
	"email" text,
	"nama_provinsi" text,
	"nama_kabupaten" text,
	"nama_kecamatan" text,
	"nama_desa" text,
	"level_6_code" text,
	"kode_wilayah" text,
	"is_resolved" boolean DEFAULT false NOT NULL,
	"source_file" text NOT NULL,
	"content_hash" text NOT NULL,
	"ingested_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "anomali_datatable" (
	"id" text PRIMARY KEY NOT NULL,
	"data1" text,
	"user_id_responsibility" text,
	"source_file" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "anomali_datatable_files" (
	"file_name" text PRIMARY KEY NOT NULL,
	"content_hash" text NOT NULL,
	"row_count" integer NOT NULL,
	"ingested_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "anomali_tindak_lanjut" (
	"anomali_id" text PRIMARY KEY NOT NULL,
	"status" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "anomali_tindak_lanjut" ADD CONSTRAINT "anomali_tindak_lanjut_anomali_id_anomali_id_fk" FOREIGN KEY ("anomali_id") REFERENCES "public"."anomali"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "anomali_assignment_idx" ON "anomali" USING btree ("assignment_id");--> statement-breakpoint
CREATE INDEX "anomali_id_petugas_idx" ON "anomali" USING btree ("id_petugas");--> statement-breakpoint
CREATE INDEX "anomali_kecamatan_idx" ON "anomali" USING btree ("nama_kecamatan");--> statement-breakpoint
CREATE INDEX "anomali_source_type_idx" ON "anomali" USING btree ("source_type");--> statement-breakpoint
CREATE INDEX "anomali_datatable_user_id_idx" ON "anomali_datatable" USING btree ("user_id_responsibility");