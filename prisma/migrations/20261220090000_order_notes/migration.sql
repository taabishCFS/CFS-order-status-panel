-- CreateTable
CREATE TABLE "OrderNote" (
    "id" SERIAL NOT NULL,
    "shop" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "orderName" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "authorId" TEXT,
    "authorName" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OrderNote_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OrderNoteFile" (
    "id" SERIAL NOT NULL,
    "noteId" INTEGER NOT NULL,
    "fileId" TEXT NOT NULL,
    "fileUrl" TEXT,
    "filename" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "size" INTEGER NOT NULL,

    CONSTRAINT "OrderNoteFile_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "OrderNote_shop_orderId_idx" ON "OrderNote"("shop", "orderId");

-- CreateIndex
CREATE INDEX "OrderNoteFile_noteId_idx" ON "OrderNoteFile"("noteId");

-- AddForeignKey
ALTER TABLE "OrderNoteFile" ADD CONSTRAINT "OrderNoteFile_noteId_fkey" FOREIGN KEY ("noteId") REFERENCES "OrderNote"("id") ON DELETE CASCADE ON UPDATE CASCADE;
