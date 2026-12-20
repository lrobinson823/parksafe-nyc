-- Renames, written by hand so the existing rows are kept
ALTER TYPE "PlaceKind" RENAME TO "LayerKind";
ALTER TABLE "place_import_runs" RENAME TO "layer_import_runs";
ALTER TABLE "layer_import_runs" RENAME COLUMN "place_count" TO "row_count";
ALTER TABLE "layer_import_runs" RENAME CONSTRAINT "place_import_runs_pkey" TO "layer_import_runs_pkey";
ALTER INDEX "place_import_runs_kind_id_idx" RENAME TO "layer_import_runs_kind_id_idx";
ALTER SEQUENCE "place_import_runs_id_seq" RENAME TO "layer_import_runs_id_seq";

-- AlterEnum
ALTER TYPE "LayerKind" ADD VALUE 'SUBWAY_ENTRANCE';
ALTER TYPE "LayerKind" ADD VALUE 'RESTROOM';
ALTER TYPE "LayerKind" ADD VALUE 'EV_CHARGER';
ALTER TYPE "LayerKind" ADD VALUE 'BUS_LANE';
ALTER TYPE "LayerKind" ADD VALUE 'METER_RATE';
ALTER TYPE "LayerKind" ADD VALUE 'STREET_CLOSURE';

-- CreateTable
CREATE TABLE "street_segments" (
    "id" SERIAL NOT NULL,
    "kind" "LayerKind" NOT NULL,
    "source_id" TEXT NOT NULL,
    "street" TEXT NOT NULL,
    "details" JSONB NOT NULL,
    "starts_on" DATE,
    "ends_on" DATE,
    "lines" JSONB NOT NULL,
    "min_latitude" DOUBLE PRECISION NOT NULL,
    "max_latitude" DOUBLE PRECISION NOT NULL,
    "min_longitude" DOUBLE PRECISION NOT NULL,
    "max_longitude" DOUBLE PRECISION NOT NULL,

    CONSTRAINT "street_segments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "street_segments_kind_min_latitude_min_longitude_idx" ON "street_segments"("kind", "min_latitude", "min_longitude");
