-- Admin Login Activity: one row per time a staff member opens the app (a new row after 30 minutes without a request).
CREATE TABLE "StaffLogin" (
    "id" TEXT NOT NULL,
    "shop" TEXT NOT NULL,
    "store" TEXT NOT NULL,
    "staffId" TEXT NOT NULL,
    "staffName" TEXT NOT NULL,
    "ip" TEXT,
    "device" TEXT,
    "loggedInAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "StaffLogin_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "StaffLogin_shop_loggedInAt_idx" ON "StaffLogin"("shop", "loggedInAt");
CREATE INDEX "StaffLogin_shop_staffId_lastSeenAt_idx" ON "StaffLogin"("shop", "staffId", "lastSeenAt");
