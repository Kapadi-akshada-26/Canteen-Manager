-- Optional GST on invoices, amount paid per invoice, and payments linked to invoices.
-- Written by hand so the foreign key on Invoice.companyId always has an index:
-- the new non-unique index is created before the old unique index is dropped.

-- Replace the unique (company, period) index with a normal one
CREATE INDEX `Invoice_companyId_periodStart_periodEnd_idx` ON `Invoice`(`companyId`, `periodStart`, `periodEnd`);
DROP INDEX `Invoice_companyId_periodStart_periodEnd_key` ON `Invoice`;

-- AlterTable
ALTER TABLE `Invoice` ADD COLUMN `amountPaid` DECIMAL(12, 2) NOT NULL DEFAULT 0,
    ADD COLUMN `cgstAmount` DECIMAL(12, 2) NOT NULL DEFAULT 0,
    ADD COLUMN `gstEnabled` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `gstRate` DECIMAL(5, 2) NOT NULL DEFAULT 0,
    ADD COLUMN `sgstAmount` DECIMAL(12, 2) NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE `Payment` ADD COLUMN `invoiceId` INTEGER NULL;

-- CreateIndex
CREATE INDEX `Payment_invoiceId_idx` ON `Payment`(`invoiceId`);

-- CreateIndex
CREATE INDEX `Payment_paymentDate_idx` ON `Payment`(`paymentDate`);

-- AddForeignKey
ALTER TABLE `Payment` ADD CONSTRAINT `Payment_invoiceId_fkey` FOREIGN KEY (`invoiceId`) REFERENCES `Invoice`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
