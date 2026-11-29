-- CreateTable
CREATE TABLE "Reader" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Reader_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "_ReaderToSeries" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,

    CONSTRAINT "_ReaderToSeries_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateIndex
CREATE UNIQUE INDEX "Reader_name_key" ON "Reader"("name");

-- CreateIndex
CREATE INDEX "_ReaderToSeries_B_index" ON "_ReaderToSeries"("B");

-- AddForeignKey
ALTER TABLE "_ReaderToSeries" ADD CONSTRAINT "_ReaderToSeries_A_fkey" FOREIGN KEY ("A") REFERENCES "Reader"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_ReaderToSeries" ADD CONSTRAINT "_ReaderToSeries_B_fkey" FOREIGN KEY ("B") REFERENCES "Series"("id") ON DELETE CASCADE ON UPDATE CASCADE;

