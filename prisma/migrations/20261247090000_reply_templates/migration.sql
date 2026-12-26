-- Ready-made replies for support tickets, kept with the shop settings.
ALTER TABLE "ShopSetting" ADD COLUMN "replyTemplates" JSONB;
