-- AlterTable
ALTER TABLE `OrderChange` MODIFY `action` ENUM('CREATED', 'EDITED', 'CONFIRMED', 'DELIVERED', 'UNDELIVERED', 'CANCELLED', 'REOPENED', 'RESTORED') NOT NULL;

-- CreateTable
CREATE TABLE `DeletedRecord` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `type` ENUM('ORDER', 'INVOICE', 'PAYMENT', 'COMPANY', 'FOOD_ITEM') NOT NULL,
    `recordId` INTEGER NOT NULL,
    `label` VARCHAR(191) NOT NULL,
    `summary` VARCHAR(500) NOT NULL,
    `data` JSON NOT NULL,
    `reason` VARCHAR(500) NULL,
    `deletedBy` VARCHAR(100) NOT NULL,
    `deletedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `restoredBy` VARCHAR(100) NULL,
    `restoredAt` DATETIME(3) NULL,

    INDEX `DeletedRecord_type_recordId_idx`(`type`, `recordId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
