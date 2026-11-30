CREATE TYPE "SupportTicketStatus" AS ENUM ('OPEN', 'CLOSED');

CREATE TABLE "SupportTicket" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "status" "SupportTicketStatus" NOT NULL DEFAULT 'OPEN',
    "createdById" TEXT NOT NULL,
    "closedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SupportTicket_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "TicketMessage" (
    "id" TEXT NOT NULL,
    "ticketId" TEXT NOT NULL,
    "senderId" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TicketMessage_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "TicketAttachment" (
    "id" TEXT NOT NULL,
    "messageId" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "byteSize" INTEGER NOT NULL,
    "base64Data" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TicketAttachment_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "SupportTicket_createdById_createdAt_idx"
ON "SupportTicket"("createdById", "createdAt");
CREATE INDEX "SupportTicket_status_closedAt_idx"
ON "SupportTicket"("status", "closedAt");

CREATE INDEX "TicketMessage_ticketId_createdAt_idx"
ON "TicketMessage"("ticketId", "createdAt");
CREATE INDEX "TicketMessage_senderId_idx"
ON "TicketMessage"("senderId");

CREATE INDEX "TicketAttachment_messageId_idx"
ON "TicketAttachment"("messageId");

ALTER TABLE "SupportTicket"
ADD CONSTRAINT "SupportTicket_createdById_fkey"
FOREIGN KEY ("createdById") REFERENCES "user"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "TicketMessage"
ADD CONSTRAINT "TicketMessage_ticketId_fkey"
FOREIGN KEY ("ticketId") REFERENCES "SupportTicket"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "TicketMessage"
ADD CONSTRAINT "TicketMessage_senderId_fkey"
FOREIGN KEY ("senderId") REFERENCES "user"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "TicketAttachment"
ADD CONSTRAINT "TicketAttachment_messageId_fkey"
FOREIGN KEY ("messageId") REFERENCES "TicketMessage"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
