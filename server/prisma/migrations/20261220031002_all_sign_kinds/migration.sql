-- CreateEnum
CREATE TYPE "SignCategory" AS ENUM ('STREET_CLEANING', 'NO_PARKING', 'NO_STANDING', 'NO_STOPPING', 'METERED', 'TIME_LIMIT', 'LOADING_ONLY', 'RESERVED');

-- AlterTable
ALTER TABLE "sign_rules" DROP COLUMN "days",
DROP COLUMN "end_minute",
DROP COLUMN "start_minute",
ADD COLUMN     "category" "SignCategory",
ADD COLUMN     "commercial_only" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "limit_minutes" INTEGER,
ADD COLUMN     "periods" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN     "school_days_only" BOOLEAN NOT NULL DEFAULT false;

