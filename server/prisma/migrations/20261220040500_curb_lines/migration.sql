-- Curbs are now lines with bends. The rows can't be converted, so start empty:
-- npm run import:signs builds them again.
TRUNCATE TABLE "curb_stretches";

-- AlterTable
ALTER TABLE "curb_stretches" DROP COLUMN "end_latitude",
DROP COLUMN "end_longitude",
ADD COLUMN     "line" DOUBLE PRECISION[];
