ALTER TABLE "clients" ALTER COLUMN "email" DROP NOT NULL;

CREATE TYPE "MeterZone" AS ENUM ('A', 'B');

ALTER TABLE "meters" ADD COLUMN "zone" "MeterZone";
