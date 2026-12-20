-- CreateTable
CREATE TABLE "curb_stretches" (
    "id" SERIAL NOT NULL,
    "borough" TEXT NOT NULL,
    "street" TEXT NOT NULL,
    "from_street" TEXT NOT NULL,
    "to_street" TEXT NOT NULL,
    "side" TEXT NOT NULL,
    "start_feet" DOUBLE PRECISION NOT NULL,
    "end_feet" DOUBLE PRECISION NOT NULL,
    "rule_ids" INTEGER[],
    "confirmed" BOOLEAN NOT NULL,
    "estimated" BOOLEAN NOT NULL,
    "start_latitude" DOUBLE PRECISION NOT NULL,
    "start_longitude" DOUBLE PRECISION NOT NULL,
    "end_latitude" DOUBLE PRECISION NOT NULL,
    "end_longitude" DOUBLE PRECISION NOT NULL,

    CONSTRAINT "curb_stretches_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "curb_stretches_start_latitude_start_longitude_idx" ON "curb_stretches"("start_latitude", "start_longitude");

