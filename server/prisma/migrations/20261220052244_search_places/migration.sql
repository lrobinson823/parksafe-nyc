-- For finding words anywhere in a text, and misspelled ones
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- AlterEnum
ALTER TYPE "LayerKind" ADD VALUE 'GAS_STATION';

-- CreateTable
CREATE TABLE "search_places" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "address" TEXT,
    "is_service" BOOLEAN NOT NULL,
    "latitude" DOUBLE PRECISION NOT NULL,
    "longitude" DOUBLE PRECISION NOT NULL,
    "search_name" TEXT NOT NULL,
    "search_text" TEXT NOT NULL,

    CONSTRAINT "search_places_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "search_places_search_text_idx" ON "search_places" USING GIN ("search_text" gin_trgm_ops);
