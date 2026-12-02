-- AlterTable
ALTER TABLE "Cart" ADD COLUMN     "country" TEXT NOT NULL DEFAULT 'CH',
ADD COLUMN     "shippingRateId" TEXT;

-- AddForeignKey
ALTER TABLE "Cart" ADD CONSTRAINT "Cart_shippingRateId_fkey" FOREIGN KEY ("shippingRateId") REFERENCES "ShippingRate"("id") ON DELETE SET NULL ON UPDATE CASCADE;

