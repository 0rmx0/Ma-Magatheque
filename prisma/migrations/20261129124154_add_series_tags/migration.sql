-- AlterTable
ALTER TABLE "Series" ADD COLUMN     "tags" TEXT[] DEFAULT ARRAY[]::TEXT[];
