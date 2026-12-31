-- CreateTable
CREATE TABLE `CompanyRate` (
    `companyId` INTEGER NOT NULL,
    `foodItemId` INTEGER NOT NULL,
    `price` DECIMAL(10, 2) NOT NULL,
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `CompanyRate_foodItemId_idx`(`foodItemId`),
    PRIMARY KEY (`companyId`, `foodItemId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `SheetColumn` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(100) NOT NULL,
    `foodItemId` INTEGER NOT NULL,
    `mealSession` ENUM('BREAKFAST', 'MID_MORNING', 'LUNCH', 'EVENING_SNACKS', 'DINNER', 'OTHER') NOT NULL,
    `position` INTEGER NOT NULL,

    UNIQUE INDEX `SheetColumn_name_key`(`name`),
    UNIQUE INDEX `SheetColumn_foodItemId_mealSession_key`(`foodItemId`, `mealSession`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `CompanyRate` ADD CONSTRAINT `CompanyRate_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `Company`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CompanyRate` ADD CONSTRAINT `CompanyRate_foodItemId_fkey` FOREIGN KEY (`foodItemId`) REFERENCES `FoodItem`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SheetColumn` ADD CONSTRAINT `SheetColumn_foodItemId_fkey` FOREIGN KEY (`foodItemId`) REFERENCES `FoodItem`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

