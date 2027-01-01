-- AlterTable
ALTER TABLE "sign_rules" ADD COLUMN     "holidays" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "season" JSONB;
