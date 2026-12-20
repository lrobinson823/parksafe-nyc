-- CreateTable
CREATE TABLE "sign_rules" (
    "id" SERIAL NOT NULL,
    "description" TEXT NOT NULL,
    "parse_error" TEXT,
    "days" INTEGER[],
    "start_minute" INTEGER,
    "end_minute" INTEGER,

    CONSTRAINT "sign_rules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "signs" (
    "id" SERIAL NOT NULL,
    "rule_id" INTEGER NOT NULL,
    "order_number" TEXT NOT NULL,
    "sign_code" TEXT NOT NULL,
    "borough" TEXT NOT NULL,
    "on_street" TEXT NOT NULL,
    "on_street_suffix" TEXT,
    "from_street" TEXT NOT NULL,
    "to_street" TEXT NOT NULL,
    "side_of_street" TEXT NOT NULL,
    "distance_feet" DOUBLE PRECISION NOT NULL,
    "arrow_direction" TEXT,
    "latitude" DOUBLE PRECISION,
    "longitude" DOUBLE PRECISION,

    CONSTRAINT "signs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "import_runs" (
    "id" SERIAL NOT NULL,
    "finished_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sign_count" INTEGER NOT NULL,
    "unparsed_count" INTEGER NOT NULL,

    CONSTRAINT "import_runs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "sign_rules_description_key" ON "sign_rules"("description");

-- CreateIndex
CREATE INDEX "signs_latitude_longitude_idx" ON "signs"("latitude", "longitude");

-- CreateIndex
CREATE INDEX "signs_rule_id_idx" ON "signs"("rule_id");

-- AddForeignKey
ALTER TABLE "signs" ADD CONSTRAINT "signs_rule_id_fkey" FOREIGN KEY ("rule_id") REFERENCES "sign_rules"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
