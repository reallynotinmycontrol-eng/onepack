-- DropIndex
DROP INDEX "ListingImage_sourceUrl_key";

-- CreateIndex
CREATE INDEX "ListingImage_sourceUrl_idx" ON "ListingImage"("sourceUrl");

-- CreateIndex
CREATE UNIQUE INDEX "ListingImage_listingId_sourceUrl_key" ON "ListingImage"("listingId", "sourceUrl");

