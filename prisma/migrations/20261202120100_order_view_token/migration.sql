-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "viewToken" TEXT NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "Order_viewToken_key" ON "Order"("viewToken");

