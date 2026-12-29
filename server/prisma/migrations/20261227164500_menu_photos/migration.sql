-- AlterTable
ALTER TABLE `FoodItem` ADD COLUMN `imageKey` VARCHAR(36) NULL;

-- CreateTable
CREATE TABLE `MenuImage` (
    `key` VARCHAR(36) NOT NULL,
    `data` MEDIUMBLOB NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`key`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
