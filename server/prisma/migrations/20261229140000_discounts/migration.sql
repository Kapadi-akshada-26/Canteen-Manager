-- AlterTable
ALTER TABLE `Company` ADD COLUMN `discountRate` DECIMAL(5, 2) NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE `Invoice` ADD COLUMN `discountRate` DECIMAL(5, 2) NULL,
    ADD COLUMN `discountAmount` DECIMAL(12, 2) NOT NULL DEFAULT 0,
    ADD COLUMN `discountReason` VARCHAR(500) NULL,
    ADD COLUMN `discountBy` VARCHAR(100) NULL,
    ADD COLUMN `discountAt` DATETIME(3) NULL;
