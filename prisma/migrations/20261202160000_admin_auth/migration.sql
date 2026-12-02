-- AlterTable
ALTER TABLE "AdminUser" ADD COLUMN     "inviteExpiresAt" TIMESTAMP(3),
ADD COLUMN     "inviteTokenHash" TEXT,
ADD COLUMN     "totpLastStep" INTEGER;

-- CreateIndex
CREATE UNIQUE INDEX "AdminUser_inviteTokenHash_key" ON "AdminUser"("inviteTokenHash");

