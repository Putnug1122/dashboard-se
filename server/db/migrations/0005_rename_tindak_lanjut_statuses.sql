UPDATE "anomali_tindak_lanjut" SET "status" = 'REJECTED' WHERE "status" = 'DIBERIKAN_CATATAN';--> statement-breakpoint
UPDATE "anomali_tindak_lanjut" SET "status" = 'SOLVED' WHERE "status" = 'DIPERBAIKI';
