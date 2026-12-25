CREATE TABLE "growth_counters" (
	"day" date NOT NULL,
	"event" text NOT NULL,
	"source" text NOT NULL,
	"landing" text NOT NULL,
	"count" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "growth_counters_day_event_source_landing_pk" PRIMARY KEY("day","event","source","landing")
);
