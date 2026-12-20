-- CreateEnum
CREATE TYPE "PlaceKind" AS ENUM ('SUBWAY_STATION', 'BUS_STOP', 'PARKING_METER', 'LINKNYC_KIOSK', 'HYDRANT', 'CARSHARE_SPACE');

-- CreateTable
CREATE TABLE "places" (
    "id" SERIAL NOT NULL,
    "kind" "PlaceKind" NOT NULL,
    "source_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "details" JSONB NOT NULL,
    "latitude" DOUBLE PRECISION NOT NULL,
    "longitude" DOUBLE PRECISION NOT NULL,

    CONSTRAINT "places_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "place_import_runs" (
    "id" SERIAL NOT NULL,
    "kind" "PlaceKind" NOT NULL,
    "finished_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "place_count" INTEGER NOT NULL,

    CONSTRAINT "place_import_runs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "places_kind_latitude_longitude_idx" ON "places"("kind", "latitude", "longitude");

-- CreateIndex
CREATE INDEX "place_import_runs_kind_id_idx" ON "place_import_runs"("kind", "id");

