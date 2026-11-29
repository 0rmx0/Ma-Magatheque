-- CreateEnum
CREATE TYPE "SeriesStatus" AS ENUM ('CONTINU', 'STOP');

-- AlterTable
ALTER TABLE "Series" ADD COLUMN     "status" "SeriesStatus";
