CREATE TABLE "whatsapp_connections" (
  "id" TEXT NOT NULL,
  "organization_id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "phone_number_id" TEXT NOT NULL,
  "display_phone" TEXT NOT NULL,
  "business_account_id" TEXT NOT NULL,
  "graph_api_version" TEXT NOT NULL,
  "access_token_encrypted" TEXT NOT NULL,
  "app_secret_encrypted" TEXT NOT NULL,
  "verify_token_hash" TEXT NOT NULL,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "whatsapp_connections_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "whatsapp_connections_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "whatsapp_connections_phone_number_id_key" ON "whatsapp_connections"("phone_number_id");
CREATE INDEX "whatsapp_connections_organization_id_idx" ON "whatsapp_connections"("organization_id");
ALTER TABLE "conversations" ADD COLUMN "whatsapp_connection_id" TEXT;
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_whatsapp_connection_id_fkey" FOREIGN KEY ("whatsapp_connection_id") REFERENCES "whatsapp_connections"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "conversations_org_connection_contact_idx" ON "conversations"("organization_id", "whatsapp_connection_id", "contact_id");
