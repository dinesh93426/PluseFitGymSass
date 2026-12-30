-- Set 1 credit per WhatsApp message across utility and marketing/offer templates,
-- and make WhatsAppCampaign.connectionId nullable for centralized VYQORA sending.

ALTER TABLE "whatsapp_wallets"
  ALTER COLUMN "marketingCostCredits" SET DEFAULT 1;

UPDATE "whatsapp_wallets"
SET "marketingCostCredits" = 1
WHERE "marketingCostCredits" <> 1;

ALTER TABLE "whatsapp_campaigns"
  ALTER COLUMN "connectionId" DROP NOT NULL;
