-- The reply signature is edited on Support settings: the shop's details are one saved record, the team name is on each mailbox.
ALTER TABLE "ShopSetting" ADD COLUMN "replySignature" JSONB;
ALTER TABLE "SupportMailbox" ADD COLUMN "teamName" TEXT;
-- The four mailboxes already in use keep the team names the signature had.
UPDATE "SupportMailbox" SET "teamName" = CASE split_part("address", '@', 1)
  WHEN 'customerservice' THEN 'Customer Service Team'
  WHEN 'deliveries' THEN 'Delivery Team'
  WHEN 'hello' THEN 'Sales Team'
  WHEN 'accounts' THEN 'Accounts Department'
  ELSE NULL END;
