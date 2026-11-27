CREATE TABLE "sync_epoch" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"epoch" text NOT NULL,
	"created_at" bigint NOT NULL
);
--> statement-breakpoint
-- The database's sync epoch: random, created with the database (see src/server/db/schema/sync.ts).
INSERT INTO "sync_epoch" ("id", "epoch", "created_at") VALUES (1, md5(random()::text || clock_timestamp()::text), (extract(epoch from now()) * 1000)::bigint) ON CONFLICT ("id") DO NOTHING;
